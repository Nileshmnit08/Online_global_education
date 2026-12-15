'use client';

import { Archive, BookOpen, CheckCircle2, Clock, FilePen, Plus, Search, Users } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useAdminCourses, useCourseChange, useCourseOptions, useCourseSummary } from '@/hooks/courseAdmin';
import { PAGE_SIZE, type AdminCourseRow, type ListFilters } from '@/lib/courseAdmin';
import { words } from '@/lib/discovery';
import { figure } from '../query';
import { Button, buttonClass, Card, cx, EmptyState, ErrorState, LoadingState, StatCard, Table } from '../ui';
import { ConfirmButton, control, Problem, StatusBadge } from './shared';

const link = 'inline-flex min-h-11 items-center text-sm font-semibold text-(--accent) hover:underline';

function Actions({ course }: { course: AdminCourseRow }) {
  const change = useCourseChange();
  const run = (action: string) => change.mutate({ path: `/admin/courses/${course.id}/${action}` });
  return (
    <div className="min-w-64 space-y-1">
      <div className="flex flex-wrap items-center gap-2">
        <Link href={`/admin/courses/${course.id}`} className={link}>Edit</Link>
        <Link href={`/admin/courses/${course.id}/preview`} className={link}>Preview</Link>
        {course.status === 'DRAFT' && <ConfirmButton label="Publish" question="Make this public?" busy={change.isPending} onConfirm={() => run('publish')} />}
        {course.status === 'PUBLISHED' && <ConfirmButton label="Unpublish" question="Hide from the public?" busy={change.isPending} onConfirm={() => run('unpublish')} />}
        {course.status === 'ARCHIVED'
          ? <ConfirmButton label="Restore" question="Restore as a draft?" busy={change.isPending} onConfirm={() => run('unpublish')} />
          : <ConfirmButton label="Archive" question="Archive this course?" busy={change.isPending} onConfirm={() => run('archive')} />}
      </div>
      <Problem error={change.error} />
    </div>
  );
}

export function CourseList() {
  const summary = useCourseSummary();
  const options = useCourseOptions();
  const [filters, setFilters] = useState<ListFilters>({ search: '', status: '', category: '', page: 1 });
  const [text, setText] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setFilters((f) => (f.search === text.trim() ? f : { ...f, search: text.trim(), page: 1 })), 400);
    return () => clearTimeout(timer);
  }, [text]);
  const list = useAdminCourses(filters);

  const categories = [...new Set((options.data?.subjects ?? []).map((s) => s.category).filter(Boolean))].sort() as string[];
  const set = (patch: Partial<ListFilters>) => setFilters((f) => ({ ...f, page: 1, ...patch }));
  const filtered = !!(filters.search || filters.status || filters.category || filters.subjectId || filters.educationLevelId || filters.tutorId);
  const picker = (label: string, all: string, key: 'subjectId' | 'educationLevelId' | 'tutorId', items: { id: string; name: string }[]) => (
    <select aria-label={label} className={control} value={filters[key] ?? ''} onChange={(e) => set({ [key]: e.target.value })}>
      <option value="">{all}</option>
      {items.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
    </select>
  );
  const pages = list.data ? Math.max(1, Math.ceil(list.data.total / PAGE_SIZE)) : 1;

  function results() {
    if (list.isError) return <ErrorState message={list.error.message} onRetry={() => void list.refetch()} />;
    if (!list.data) return <LoadingState label="Loading courses" />;
    if (!list.data.items.length) {
      return filtered
        ? <EmptyState title="No courses match these filters" />
        : <EmptyState title="No courses yet">Create your first course with “New course”.</EmptyState>;
    }
    return (
      <>
        <Table
          head={['Course', 'Category', 'Tutor', 'Level', 'Duration', 'Enrolled', 'Status', 'Created', 'Actions']}
          rows={list.data.items.map((c) => [
            <div key="title" className="flex min-w-52 items-center gap-3">
              {/* The course model has no thumbnail yet; a neutral tile stands in. */}
              <span className="rounded-lg bg-(--accent-soft) p-3 text-(--accent)"><BookOpen className="size-5" aria-hidden /></span>
              <span className="min-w-0">
                <Link href={`/admin/courses/${c.id}`} className="block break-words font-semibold hover:underline">{c.title}</Link>
                <span className="block text-xs text-slate-500">{c.moduleCount} modules · {c.lessonCount} lessons</span>
              </span>
            </div>,
            [c.category, c.subjectName].filter(Boolean).join(' · ') || '—',
            c.tutors.map((t) => t.name).join(', ') || '—',
            [words(c.difficultyLevel), c.levelName].filter(Boolean).join(' · '),
            c.estimatedDurationHours ? `${c.estimatedDurationHours} h` : '—',
            c.enrolled,
            <div key="status" className="space-y-1">
              <StatusBadge status={c.status} />
              {c.underReview && <span className="block text-xs font-semibold text-amber-800">Waiting for review</span>}
            </div>,
            new Date(c.createdAt).toLocaleDateString(),
            <Actions key="actions" course={c} />,
          ])}
        />
        <nav aria-label="Pages" className={cx('mt-3 flex items-center justify-between gap-3 text-sm', pages === 1 && 'justify-start')}>
          <span>{list.data.total} {list.data.total === 1 ? 'course' : 'courses'}</span>
          {pages > 1 && (
            <span className="flex items-center gap-3">
              <Button variant="outline" disabled={filters.page <= 1} onClick={() => setFilters((f) => ({ ...f, page: f.page - 1 }))}>Previous</Button>
              {filters.page} / {pages}
              <Button variant="outline" disabled={filters.page >= pages} onClick={() => setFilters((f) => ({ ...f, page: f.page + 1 }))}>Next</Button>
            </span>
          )}
        </nav>
      </>
    );
  }

  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <StatCard icon={BookOpen} label="Total courses" value={figure(summary, (s) => s.courses.total)} />
        <StatCard icon={CheckCircle2} label="Published" value={figure(summary, (s) => s.courses.published)} />
        <StatCard icon={FilePen} label="Drafts" value={figure(summary, (s) => s.courses.draft)} />
        <StatCard icon={Clock} label="Under review" value={figure(summary, (s) => s.courses.underReview ?? '—')} />
        <StatCard icon={Archive} label="Archived" value={figure(summary, (s) => s.courses.archived)} />
        <StatCard icon={Users} label="Total enrolments" value={figure(summary, (s) => s.enrolments ?? '—')} />
      </div>
      <Card>
        <div className="mb-3 grid gap-2 md:grid-cols-[minmax(0,1fr)_auto]">
          <div className="relative min-w-0">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
            <input type="search" aria-label="Search courses" placeholder="Search by title or code" maxLength={120} value={text} onChange={(e) => setText(e.target.value)} className={cx(control, 'pl-9')} />
          </div>
          <Link href="/admin/courses/new" className={buttonClass('accent')}><Plus className="size-4" aria-hidden /> New course</Link>
        </div>
        <div className="mb-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
          {picker('Subject', 'All subjects', 'subjectId', options.data?.subjects ?? [])}
          {picker('Level', 'All levels', 'educationLevelId', options.data?.levels ?? [])}
          {picker('Tutor', 'All tutors', 'tutorId', options.data?.tutors ?? [])}
          <select aria-label="Category" className={control} value={filters.category} onChange={(e) => set({ category: e.target.value })}>
            <option value="">All categories</option>
            {categories.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <select aria-label="Status" className={control} value={filters.status} onChange={(e) => set({ status: e.target.value })}>
            <option value="">All statuses</option>
            <option value="DRAFT">Draft</option>
            <option value="IN_REVIEW">Under review</option>
            <option value="PUBLISHED">Published</option>
            <option value="ARCHIVED">Archived</option>
          </select>
        </div>
        {results()}
      </Card>
    </>
  );
}
