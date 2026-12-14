'use client';

import Link from 'next/link';
import { Query } from '@/components/query';
import { Card, EmptyState, StatCard, Table } from '@/components/ui';
import { useDeadline } from '@/hooks/assignment';
import { useExamAnalytics, type ExamAnalytics } from '@/hooks/exam';
import { useExaminations } from '@/hooks/student';
import type { Examination } from '@/lib/student';
import { BarChart3, Percent, Target, Trophy } from 'lucide-react';

const pct = (n: number | null) => (n === null ? '—' : `${n}%`);

function Summary({ data }: { data: ExamAnalytics }) {
  if (!data.attemptedCount) return <EmptyState title="No released results yet">Your results and scores appear here once they are released.</EmptyState>;
  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard icon={BarChart3} label="Results counted" value={data.attemptedCount} />
        <StatCard icon={Percent} label="Average score" value={pct(data.averageScorePercentage)} />
        <StatCard icon={Trophy} label="Highest score" value={pct(data.highestScorePercentage)} />
        <StatCard icon={Target} label="Pass rate" value={pct(data.passPercentage)} />
      </div>
      {data.attemptedCount < 3 && <p className="mt-3 text-xs text-slate-500">With fewer than three results there is not enough to show a trend or strong and weak areas.</p>}
    </>
  );
}

function Attempts({ exams }: { exams: Examination[] }) {
  const when = useDeadline();
  const rows = exams.flatMap((e) => (e.attempts ?? []).map((a) => ({ e, a }))).sort((x, y) => y.a.startedAt.localeCompare(x.a.startedAt));
  if (!rows.length) return <EmptyState title="No attempts yet">Examinations you have taken appear here.</EmptyState>;
  return (
    <Table head={['Examination', 'Attempt', 'Submitted', 'Marks', 'Result']} rows={rows.map(({ e, a }) => [
      <span key="t" className="break-words">{e.title}</span>,
      a.attemptNumber,
      a.submittedAt ? when(a.submittedAt) : 'Not submitted',
      a.marksObtained === null ? '—' : `${a.marksObtained} / ${a.totalMarks}`,
      a.resultStatus === 'PUBLISHED'
        ? <Link key="r" href={`/student/examinations/results/${a.id}`} className="inline-flex min-h-11 items-center font-semibold text-(--accent)" aria-label={`View result of ${e.title}, attempt ${a.attemptNumber}`}>View</Link>
        : a.attemptStatus === 'IN_PROGRESS' ? 'In progress' : 'Pending',
    ])} />
  );
}

export default function ResultsPage() {
  return (
    <>
      <Link href="/student/examinations" className="inline-flex min-h-11 items-center text-sm font-semibold text-(--accent)">← Examinations</Link>
      <Card title="Performance summary">
        <Query query={useExamAnalytics()}>{(data) => <Summary data={data} />}</Query>
        <p className="mt-3 text-xs text-slate-500">Figures cover formal examinations whose results have been released, as calculated by the platform.</p>
      </Card>
      <Card title="Your attempts">
        <Query query={useExaminations()}>{(exams) => <Attempts exams={exams} />}</Query>
      </Card>
    </>
  );
}
