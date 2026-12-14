'use client';

import Link from 'next/link';
import { useState } from 'react';
import { CalendarCheck, ClipboardList, Flag, UserCheck, Users } from 'lucide-react';
import { Card, EmptyState, ErrorState, LoadingState, Progress, StatCard, Table, Unavailable } from '@/components/ui';
import { field, Labelled } from '@/components/tutor/course/shared';
import { useRoster } from '@/hooks/students';
import { BAND_LABEL, dateOnly, filterRoster, NOT_ASSESSABLE, RULES, rosterRows, type ProgressBand, type RosterFilter, type RosterRow, type StudentSort } from '@/lib/students';
import { COMPLETION_LABEL, pendingRows } from '@/lib/tutor';

const NO_ATTENDANCE = 'The platform records no attendance';

export function StudentSearchFilters({ f, set, courses, shown, total }: { f: RosterFilter; set: (p: Partial<RosterFilter>) => void; courses: { id: string; name: string }[]; shown: number; total: number }) {
  return (
    <form role="search" aria-label="Filter students" className="space-y-2" onSubmit={(e) => e.preventDefault()}>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Labelled id="student-search" label="Search by name, ID or course"><input id="student-search" type="search" className={field} value={f.q} onChange={(e) => set({ q: e.target.value })} /></Labelled>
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

export function StudentAttentionIndicators({ row }: { row: RosterRow }) {
  if (row.attention === null) return <span className="text-slate-500">Not judged yet</span>;
  if (!row.attention.length) return <span className="text-slate-600">None</span>;
  return <span className="font-semibold text-amber-800">{row.attention.map((a) => a.id.toLowerCase()).join(', ')}</span>;
}

export function TutorStudentTable({ rows, courseName }: { rows: RosterRow[]; courseName: (id: string) => string }) {
  return (
    <Table
      head={['Student', 'Courses', 'Learning progress', 'Lessons completed', 'Attention', 'Attendance', 'Details']}
      rows={rows.map((r) => [
        r.label,
        !r.courseIds.length ? 'Not available' : (
          <ul key="c" className="min-w-56 space-y-1">
            {r.courseIds.map((id) => {
              const x = r.records.find((y) => y.courseId === id);
              return (
                <li key={id}>
                  <span className="font-semibold">{courseName(id)}</span>
                  {x && <span className="block text-xs text-slate-500">{COMPLETION_LABEL[x.completionStatus]} · {x.completedLessons} of {x.totalLessons} lessons · enrolled {dateOnly(x.enrolledAt)}</span>}
                </li>
              );
            })}
          </ul>
        ),
        r.completion === null ? 'Not available' : <div key="p" className="min-w-28"><Progress value={r.completion} label={`${r.label} learning progress`} /></div>,
        r.lessonsCompleted === null ? 'Not available' : r.lessonsCompleted,
        <StudentAttentionIndicators key="a" row={r} />,
        <span key="t" className="text-slate-500">Not recorded</span>,
        <Link key="v" href={`/tutor/students/${r.studentId}`} className="relative font-semibold text-(--accent) underline">View student<span className="sr-only"> {r.label}</span></Link>,
      ])}
    />
  );
}

export function TutorStudentDashboard() {
  const r = useRoster();
  const [f, setF] = useState<RosterFilter>({ q: '', courseId: '', band: '', attention: '', sort: 'id' });
  const set = (p: Partial<RosterFilter>) => setF((x) => ({ ...x, ...p }));
  if (r.error) return <ErrorState message={r.error.message} onRetry={r.retry} />;
  if (r.loading || !r.learners) return <LoadingState label="Loading students" />;
  if (!r.learners.length) return <EmptyState title="No students are enrolled in your courses yet">Students appear here once they enrol in a course linked to your teaching profile.</EmptyState>;
  const now = Date.now();
  const rows = rosterRows(r.learners, r.courses.learnersByCourse, r.workRows, now, r.records);
  const shown = filterRoster(rows, f, r.courseName);
  const flagged = r.workRows ? rows.filter((x) => x.attention?.length).length : null;
  const awaiting = r.workRows ? pendingRows(r.workRows).length : null;
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5" aria-label="Student figures">
        <StatCard label="Total Students" value={rows.length} icon={Users} note="Enrolled as active, in progress or completed" />
        <StatCard label="Active Students" value="—" icon={UserCheck} note="Enrolment status is not shown to tutors" />
        <StatCard label="Students Needing Attention" value={flagged ?? '—'} icon={Flag} note={flagged === null ? 'Submissions could not be loaded' : 'Students with at least one indicator below'} />
        <StatCard label="Attendance Rate" value="—" icon={CalendarCheck} note={NO_ATTENDANCE} />
        <StatCard label="Pending Academic Activities" value={awaiting ?? '—'} icon={ClipboardList} note={awaiting === null ? 'Submissions could not be loaded' : 'Submissions waiting for your evaluation'} />
      </div>
      {r.courses.failed && <p role="alert" className="text-sm font-semibold text-red-700">{r.courses.failed}</p>}
      {r.recordsFailed && <p role="alert" className="text-sm font-semibold text-red-700">Student names and enrolment details could not be loaded, so students are listed by a short ID. <button type="button" className="underline" onClick={r.retry}>Try again</button></p>}
      {r.work.failed && <p role="alert" className="text-sm font-semibold text-red-700">{r.work.failed} Attention indicators are not judged until everything loads. <button type="button" className="underline" onClick={r.retry}>Try again</button></p>}
      <Card>
        <div className="space-y-4">
          <StudentSearchFilters f={f} set={set} total={rows.length} shown={shown.length} courses={r.courses.rows.map((c) => ({ id: c.courseId, name: c.detail?.courseName ?? c.courseId.slice(0, 8) }))} />
          {shown.length ? <TutorStudentTable rows={shown} courseName={r.courseName} /> : <EmptyState title="No students match these filters" />}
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

