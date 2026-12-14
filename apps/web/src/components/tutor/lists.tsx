'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Card, EmptyState, ErrorState, LoadingState, Table, Unavailable, cx } from '@/components/ui';
import { useTutorCourses } from '@/hooks/tutor';
import {
  distinct, filterCourses,
  type CourseSort,
} from '@/lib/tutor';

const input = 'min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-sm';
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : 'Not recorded');

function Select({ id, label, value, onChange, children }: { id: string; label: string; value: string; onChange: (v: string) => void; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1 text-sm font-semibold">
      <label htmlFor={id}>{label}</label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={input}>{children}</select>
    </div>
  );
}

// ------------------------------------------------------------------ courses

export function TutorCourseList() {
  const c = useTutorCourses();
  const [q, setQ] = useState('');
  const [subject, setSubject] = useState('');
  const [status, setStatus] = useState('');
  const [level, setLevel] = useState('');
  const [sort, setSort] = useState<CourseSort>('name');
  if (c.loading) return <LoadingState />;
  if (c.failed && !c.rows.length) return <ErrorState message={c.failed} onRetry={c.retry} />;
  if (!c.rows.length) return <EmptyState title="No courses are linked to you yet">Courses appear here once an administrator assigns you to them.</EmptyState>;
  const shown = filterCourses(c.rows, { q, subject, status, sort }).filter((r) => !level || r.detail?.educationLevelName === level);
  return (
    <div className="space-y-4">
      {c.failed && <p role="alert" className="text-sm font-semibold text-red-700">{c.failed}</p>}
      <form role="search" aria-label="Filter courses" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5" onSubmit={(e) => e.preventDefault()}>
        <div className="flex flex-col gap-1 text-sm font-semibold">
          <label htmlFor="course-search">Search by title</label>
          <input id="course-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} className={input} />
        </div>
        <Select id="course-subject" label="Subject" value={subject} onChange={setSubject}>
          <option value="">All subjects</option>
          {distinct(c.rows.map((r) => r.detail?.subjectName)).map((s) => <option key={s}>{s}</option>)}
        </Select>
        <Select id="course-level" label="Academic level" value={level} onChange={setLevel}>
          <option value="">All levels</option>
          {distinct(c.rows.map((r) => r.detail?.educationLevelName)).map((s) => <option key={s}>{s}</option>)}
        </Select>
        <Select id="course-status" label="Status" value={status} onChange={setStatus}>
          <option value="">All statuses</option>
          {distinct(c.rows.map((r) => r.detail?.status)).map((s) => <option key={s}>{s}</option>)}
        </Select>
        <Select id="course-sort" label="Sort by" value={sort} onChange={(v) => setSort(v as CourseSort)}>
          <option value="name">Course name</option>
          <option value="students">Student count</option>
        </Select>
      </form>
      {shown.length ? (
        <ul className="grid gap-3 lg:grid-cols-2">
          {shown.map((r) => (
            <li key={r.courseId} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="mb-2 flex h-16 items-center justify-center rounded-xl bg-purple-50 text-sm font-bold text-purple-700" aria-hidden>{(r.detail?.subjectName ?? 'Course').slice(0, 24)}</div>
              <h3 className="font-bold">{r.detail?.courseName ?? 'Course details unavailable'}</h3>
              <p className="text-xs text-slate-500">{[r.detail?.subjectName, r.detail?.educationLevelName, r.detail?.difficultyLevel].filter(Boolean).join(' · ') || 'No subject or level on record'}</p>
              {r.detail?.shortDescription && <p className="mt-2 text-sm text-slate-700">{r.detail.shortDescription}</p>}
              <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-sm">
                <div><dt className="inline text-slate-500">Status: </dt><dd className="inline font-semibold">{r.detail?.status ?? 'Unavailable'}</dd></div>
                <div><dt className="inline text-slate-500">Students: </dt><dd className="inline font-semibold">{r.learnerCount ?? 'Unavailable'}</dd></div>
                <div><dt className="inline text-slate-500">Last updated: </dt><dd className="inline font-semibold">{when(r.updatedAt ?? null)}</dd></div>
              </dl>
              <Link href={`/tutor/courses/${r.courseId}`} className="mt-3 inline-flex min-h-11 items-center rounded-lg bg-(--accent) px-4 text-sm font-semibold text-white">View course<span className="sr-only">: {r.detail?.courseName}</span></Link>
            </li>
          ))}
        </ul>
      ) : <EmptyState title="No courses match these filters" />}
      <p className="text-xs text-slate-500">Student counts include everyone enrolled as active, in progress or completed. Open a course to manage its curriculum and materials. Course title, description and metadata are changed by an administrator.</p>
    </div>
  );
}

// ------------------------------------------------------------------ classes

export function TutorClassSchedule() {
  return (
    <Card title="Class schedule">
      <Unavailable title="Class scheduling is not connected yet">
        The platform has no class or live-session records, so there are no today’s, upcoming, completed or cancelled classes to list, and no calendar to build from them. Your open availability, which students can book against, is shown below.
      </Unavailable>
    </Card>
  );
}

