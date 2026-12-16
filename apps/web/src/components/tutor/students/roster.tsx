'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { CalendarCheck, ClipboardList, Flag, UserCheck, Users } from 'lucide-react';
import { Button, Card, EmptyState, ErrorState, LoadingState, Progress, StatCard, Table, Unavailable } from '@/components/ui';
import { field, Labelled } from '@/components/tutor/course/shared';
import { useRosterPage } from '@/hooks/students';
import { useDebounced } from '@/lib/useDebounced';
import { BAND_LABEL, dateOnly, NOT_ASSESSABLE, ROSTER_PAGE_SIZE, RULES, type ProgressBand, type RosterFilter, type StudentSort } from '@/lib/students';
import { COMPLETION_LABEL, studentLabel, type RosterItem } from '@/lib/tutor';

const NO_ATTENDANCE = 'The platform records no attendance';

export function StudentSearchFilters({ f, set, courses, shown, total }: { f: RosterFilter; set: (p: Partial<RosterFilter>) => void; courses: { id: string; name: string }[]; shown: number; total: number }) {
  return (
    <form role="search" aria-label="Filter students" className="space-y-2" onSubmit={(e) => e.preventDefault()}>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Labelled id="student-search" label="Search by name, ID or course"><input id="student-search" type="search" maxLength={100} className={field} value={f.q} onChange={(e) => set({ q: e.target.value })} /></Labelled>
        <Labelled id="student-course" label="Course">
          <select id="student-course" className={field} value={f.courseId} onChange={(e) => set({ courseId: e.target.value })}>
            <option value="">All courses</option>
            {courses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Labelled>
        <Labelled id="student-band" label="Learning progress">
          <select id="student-band" className={field} value={f.band} onChange={(e) => set({ band: e.target.value as '' | ProgressBand })}>
            <option value="">Any progress</option>
            {(['NOT_STARTED', 'IN_PROGRESS', 'COMPLETE'] as const).map((b) => <option key={b} value={b}>{BAND_LABEL[b]}</option>)}
          </select>
        </Labelled>
        <Labelled id="student-attention" label="Attention indicators">
          <select id="student-attention" className={field} value={f.attention} onChange={(e) => set({ attention: e.target.value as RosterFilter['attention'] })}>
            <option value="">All students</option>
            <option value="FLAGGED">Has an indicator</option>
            <option value="CLEAR">No indicator</option>
          </select>
        </Labelled>
        <Labelled id="student-sort" label="Sort by">
          <select id="student-sort" className={field} value={f.sort} onChange={(e) => set({ sort: e.target.value as StudentSort })}>
            <option value="id">Name</option>
            <option value="progress">Learning progress</option>
            <option value="attention">Most indicators</option>
          </select>
        </Labelled>
      </div>
      <p className="text-xs text-slate-500" aria-live="polite">Showing {shown} of {total} students.</p>
    </form>
  );
}

export function StudentAttentionIndicators({ row }: { row: RosterItem }) {
  if (!row.attention.length) return <span className="text-slate-600">None</span>;
  return <span className="font-semibold text-amber-800">{row.attention.map((a) => a.toLowerCase()).join(', ')}</span>;
}

export function TutorStudentTable({ rows }: { rows: RosterItem[] }) {
  return (
    <Table
      head={['Student', 'Courses', 'Learning progress', 'Lessons completed', 'Attention', 'Attendance', 'Details']}
      rows={rows.map((r) => {
        const label = r.name ?? studentLabel(r.studentId);
        return [
          label,
          !r.courses.length ? 'Not available' : (
            <ul key="c" className="min-w-56 space-y-1">
              {r.courses.map((x) => (
                <li key={x.courseId}>
                  <span className="font-semibold">{x.courseTitle}</span>
                  <span className="block text-xs text-slate-500">{COMPLETION_LABEL[x.completionStatus]} · {x.completedLessons} of {x.totalLessons} lessons · enrolled {dateOnly(x.enrolledAt)}</span>
                </li>
              ))}
            </ul>
          ),
          r.completion === null ? 'Not available' : <div key="p" className="min-w-28"><Progress value={r.completion} label={`${label} learning progress`} /></div>,
          r.lessonsCompleted,
          <StudentAttentionIndicators key="a" row={r} />,
          <span key="t" className="text-slate-500">Not recorded</span>,
          <Link key="v" href={`/tutor/students/${r.studentId}`} className="relative font-semibold text-(--accent) underline">View student<span className="sr-only"> {label}</span></Link>,
        ];
      })}
    />
  );
}

export function TutorStudentDashboard() {
  const [f, setF] = useState<RosterFilter>({ q: '', courseId: '', band: '', attention: '', sort: 'id' });
  const [page, setPage] = useState(1);
  // The search box waits for a pause in typing (one request, not one per key); the dropdowns apply at once.
  const typed = useDebounced(f.q.trim());
  const roster = useRosterPage({ ...f, q: typed }, page);
  const set = (p: Partial<RosterFilter>) => { setF((x) => ({ ...x, ...p })); setPage(1); };
  const data = roster.data;
  const pages = data ? Math.max(1, Math.ceil(data.total / ROSTER_PAGE_SIZE)) : 1;
  // A refresh can leave fewer pages than the one being viewed (for example after the list shrinks).
  useEffect(() => { if (data && page > pages) setPage(pages); }, [data, page, pages]);

  if (roster.error) return <ErrorState message={roster.error.message} onRetry={roster.retry} />;
  if (roster.loading || !data) return <LoadingState label="Loading students" />;
  if (!data.totals.students) return <EmptyState title="No students are enrolled in your courses yet">Students appear here once they enrol in a course linked to your teaching profile.</EmptyState>;
  const filtered = !!(typed || f.courseId || f.band || f.attention);
  const first = data.total ? (data.page - 1) * data.pageSize + 1 : 0;
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5" aria-label="Student figures">
        <StatCard label="Total Students" value={data.totals.students} icon={Users} note="Enrolled as active, in progress or completed" />
        <StatCard label="Active Students" value="—" icon={UserCheck} note="Enrolment status is not shown to tutors" />
        <StatCard label="Students Needing Attention" value={data.totals.needingAttention} icon={Flag} note="Students with at least one indicator below" />
        <StatCard label="Attendance Rate" value="—" icon={CalendarCheck} note={NO_ATTENDANCE} />
        <StatCard label="Pending Academic Activities" value={data.totals.pendingEvaluations} icon={ClipboardList} note="Submissions waiting for your evaluation" />
      </div>
      <Card>
        <div className="space-y-4" aria-busy={roster.refreshing}>
          <StudentSearchFilters f={f} set={set} total={data.totals.students} shown={data.total} courses={data.courses.map((c) => ({ id: c.courseId, name: c.title }))} />
          {data.items.length ? (
            <div className={roster.refreshing ? 'opacity-60 transition-opacity' : undefined}>
              <TutorStudentTable rows={data.items} />
            </div>
          ) : <EmptyState title={filtered ? 'No students match these filters' : 'No students on this page'} />}
          {pages > 1 && (
            <nav aria-label="Student pages" className="flex flex-wrap items-center gap-2">
              <Button variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
              <span className="text-sm" aria-live="polite">Page {page} of {pages} · students {first}–{first + data.items.length - 1}</span>
              <Button variant="outline" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</Button>
            </nav>
          )}
          <p className="text-xs text-slate-500">Tutors see a student’s name, enrolment date and lesson progress on the courses assigned to them, and no contact details, photo or grade level. Learning progress and attention indicators cover your courses only. Filters for level, enrolment status and attendance are not offered.</p>
        </div>
      </Card>
      <Card title="How attention indicators work">
        <div className="space-y-2 text-sm text-slate-700">
          <p>An indicator is a prompt to look at a student’s work, never a judgement of the student. Open a student to see the evidence behind each one.</p>
          <ul className="list-disc space-y-1 pl-5">{RULES.map((x) => <li key={x.id}>{x.text}</li>)}</ul>
          <Unavailable title="What cannot be assessed">
            <ul className="space-y-1 text-left">{NOT_ASSESSABLE.map((n) => <li key={n}>{n}</li>)}</ul>
          </Unavailable>
        </div>
      </Card>
    </div>
  );
}
