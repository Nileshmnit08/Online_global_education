'use client';

import Link from 'next/link';
import { useState } from 'react';
import { buttonClass, EmptyState, ErrorState, LoadingState, Table, cx } from '@/components/ui';
import { useTutorCourses, useTutorStudentRecords } from '@/hooks/tutor';
import { averageProgress } from '@/lib/teaching';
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

export function TutorCourseList({
  statusFilter,
  onStatusFilterChange,
}: {
  statusFilter?: string;
  onStatusFilterChange?: (v: string) => void;
} = {}) {
  const c = useTutorCourses();
  const [q, setQ] = useState('');
  const [subject, setSubject] = useState('');
  const [internalStatus, setInternalStatus] = useState('');
  const status = statusFilter ?? internalStatus;
  const setStatus = onStatusFilterChange ?? setInternalStatus;
  const [level, setLevel] = useState('');
  const [sort, setSort] = useState<CourseSort>('name');
  const [layout, setLayout] = useState<'grid' | 'list'>('grid');
  const records = useTutorStudentRecords();
  const hasFilters = Boolean(q || subject || status || level);
  if (c.loading) return <LoadingState />;
  if (c.failed && !c.rows.length) return <ErrorState message={c.failed} onRetry={c.retry} />;
  if (!c.rows.length) {
    return (
      <EmptyState title="Start sharing your expertise with students.">
        <p className="mt-1">Create your first course, organize your curriculum and submit it for approval.</p>
        <div className="mt-3">
          <Link href="/tutor/courses/new" className={buttonClass('accent')}>Create Your First Course</Link>
        </div>
      </EmptyState>
    );
  }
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
      <div role="group" aria-label="Show courses as" className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-2">
          {(['grid', 'list'] as const).map((v) => (
            <button key={v} type="button" aria-pressed={layout === v} onClick={() => setLayout(v)}
              className={cx('min-h-11 rounded-lg border px-4 text-sm font-semibold', layout === v ? 'border-(--accent) bg-(--accent) text-white' : 'border-slate-300 bg-white')}>
              {v === 'grid' ? 'Grid' : 'List'}
            </button>
          ))}
        </div>
        {hasFilters && (
          <button
            type="button"
            onClick={() => { setQ(''); setSubject(''); setStatus(''); setLevel(''); }}
            className="min-h-11 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Clear Filters
          </button>
        )}
      </div>
      {shown.length ? (
        <ul aria-label="Your courses" className={cx('grid gap-3', layout === 'grid' && 'lg:grid-cols-2')}>
          {shown.map((r) => (
            <li key={r.courseId} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              {layout === 'grid' && <div className="mb-2 flex h-16 items-center justify-center rounded-xl bg-purple-50 text-sm font-bold text-purple-700" aria-hidden>{(r.detail?.subjectName ?? 'Course').slice(0, 24)}</div>}
              <h3 className="font-bold">{r.detail?.courseName ?? 'Course details unavailable'}</h3>
              <p className="text-xs text-slate-500">{[r.detail?.subjectName, r.detail?.educationLevelName, r.detail?.difficultyLevel].filter(Boolean).join(' · ') || 'No subject or level on record'}</p>
              {r.detail?.shortDescription && <p className="mt-2 text-sm text-slate-700">{r.detail.shortDescription}</p>}
              <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-sm">
                <div><dt className="inline text-slate-500">Status: </dt><dd className="inline font-semibold">{r.detail?.status ?? 'Unavailable'}</dd></div>
                <div><dt className="inline text-slate-500">Students: </dt><dd className="inline font-semibold">{r.learnerCount ?? 'Unavailable'}</dd></div>
                {r.moduleCount !== undefined && <div><dt className="inline text-slate-500">Modules: </dt><dd className="inline font-semibold">{r.moduleCount}</dd></div>}
                {r.lessonCount !== undefined && <div><dt className="inline text-slate-500">Lessons: </dt><dd className="inline font-semibold">{r.lessonCount}</dd></div>}
                {!!r.contentLessons && <div><dt className="inline text-slate-500">Content complete: </dt><dd className="inline font-semibold">{r.lessonsWithContent ?? 0} of {r.contentLessons} lessons ({Math.round(((r.lessonsWithContent ?? 0) / r.contentLessons) * 100)}%)</dd></div>}
                {r.workingVersionStatus && <div><dt className="inline text-slate-500">Working version: </dt><dd className="inline font-semibold">{r.workingVersionStatus.replace('_', ' ').toLowerCase()}</dd></div>}
                {!!r.durationHours && <div><dt className="inline text-slate-500">Duration: </dt><dd className="inline font-semibold">{r.durationHours} hours</dd></div>}
                {averageProgress(records.data ?? [], r.courseId) !== null && <div><dt className="inline text-slate-500">Average progress: </dt><dd className="inline font-semibold">{averageProgress(records.data ?? [], r.courseId)}%</dd></div>}
                <div><dt className="inline text-slate-500">Last updated: </dt><dd className="inline font-semibold">{when(r.updatedAt ?? null)}</dd></div>
              </dl>
              <div className="mt-3 flex flex-wrap gap-2">
                <Link href={`/tutor/courses/${r.courseId}`} className="inline-flex min-h-11 items-center rounded-lg bg-(--accent) px-4 text-sm font-semibold text-white">View course<span className="sr-only">: {r.detail?.courseName}</span></Link>
                <Link href={`/tutor/courses/${r.courseId}/curriculum`} className="inline-flex min-h-11 items-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold">Manage Content<span className="sr-only">: {r.detail?.courseName}</span></Link>
                <Link href={`/tutor/courses/${r.courseId}/materials`} className="inline-flex min-h-11 items-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold">Materials<span className="sr-only">: {r.detail?.courseName}</span></Link>
                <Link href={`/tutor/courses/${r.courseId}/students`} className="inline-flex min-h-11 items-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold">Students<span className="sr-only">: {r.detail?.courseName}</span></Link>
                <Link href={`/tutor/courses/${r.courseId}/preview`} className="inline-flex min-h-11 items-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold">Preview Course<span className="sr-only">: {r.detail?.courseName}</span></Link>
              </div>
            </li>
          ))}
        </ul>
      ) : <EmptyState title="No courses match these filters" />}
      <p className="text-xs text-slate-500">Student counts include everyone enrolled as active, in progress or completed. Open a course to manage its curriculum and materials. Course title, description and metadata are changed by an administrator.</p>
    </div>
  );
}
