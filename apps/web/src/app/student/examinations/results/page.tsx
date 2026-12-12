'use client';

import Link from 'next/link';
import { Query } from '@/components/query';
import { Card, EmptyState, StatCard, Unavailable } from '@/components/ui';
import { useExamAnalytics, type ExamAnalytics } from '@/hooks/exam';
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

export default function ResultsPage() {
  return (
    <>
      <Link href="/student/examinations" className="inline-flex min-h-11 items-center text-sm font-semibold text-(--accent)">← Examinations</Link>
      <Card title="Performance summary">
        <Query query={useExamAnalytics()}>{(data) => <Summary data={data} />}</Query>
        <p className="mt-3 text-xs text-slate-500">Figures cover formal examinations whose results have been released, as calculated by the platform.</p>
      </Card>
      <Card title="Your results">
        <Unavailable title="A list of your attempts is not available yet">
          The platform has no way to list a student’s past attempts, so they cannot be shown here. A result opens from the page you land on after submitting.
        </Unavailable>
      </Card>
    </>
  );
}
