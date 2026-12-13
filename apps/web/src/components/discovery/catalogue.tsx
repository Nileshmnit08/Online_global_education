'use client';

import { BookOpen, Search, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { useCatalogue, useSubjects, useTutors } from '@/hooks/discovery';
import { useCourseEnrolments } from '@/hooks/student';
import {
  DIFFICULTIES, enrolmentFor, filterQuery, hasFilters, PAGE_SIZE, parseFilters, SEARCH_MAX, subjectGroups, tutorsOf, words,
  type CatalogueCourse, type Filters,
} from '@/lib/discovery';
import { Badge } from '../student/badge';
import { Button, cx, EmptyState, ErrorState } from '../ui';

export const SEARCH_DELAY_MS = 400;
const control = 'min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm';
const grid = 'grid gap-3 sm:grid-cols-2 xl:grid-cols-3';

export function Skeleton() {
  return (
    <div role="status">
      <span className="sr-only">Loading courses…</span>
      <ul className={grid} aria-hidden>
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <li key={i} className="animate-pulse space-y-3 rounded-xl border border-slate-200 bg-white p-3">
            <div className="h-24 rounded-lg bg-slate-100" />
            <div className="h-4 w-3/4 rounded bg-slate-100" />
            <div className="h-3 rounded bg-slate-100" />
            <div className="h-3 w-1/2 rounded bg-slate-100" />
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ExploreCard({ course, category, tutors, enrolled, href }: { course: CatalogueCourse; category?: string | null; tutors: string; enrolled: boolean; href: string }) {
  return (
    <li className="relative flex min-w-0 flex-col gap-2 rounded-xl border border-slate-200 bg-white p-3 hover:shadow-md focus-within:ring-2 focus-within:ring-(--accent)">
      {/* The API has no course images; a neutral panel stands in. */}
      <div className="flex h-24 items-center justify-center rounded-lg bg-(--accent-soft) text-(--accent)">
        <BookOpen className="size-8" aria-hidden />
      </div>
      <div className="flex items-start justify-between gap-2">
        <h3 className="min-w-0 break-words text-sm font-bold">
          {/* The link covers the whole card, so the card is one target with one name. */}
          <Link href={href} className="after:absolute after:inset-0">{course.courseName}</Link>
        </h3>
        {enrolled && <Badge label="Enrolled" tone="good" />}
      </div>
      <p className="line-clamp-3 text-xs text-slate-600">{course.shortDescription ?? 'No description yet.'}</p>
      <p className="text-xs text-slate-500">{[category, course.subjectName].filter(Boolean).join(' · ') || 'No subject'}</p>
      {tutors && <p className="text-xs text-slate-500">Tutor: {tutors}</p>}
      <p className="mt-auto text-xs font-semibold text-slate-700">
        {[words(course.difficultyLevel), course.estimatedHours ? `${course.estimatedHours} hours` : null, course.educationLevelName, `${course.lessonCount} ${course.lessonCount === 1 ? 'lesson' : 'lessons'}`]
          .filter(Boolean).join(' · ')}
      </p>
    </li>
  );
}

/** The box holds what is typed; the address bar and the request follow once typing pauses. */
export function SearchBox({ value, onSearch }: { value: string; onSearch: (next: string) => void }) {
  const [text, setText] = useState(value);
  const sent = useRef(value);
  // Follow changes made elsewhere (back button, "Clear all") without overwriting what is being typed.
  useEffect(() => {
    if (value !== sent.current) {
      sent.current = value;
      setText(value);
    }
  }, [value]);
  useEffect(() => {
    const next = text.trim();
    if (next === sent.current) return;
    const timer = setTimeout(() => {
      sent.current = next;
      onSearch(next);
    }, SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [text, onSearch]);

  return (
    <div className="relative min-w-0">
      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
      <input type="search" value={text} maxLength={SEARCH_MAX} onChange={(e) => setText(e.target.value)} aria-label="Search courses"
        placeholder="Search by title, code or description" className={cx(control, 'pl-9 pr-12 [&::-webkit-search-cancel-button]:hidden')} />
      {text && (
        <button type="button" aria-label="Clear search" className="absolute inset-y-0 right-0 flex w-11 items-center justify-center"
          onClick={() => { setText(''); sent.current = ''; onSearch(''); }}>
          <X className="size-4" aria-hidden />
        </button>
      )}
    </div>
  );
}

export function ExploreCatalogue() {
  const pathname = usePathname();
  const filters = parseFilters(useSearchParams());
  const catalogue = useCatalogue(filters);
  const subjects = useSubjects();
  const tutors = useTutors();
  const enrolments = useCourseEnrolments();

  // A ref keeps the callback stable, so a filter change does not restart the search delay. The history API
  // updates the address bar at once (the router can lag on a slow network and overwrite what is being typed).
  const latest = useRef(filters);
  latest.current = filters;
  const [set] = useState(() => (patch: Partial<Filters>) =>
    window.history.replaceState(null, '', `${pathname}${filterQuery({ ...latest.current, page: 1, ...patch })}`));
  const [setSearch] = useState(() => (search: string) => set({ search }));

  const clear = () => set({ search: '', subjectId: '', difficulty: '' });
  const subjectById = new Map((subjects.data?.items ?? []).map((s) => [s.id, s]));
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
      ) : <EmptyState title="No courses published yet">Published courses will appear here.</EmptyState>;
    }
    return (
      <div aria-busy={catalogue.isPlaceholderData} className={cx('space-y-3', catalogue.isPlaceholderData && 'opacity-60')}>
        <p className="text-xs text-slate-500" role="status">
          {data.total} {data.total === 1 ? 'course' : 'courses'}{pages > 1 ? ` · page ${data.page} of ${pages}` : ''}
        </p>
        <ul className={grid}>
          {data.items.map((c) => (
            <ExploreCard key={c.id} course={c} category={subjectById.get(c.subjectId)?.subjectCategory}
              tutors={tutorsOf(tutors.data?.tutors ?? [], c.id).map((t) => t.displayName).join(', ')}
              enrolled={enrolmentFor(c, enrolments.data ?? []) === 'ENROLLED'}
              href={`${pathname}/${c.id}${filterQuery(filters)}`} />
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
          {subjectGroups(subjects.data?.items ?? []).map(([category, list]) => (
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
      {subjects.isError && <ErrorState message="Subjects could not be loaded, so the subject filter is incomplete." onRetry={() => void subjects.refetch()} />}
      {hasFilters(filters) && !!data?.items.length && (
        <button type="button" onClick={clear} className="min-h-11 text-sm font-semibold text-(--accent)">Clear search and filters</button>
      )}
      {results()}
    </>
  );
}
