'use client';

import { ClipboardList, Clock, FileCheck2, Hourglass, Plus, Send } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { Query, useApi } from '@/components/query';
import { buttonClass, Card, cx, StatCard } from '@/components/ui';

export interface OverviewItem {
  id: string;
  title: string;
  status: string;
  courseTitle: string | null;
  subjectId: string | null;
  subjectName: string | null;
  assignedStudents: number;
  counts: { PENDING: number; IN_PROGRESS: number; SUBMITTED: number; RETURNED: number; EVALUATED: number; OVERDUE: number };
  dueAt: string;
  createdAt: string;
}
interface Overview {
  totals: { totalAssignments: number; pending: number; submitted: number; evaluated: number; overdue: number };
  items: OverviewItem[];
}
interface Options {
  hasExpertise: boolean;
  subjects: { id: string; name: string }[];
  courses: { id: string; title: string; subjectId: string | null }[];
}

const fmt = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
const selectCls = 'min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-sm';

export function TutorAssignmentsDashboard() {
  const overview = useApi<Overview>('/tutors/me/assignments/overview', { refetchOnMount: 'always' });
  const options = useApi<Options>('/tutors/me/assignments/options');
  const [subject, setSubject] = useState('');
  const [course, setCourse] = useState('');
  const [status, setStatus] = useState('');
  const [due, setDue] = useState('');

  const items = useMemo(() => {
    const now = Date.now();
    return (overview.data?.items ?? []).filter((a) =>
      (!subject || a.subjectId === subject) &&
      (!course || a.courseTitle === course) &&
      (!status || a.status === status) &&
      (!due || (due === 'overdue' ? new Date(a.dueAt).getTime() < now : new Date(a.dueAt).getTime() >= now)),
    );
  }, [overview.data, subject, course, status, due]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Assignments</h1>
          <p className="text-sm text-slate-600">Set subject-wise work for your students and track each submission.</p>
        </div>
        <Link href="/tutor/assignments/new" className={buttonClass('primary')}><Plus className="h-4 w-4" aria-hidden /> Create Assignment</Link>
      </div>

      <Query query={overview}>
        {(o) => (
          <>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-5" data-testid="assignment-stats">
              <StatCard label="Total Assignments" value={o.totals.totalAssignments} icon={ClipboardList} />
              <StatCard label="Pending Submissions" value={o.totals.pending} icon={Hourglass} />
              <StatCard label="Submitted" value={o.totals.submitted} icon={Send} />
              <StatCard label="Evaluated" value={o.totals.evaluated} icon={FileCheck2} />
              <StatCard label="Overdue" value={o.totals.overdue} icon={Clock} />
            </div>

            <Card>
              <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Filter assignments">
                <button type="button" onClick={() => setSubject('')} aria-pressed={!subject} className={cx('min-h-11 rounded-full border px-4 text-sm font-medium', !subject ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-300 bg-white text-slate-700')}>All</button>
                {(options.data?.subjects ?? []).map((s) => (
                  <button key={s.id} type="button" onClick={() => setSubject(s.id)} aria-pressed={subject === s.id} className={cx('min-h-11 rounded-full border px-4 text-sm font-medium', subject === s.id ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-300 bg-white text-slate-700')}>{s.name}</button>
                ))}
              </div>
              <div className="mb-4 grid gap-2 sm:grid-cols-3">
                <label className="text-sm">Course
                  <select aria-label="Course filter" className={cx(selectCls, 'mt-1 w-full')} value={course} onChange={(e) => setCourse(e.target.value)}>
                    <option value="">All courses</option>
                    {(options.data?.courses ?? []).map((c) => <option key={c.id} value={c.title}>{c.title}</option>)}
                  </select>
                </label>
                <label className="text-sm">Status
                  <select aria-label="Status filter" className={cx(selectCls, 'mt-1 w-full')} value={status} onChange={(e) => setStatus(e.target.value)}>
                    <option value="">Any status</option>
                    <option value="DRAFT">Draft</option>
                    <option value="PUBLISHED">Published</option>
                    <option value="CANCELLED">Cancelled</option>
                  </select>
                </label>
                <label className="text-sm">Due date
                  <select aria-label="Due date filter" className={cx(selectCls, 'mt-1 w-full')} value={due} onChange={(e) => setDue(e.target.value)}>
                    <option value="">Any time</option>
                    <option value="upcoming">Upcoming</option>
                    <option value="overdue">Past due</option>
                  </select>
                </label>
              </div>

              {o.items.length === 0 ? (
                <div className="py-10 text-center" data-testid="assignments-empty">
                  <p className="text-lg font-semibold text-slate-800">Share meaningful practice with your students.</p>
                  <Link href="/tutor/assignments/new" className={cx(buttonClass('primary'), 'mt-4 inline-flex')}>Create Assignment</Link>
                </div>
              ) : items.length === 0 ? (
                <p className="py-6 text-center text-sm text-slate-600">No assignments match these filters.</p>
              ) : (
                <ul className="divide-y divide-slate-200" data-testid="assignment-list">
                  {items.map((a) => {
                    const done = a.counts.SUBMITTED + a.counts.EVALUATED;
                    const pct = a.assignedStudents ? Math.round((done / a.assignedStudents) * 100) : 0;
                    return (
                      <li key={a.id} className="grid gap-3 py-4 md:grid-cols-[2fr_1fr_1fr_auto] md:items-center">
                        <div>
                          <Link href={`/tutor/assignments/${a.id}`} className="font-semibold text-indigo-700 hover:underline">{a.title}</Link>
                          <p className="text-sm text-slate-600">{a.subjectName ?? 'Subject'}{a.courseTitle ? ` · ${a.courseTitle}` : ''}</p>
                          <p className="text-xs text-slate-500">Created {fmt(a.createdAt)} · {a.status}</p>
                        </div>
                        <div className="text-sm text-slate-700">{a.assignedStudents} student{a.assignedStudents === 1 ? '' : 's'}</div>
                        <div>
                          <div className="h-2 rounded-full bg-slate-200" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`${a.title} submission progress`}>
                            <div className="h-2 rounded-full bg-indigo-600" style={{ width: `${pct}%` }} />
                          </div>
                          <p className="mt-1 text-xs text-slate-600">{done}/{a.assignedStudents} submitted · due {fmt(a.dueAt)}{a.counts.OVERDUE ? ` · ${a.counts.OVERDUE} overdue` : ''}</p>
                        </div>
                        <div className="flex gap-2 text-sm">
                          <Link href={`/tutor/assignments/${a.id}`} className="font-medium text-indigo-700 hover:underline">View</Link>
                          <Link href={`/tutor/assignments/${a.id}`} className="font-medium text-indigo-700 hover:underline">Submissions</Link>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>
          </>
        )}
      </Query>
    </div>
  );
}
