'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Query } from '@/components/query';
import { Badge } from '@/components/student/badge';
import { AlertTriangle, CheckCircle2, ClipboardList, Clock, Send } from 'lucide-react';
import { Button, buttonClass, cx, EmptyState, StatCard } from '@/components/ui';
import { useDeadline } from '@/hooks/assignment';
import { useAssignments, useCourseSubjects } from '@/hooks/student';
import { matchesFilter, releasedEvaluation, selectAssignments, type AssignmentFilter, type AssignmentSort } from '@/lib/assignment';
import { assignmentStatus, isPending, type Assignment } from '@/lib/student';

const FILTERS: [AssignmentFilter, string][] = [['ALL', 'All Assignments'], ['PENDING', 'Pending'], ['SUBMITTED', 'Submitted'], ['UNDER_REVIEW', 'Under Review'], ['EVALUATED', 'Evaluated'], ['OVERDUE', 'Overdue']];

function AssignmentList({ list }: { list: Assignment[] }) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<AssignmentFilter>('ALL');
  const [sort, setSort] = useState<AssignmentSort>('deadline');
  const when = useDeadline();
  const { metaOf } = useCourseSubjects([...new Set(list.map((a) => a.courseId))]);
  const courseText = (id: string) => `${metaOf(id)?.courseName ?? ''} ${metaOf(id)?.subjectName ?? ''}`;
  const shown = selectAssignments(list, { search, filter, sort, courseText });

  const count = (value: AssignmentFilter) => list.filter((a) => matchesFilter(a, value)).length;

  if (!list.length) return <EmptyState title="No assignments yet">Work your tutors set appears here.</EmptyState>;
  return (
    <>
      <section aria-label="Assignment summary" className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <StatCard icon={ClipboardList} label="Total" value={list.length} />
        <StatCard icon={Clock} label="Pending" value={count('PENDING')} />
        <StatCard icon={Send} label="Submitted" value={count('SUBMITTED')} />
        <StatCard icon={CheckCircle2} label="Evaluated" value={count('EVALUATED')} />
        <StatCard icon={AlertTriangle} label="Overdue" value={count('OVERDUE')} />
      </section>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by title, course or subject" aria-label="Search assignments"
          className="min-h-11 w-full min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 text-sm" />
        <label className="flex items-center gap-2 text-sm font-semibold">
          Sort by
          <select value={sort} onChange={(e) => setSort(e.target.value as AssignmentSort)} className="min-h-11 flex-1 rounded-lg border border-slate-300 bg-white px-2 text-sm font-normal">
            <option value="deadline">Nearest deadline</option>
            <option value="assigned">Recently assigned</option>
            <option value="updated">Recently updated</option>
          </select>
        </label>
      </div>
      <div role="group" aria-label="Filter assignments" className="flex flex-wrap gap-2">
        {/* Under Review is offered only when some work is in that state. */}
        {FILTERS.filter(([value]) => value !== 'UNDER_REVIEW' || count(value) > 0).map(([value, label]) => (
          <button key={value} type="button" aria-pressed={filter === value} onClick={() => setFilter(value)}
            className={cx('min-h-11 rounded-full border px-4 text-sm font-semibold', filter === value ? 'border-(--accent) bg-(--accent) text-white' : 'border-slate-300 bg-white')}>
            {label} ({count(value)})
          </button>
        ))}
      </div>
      {shown.length ? (
        <ul className="grid gap-3 lg:grid-cols-2">
          {shown.map((a) => {
            const evaluation = releasedEvaluation(a.latestSubmission);
            const facts: [string, string][] = [
              ['Course', metaOf(a.courseId)?.courseName ?? '…'],
              ['Subject', metaOf(a.courseId)?.subjectName ?? 'Not specified'],
              ['Assigned', a.startAt ? when(a.startAt) : 'Not specified'],
              ['Due', when(a.dueAt)],
              ['Marks', evaluation ? `${evaluation.marksObtained} / ${evaluation.maximumMarks}` : 'Not released'],
            ];
            return (
              <li key={a.id} className="flex min-w-0 flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4">
                <div className="flex items-start justify-between gap-2">
                  <h2 className="min-w-0 text-sm font-bold break-words">{a.title}</h2>
                  <Badge {...assignmentStatus(a)} />
                </div>
                {a.description && <p className="line-clamp-2 text-xs break-words text-slate-600">{a.description}</p>}
                <dl className="grid grid-cols-2 gap-2 text-xs">
                  {facts.map(([term, value]) => <div key={term}><dt className="text-slate-500">{term}</dt><dd className="font-semibold">{value}</dd></div>)}
                </dl>
                <div className="mt-auto flex flex-wrap gap-2">
                  <Link href={`/student/assignments/${a.id}`} className={buttonClass('outline')} aria-label={`View ${a.title}`}>View</Link>
                  {/* The details decide whether a submission is still accepted. */}
                  {isPending(a) && <Link href={`/student/assignments/${a.id}/submit`} className={buttonClass('accent')} aria-label={`Submit ${a.title}`}>Submit</Link>}
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState title="No assignments match">
          <Button variant="outline" onClick={() => { setSearch(''); setFilter('ALL'); }}>Clear search and filter</Button>
        </EmptyState>
      )}
    </>
  );
}

export default function AssignmentsPage() {
  const assignments = useAssignments();
  return (
    <>
      <Link href="/student/submissions" className="inline-flex min-h-11 items-center text-sm font-semibold text-(--accent)">Submission history →</Link>
      <Query query={assignments}>{(list) => <AssignmentList list={list} />}</Query>
    </>
  );
}
