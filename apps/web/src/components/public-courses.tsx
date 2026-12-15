'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { BookOpen, CheckCircle2 } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useRef, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import {
  cataloguePath, DIFFICULTIES, filterQuery, hasFilters, outcomesOf, PAGE_SIZE, parseFilters, subjectGroups, words,
  type CatalogueCourse, type CourseTutor, type Filters, type Subject,
} from '@/lib/discovery';
import { asCatalogue, asContent, asCourse } from '@/lib/publicCourses';
import { useSession } from '@/lib/session';
import { ExploreCard, SearchBox, Skeleton } from './discovery/catalogue';
import { Curriculum } from './discovery/details';
import { buttonClass, Button, Card, cx, EmptyState, ErrorState, LoadingState } from './ui';

const control = 'min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm';

/**
 * A public read. `networkMode: 'always'` matters: by default a browser that reports itself offline
 * pauses the request, which would leave "Loading courses" on screen for ever.
 */
function usePublic<T>(path: string | null, read: (data: unknown) => T, keep?: boolean) {
  return useQuery({
    queryKey: ['public', path],
    queryFn: async () => read(await api<unknown>(path!)),
    enabled: !!path,
    networkMode: 'always',
    placeholderData: keep ? keepPreviousData : undefined,
  });
}

export function PublicCatalogue() {
  const pathname = usePathname();
  const filters = parseFilters(useSearchParams());
  const catalogue = usePublic(cataloguePath(filters), asCatalogue, true);
  // Only fills the subject picker; the list does not wait for it.
  const subjects = usePublic('/academic/subjects?limit=100', (d) => (d as { items?: Subject[] })?.items ?? []);

  const latest = useRef(filters);
  latest.current = filters;
  const [set] = useState(() => (patch: Partial<Filters>) =>
    window.history.replaceState(null, '', `${pathname}${filterQuery({ ...latest.current, page: 1, ...patch })}`));
  const [setSearch] = useState(() => (search: string) => set({ search }));
  const clear = () => set({ search: '', subjectId: '', difficulty: '' });

  const data = catalogue.data;
  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;

  function results() {
    if (catalogue.isError) return <ErrorState message={catalogue.error.message} onRetry={() => void catalogue.refetch()} />;
    if (!data) return <Skeleton />;
    if (!data.items.length) {
      if (data.total > 0) {
        return (
          <EmptyState title="There are no courses on this page">
            <Button variant="outline" onClick={() => set({ page: 1 })}>Go to the first page</Button>
          </EmptyState>
        );
      }
      return hasFilters(filters) ? (
        <EmptyState title="No courses match your search">
          <p className="mb-2">Try another word or remove a filter.</p>
          <Button variant="outline" onClick={clear}>Clear search and filters</Button>
        </EmptyState>
      ) : <EmptyState title="No courses are available yet">Published courses will appear here.</EmptyState>;
    }
    return (
      <div aria-busy={catalogue.isPlaceholderData} className={cx('space-y-3', catalogue.isPlaceholderData && 'opacity-60')}>
        <p className="text-xs text-slate-500" role="status">
          {data.total} {data.total === 1 ? 'course' : 'courses'}{pages > 1 ? ` · page ${data.page} of ${pages}` : ''}
        </p>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {data.items.map((c) => (
            <ExploreCard key={c.id} course={c} category={subjects.data?.find((s) => s.id === c.subjectId)?.subjectCategory}
              tutors="" enrolled={false} href={`/courses/${c.id}${filterQuery(filters)}`} />
          ))}
        </ul>
        {pages > 1 && (
          <nav aria-label="Pages" className="flex items-center justify-center gap-3">
            <Button variant="outline" disabled={filters.page <= 1} onClick={() => set({ page: filters.page - 1 })}>Previous</Button>
            <span className="text-sm">{filters.page} / {pages}</span>
            <Button variant="outline" disabled={filters.page >= pages} onClick={() => set({ page: filters.page + 1 })}>Next</Button>
          </nav>
        )}
      </div>
    );
  }

  return (
    <>
      <div className="grid gap-2 md:grid-cols-[minmax(0,1fr)_14rem_12rem]">
        <SearchBox value={filters.search} onSearch={setSearch} />
        <select aria-label="Subject" value={filters.subjectId} onChange={(e) => set({ subjectId: e.target.value })} className={control}>
          <option value="">All subjects</option>
          {subjectGroups(subjects.data ?? []).map(([category, list]) => (
            <optgroup key={category} label={category}>
              {list.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </optgroup>
          ))}
        </select>
        <select aria-label="Difficulty level" value={filters.difficulty} onChange={(e) => set({ difficulty: e.target.value })} className={control}>
          <option value="">All levels</option>
          {DIFFICULTIES.map((d) => <option key={d} value={d}>{words(d)}</option>)}
        </select>
      </div>
      {results()}
    </>
  );
}

function Join({ course }: { course: CatalogueCourse }) {
  const { status, user } = useSession();
  const target = `/student/explore/${course.id}`;
  if (status === 'authenticated') {
    return user!.roles.includes('STUDENT')
      ? <Link href={target} className={buttonClass()}>Enrol or continue</Link>
      : <p className="text-sm text-slate-600">Enrolment is available to student accounts.</p>;
  }
  return (
    <div className="flex flex-wrap gap-2">
      <Link href={`/login?next=${encodeURIComponent(target)}`} className={buttonClass()}>Log in to enrol</Link>
      <Link href="/register" className={buttonClass('outline')}>Create a student account</Link>
    </div>
  );
}

function Details({ course }: { course: CatalogueCourse }) {
  const id = encodeURIComponent(course.id);
  const content = usePublic(course.publishedVersionId ? `/courses/${id}/content` : null, asContent);
  const tutors = usePublic(`/discovery/tutors/search?limit=50&courseId=${id}`, (d) => (d as { tutors?: CourseTutor[] })?.tutors ?? []);
  const outcomes = content.data ? outcomesOf(content.data.modules) : [];

  return (
    <>
      {course.status !== 'PUBLISHED' && (
        <p role="note" className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">This course is not published. It is visible only because of your account’s access.</p>
      )}
      <Card>
        <div className="flex items-start gap-3">
          <span className="rounded-xl bg-(--accent-soft) p-4 text-(--accent)"><BookOpen className="size-6" aria-hidden /></span>
          <div className="min-w-0 flex-1">
            <h1 className="break-words text-2xl font-bold">{course.courseName}</h1>
          </div>
        </div>
        <ul aria-label="Course facts" className="mt-3 flex flex-wrap gap-2">
          {[course.subjectName, course.educationLevelName, words(course.difficultyLevel), course.estimatedHours ? `${course.estimatedHours} hours` : null,
            course.lessonCount ? `${course.lessonCount} ${course.lessonCount === 1 ? 'lesson' : 'lessons'}` : null, course.languageCode?.toUpperCase()]
            .filter(Boolean).map((fact) => <li key={fact} className="rounded-full border border-slate-200 px-3 py-1 text-xs font-semibold text-slate-700">{fact}</li>)}
        </ul>
        <p className="my-4 whitespace-pre-line break-words text-sm text-slate-700">{course.shortDescription ?? 'No description yet.'}</p>
        <Join course={course} />
      </Card>
      {outcomes.length > 0 && (
        <Card title="Learning outcomes">
          <ul className="space-y-1">
            {outcomes.map((o) => (
              <li key={o} className="flex gap-2 text-sm"><CheckCircle2 className="mt-0.5 size-4 shrink-0 text-(--accent)" aria-hidden /><span className="min-w-0 break-words">{o}</span></li>
            ))}
          </ul>
        </Card>
      )}
      <Card title="Curriculum">
        {!course.publishedVersionId ? <EmptyState title="Curriculum not published yet" />
          : content.isError ? <ErrorState message={content.error.message} onRetry={() => void content.refetch()} />
          : content.data ? (
            <>
              {content.data.modules.length > 0 && <p className="mb-2 text-sm text-slate-600">There {content.data.modules.length === 1 ? 'is 1 module' : `are ${content.data.modules.length} modules`} in this course.</p>}
              <Curriculum content={content.data} />
            </>
          ) : <LoadingState label="Loading curriculum" />}
      </Card>
      {!!tutors.data?.length && (
        <Card title="Tutors">
          <ul className="space-y-2">
            {tutors.data.map((t) => (
              <li key={t.tutorId} className="text-sm"><strong>{t.displayName}</strong>{t.headline ? ` · ${t.headline}` : ''}</li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}

export function PublicCourseDetails({ courseId }: { courseId: string }) {
  const course = usePublic(`/courses/${encodeURIComponent(courseId)}`, asCourse);
  // A malformed, unknown or unpublished id: trying again cannot help.
  const gone = course.error instanceof ApiError && [400, 403, 404].includes(course.error.status);
  return (
    <div className="mx-auto max-w-4xl space-y-4 px-4 py-10">
      <Link href="/courses" className="inline-flex min-h-11 items-center text-sm font-semibold text-blue-700">← All courses</Link>
      {course.isError
        ? gone
          ? <EmptyState title="This course is not available">It may have been removed or not yet published.</EmptyState>
          : <ErrorState message={course.error.message} onRetry={() => void course.refetch()} />
        : course.data ? <Details course={course.data} /> : <LoadingState label="Loading course" />}
    </div>
  );
}
