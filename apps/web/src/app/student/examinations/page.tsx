'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Query } from '@/components/query';
import { Badge } from '@/components/student/badge';
import { buttonClass, cx, EmptyState } from '@/components/ui';
import { useDeadline } from '@/hooks/assignment';
import { useCourseSubjects, useExaminations } from '@/hooks/student';
import { availability, matchesExamFilter, progressOf, sortExams, type Availability, type ExamFilter } from '@/lib/exam';
import type { Examination, Tone } from '@/lib/student';

const FILTERS: [ExamFilter, string][] = [['ALL', 'All Examinations'], ['UPCOMING', 'Upcoming'], ['OPEN', 'Available Now'], ['IN_PROGRESS', 'In Progress'], ['COMPLETED', 'Completed'], ['RESULTS', 'Results Available'], ['CLOSED', 'Closed']];
const BADGE: Record<Availability, { label: string; tone: Tone }> = {
  OPEN: { label: 'Available Now', tone: 'good' }, UPCOMING: { label: 'Upcoming', tone: 'info' }, CLOSED: { label: 'Closed', tone: 'neutral' },
};

function ExamList({ list }: { list: Examination[] }) {
  const [filter, setFilter] = useState<ExamFilter>('ALL');
  const when = useDeadline();
  const { metaOf } = useCourseSubjects([...new Set(list.flatMap((e) => (e.courseId ? [e.courseId] : [])))]);
  const shown = sortExams(list).filter((e) => matchesExamFilter(e, filter));

  if (!list.length) return <EmptyState title="No examinations available">Examinations set for you appear here.</EmptyState>;
  return (
    <>
      <div role="group" aria-label="Filter examinations" className="flex flex-wrap gap-2">
        {FILTERS.map(([value, label]) => (
          <button key={value} type="button" aria-pressed={filter === value} onClick={() => setFilter(value)}
            className={cx('min-h-11 rounded-full border px-4 text-sm font-semibold', filter === value ? 'border-(--accent) bg-(--accent) text-white' : 'border-slate-300 bg-white')}>
            {label} ({list.filter((e) => matchesExamFilter(e, value)).length})
          </button>
        ))}
      </div>
      {shown.length ? (
        <ul className="grid gap-3 lg:grid-cols-2">
          {shown.map((e) => {
            const meta = e.courseId ? metaOf(e.courseId) : undefined;
            const state = availability(e);
            const mine = progressOf(e);
            const badge = mine.running ? { label: 'In Progress', tone: 'info' as const }
              : mine.finished && !mine.left ? { label: 'Completed', tone: 'good' as const }
              : BADGE[state];
            const startable = state === 'OPEN' && !mine.running && mine.left > 0;
            const facts: [string, string][] = [
              ['Course', e.courseId ? (meta?.courseName ?? '…') : 'Not specified'],
              ['Subject', meta?.subjectName ?? 'Not specified'],
              ['Opens', when(e.startAt)],
              ['Closes', when(e.endAt)],
              ['Duration', `${e.durationMinutes} minutes`],
              ['Maximum marks', e.totalMarks === undefined ? 'Not specified' : String(e.totalMarks)],
              ['Passing marks', e.passingMarks ? String(e.passingMarks) : 'Not specified'],
              ['Questions', e.questionCount == null ? 'Not specified' : String(e.questionCount)],
              ['Attempts used', `${mine.used} of ${e.attemptLimit ?? 1}`],
            ];
            return (
              <li key={e.id} className="flex min-w-0 flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4">
                <div className="flex items-start justify-between gap-2">
                  <h2 className="min-w-0 text-sm font-bold break-words">{e.title}</h2>
                  <Badge {...badge} />
                </div>
                <dl className="grid grid-cols-2 gap-2 text-xs">
                  {facts.map(([term, value]) => <div key={term}><dt className="text-slate-500">{term}</dt><dd className="font-semibold">{value}</dd></div>)}
                </dl>
                <div className="mt-auto flex flex-wrap gap-2">
                  {mine.running && <Link href={`/student/examinations/${e.id}/attempt?attempt=${encodeURIComponent(mine.running.id)}`} className={buttonClass('accent')} aria-label={`Resume ${e.title}`}>Resume</Link>}
                  <Link href={`/student/examinations/${e.id}`} className={buttonClass(startable ? 'accent' : 'outline')} aria-label={`${startable ? 'Open' : 'View'} ${e.title}`}>
                    {startable ? 'Open' : 'View details'}
                  </Link>
                  {mine.released && <Link href={`/student/examinations/results/${mine.released.id}`} className={buttonClass('outline')} aria-label={`View result of ${e.title}`}>View result</Link>}
                </div>
              </li>
            );
          })}
        </ul>
      ) : <EmptyState title="Nothing in this view" />}
    </>
  );
}

export default function ExaminationsPage() {
  const exams = useExaminations();
  return (
    <>
      <Link href="/student/examinations/results" className="inline-flex min-h-11 items-center text-sm font-semibold text-(--accent)">Results and performance →</Link>
      <Query query={exams}>{(list) => <ExamList list={list} />}</Query>
    </>
  );
}
