'use client';

import Link from 'next/link';
import { useAssignments, useExaminations } from '@/hooks/student';
import { matchesFilter } from '@/lib/assignment';
import { matchesExamFilter } from '@/lib/exam';
import type { Assignment, Examination } from '@/lib/student';
import { Query } from '../query';
import { buttonClass, Card } from '../ui';

function Counts({ label, items }: { label: string; items: [string, number][] }) {
  return (
    <div role="group" aria-label={label}>
      <h3 className="text-sm font-bold">{label}</h3>
      <dl className="mt-2 grid grid-cols-3 gap-2 text-center">
        {items.map(([term, value]) => (
          <div key={term} className="flex flex-col-reverse rounded-lg bg-slate-50 p-2">
            <dt className="text-xs text-slate-600">{term}</dt>
            <dd className="text-xl font-bold">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function Assignments({ list }: { list: Assignment[] }) {
  return <Counts label="Assignments" items={(['PENDING', 'SUBMITTED', 'OVERDUE'] as const).map((f) => [f.charAt(0) + f.slice(1).toLowerCase(), list.filter((a) => matchesFilter(a, f)).length])} />;
}

function Assessments({ list }: { list: Examination[] }) {
  const count = (f: 'UPCOMING' | 'IN_PROGRESS' | 'COMPLETED') => list.filter((e) => matchesExamFilter(e, f)).length;
  const results = list
    .flatMap((e) => (e.attempts ?? []).filter((a) => a.resultStatus === 'PUBLISHED').map((a) => ({ e, a })))
    .sort((x, y) => y.a.startedAt.localeCompare(x.a.startedAt))
    .slice(0, 3);
  return (
    <div className="space-y-2">
      <Counts label="Assessments" items={[['Opening later', count('UPCOMING')], ['In progress', count('IN_PROGRESS')], ['Completed', count('COMPLETED')]]} />
      <h3 className="text-sm font-bold">Recent results</h3>
      {results.length ? (
        <ul className="divide-y divide-slate-100 text-sm">
          {results.map(({ e, a }) => (
            <li key={a.id}>
              <Link href={`/student/examinations/results/${a.id}`} className="flex min-h-11 items-center justify-between gap-2">
                <span className="min-w-0 truncate">{e.title}</span>
                <span className="font-semibold">{a.marksObtained} / {a.totalMarks}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-slate-600">No released results yet.</p>}
    </div>
  );
}

/** Assignment and assessment counts, recent results and the way into each. */
export function WorkSummary() {
  return (
    <Card title="Assignments and assessments">
      <div className="grid items-start gap-4 md:grid-cols-2">
        <Query query={useAssignments()}>{(list) => <Assignments list={list} />}</Query>
        <Query query={useExaminations()}>{(list) => <Assessments list={list} />}</Query>
      </div>
      <nav aria-label="Work shortcuts" className="mt-4 flex flex-wrap gap-2">
        <Link href="/student/assignments" className={buttonClass('accent')}>View Assignments</Link>
        <Link href="/student/examinations" className={buttonClass('outline')}>View Assessments</Link>
        <Link href="/student/courses" className={buttonClass('outline')}>Continue Learning</Link>
      </nav>
    </Card>
  );
}
