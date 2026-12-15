'use client';

import { BarChart3, BookOpen, CalendarClock, ClipboardList } from 'lucide-react';
import { useState } from 'react';
import { AssignmentOverview } from '@/components/parent/assignment-overview';
import { ASSIGNMENTS_PATH } from '@/components/parent/assignments';
import { ClassOverview } from '@/components/parent/class-overview';
import { Query, useApi } from '@/components/query';
import { Card, CardLink, EmptyState, StatCard, Unavailable } from '@/components/ui';
import { countAssignments, type ParentAssignments } from '@/lib/parentAssignments';
import { useSession } from '@/lib/session';

type Section = { integrationStatus?: string; status?: string } & Record<string, unknown>;
interface Dashboard {
  children: { studentId: string; studentName: string; accessStatus: string; enrolmentCount: number }[];
  selectedChildId?: string;
  summary: { learningProgress: Section } | null;
}

/** The API says when a section is restricted or has no data source; show that, never a zero. */
function sectionValue(section: Section | undefined, pick: (s: Section) => unknown): { value: string; note?: string } {
  if (!section) return { value: '—' };
  if (section.status === 'RESTRICTED') return { value: '—', note: 'Not shared with you' };
  const v = section.integrationStatus === 'NOT_INTEGRATED' ? null : pick(section);
  return v === null || v === undefined ? { value: '—', note: 'Not connected yet' } : { value: String(v) };
}

/** Pending work across every child who shares assignments; never a zero when nothing is shared. */
function pendingValue(data: ParentAssignments | undefined, failed: boolean): { value: string; note?: string } {
  if (failed) return { value: '—', note: 'Could not load' };
  if (!data) return { value: '…' };
  if (!data.children.some((c) => c.shared)) return { value: '—', note: 'Not shared with you' };
  return { value: String(countAssignments(data.items).pending), note: 'All children' };
}

function averageCompletion(courses: unknown) {
  const known = (courses as { courseCompletionPercentage: number | null }[] | undefined)?.flatMap((c) => c.courseCompletionPercentage ?? []) ?? [];
  return known.length ? `${Math.round(known.reduce((a, b) => a + b, 0) / known.length)}%` : null;
}

export default function ParentDashboard() {
  const { name } = useSession();
  const [selected, setSelected] = useState('');
  // The API rejects a studentId that is not an active, verified child of this parent.
  const dashboard = useApi<Dashboard>(`/parents/me/dashboard${selected ? `?studentId=${selected}` : ''}`);
  const assignments = useApi<ParentAssignments>(ASSIGNMENTS_PATH, { refetchOnMount: 'always' });

  return (
    <>
      <div>
        <h2 className="text-xl font-bold">Hello, {name.split(' ')[0]}! 👋</h2>
        <p className="text-sm text-slate-600">Track your child’s learning and progress.</p>
      </div>
      <Query query={dashboard}>
        {(d) => {
          const active = d.children.filter((c) => c.accessStatus === 'ACTIVE');
          const child = active.find((c) => c.studentId === d.selectedChildId);
          if (!child) {
            return (
              <Card title="My Children">
                <EmptyState title={d.children.length ? 'Waiting for a link to be verified' : 'No child linked yet'}>
                  <CardLink href="/parent/children">{d.children.length ? 'Check link status' : 'Link a child'}</CardLink>
                </EmptyState>
              </Card>
            );
          }
          const s = d.summary;
          return (
            <>
              {active.length > 1 && (
                <label className="flex items-center gap-2 text-sm font-semibold">
                  Child:
                  <select value={child.studentId} onChange={(e) => setSelected(e.target.value)} className="min-h-11 rounded-lg border border-slate-300 bg-white px-3">
                    {active.map((c) => <option key={c.studentId} value={c.studentId}>{c.studentName}</option>)}
                  </select>
                </label>
              )}
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <StatCard icon={BarChart3} label="Overall Progress" href="/parent/progress" {...sectionValue(s?.learningProgress, (p) => averageCompletion(p.courses))} />
                <StatCard icon={ClipboardList} label="Pending Assignments" href="/parent/assignments" {...pendingValue(assignments.data, assignments.isError)} />
                <StatCard icon={CalendarClock} label="Upcoming Examinations" href="/parent/examinations" value="—" note="Not connected yet" />
                <StatCard icon={BookOpen} label="Active Courses" href="/parent/progress" value={child.enrolmentCount} />
              </div>
              {assignments.data && <AssignmentOverview data={assignments.data} />}
              <ClassOverview />
              <div className="grid gap-4 xl:grid-cols-2">
                <Card title={`${child.studentName}’s subject progress`} action={<CardLink href="/parent/progress">View details</CardLink>}>
                  <Unavailable>Subject-wise progress is not connected yet.</Unavailable>
                </Card>
                <Card title="Recent Activity">
                  <Unavailable>There is no activity feed for parents yet.</Unavailable>
                </Card>
              </div>
            </>
          );
        }}
      </Query>
    </>
  );
}
