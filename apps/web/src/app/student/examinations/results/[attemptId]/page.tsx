'use client';

import { Hourglass } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { CourseGate } from '@/components/course/CourseGate';
import { useApi } from '@/components/query';
import { Badge } from '@/components/student/badge';
import { buttonClass, Card, Table } from '@/components/ui';
import { useDeadline } from '@/hooks/assignment';
import { useInstructions } from '@/hooks/exam';
import { ApiError } from '@/lib/api';
import { outcome, type Attempt } from '@/lib/exam';
import type { Tone } from '@/lib/student';

const TONE: Record<string, Tone> = { Correct: 'good', Incorrect: 'bad', Awarded: 'info', 'Awaiting marking': 'neutral', 'Not answered': 'neutral' };

function Result({ attempt }: { attempt: Attempt }) {
  const when = useDeadline();
  const title = useInstructions(attempt.examinationId).data?.title ?? 'Examination';
  const { result } = attempt;
  const questions = [...attempt.questions].sort((a, b) => a.sequenceNumber - b.sequenceNumber);
  return (
    <>
      <Link href="/student/examinations/results" className="inline-flex min-h-11 items-center text-sm font-semibold text-(--accent)">← Results</Link>
      <Card>
        <div className="flex items-start justify-between gap-2">
          <h2 className="min-w-0 text-lg font-bold break-words">{title}</h2>
          {result && <Badge label={result.passStatus === 'PASS' ? 'Passed' : 'Not passed'} tone={result.passStatus === 'PASS' ? 'good' : 'bad'} />}
        </div>
        <p className="text-xs text-slate-500">Attempt {attempt.attemptNumber}{attempt.submittedAt && ` · Submitted ${when(attempt.submittedAt)}`}{result?.publishedAt && ` · Released ${when(result.publishedAt)}`}</p>
        {result && (
          <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div><dt className="text-xs text-slate-500">Marks obtained</dt><dd className="text-2xl font-bold">{result.marksObtained} / {result.totalMarks}</dd></div>
            <div><dt className="text-xs text-slate-500">Percentage</dt><dd className="text-2xl font-bold">{result.percentage}%</dd></div>
            <div><dt className="text-xs text-slate-500">Result</dt><dd className="text-2xl font-bold">{result.passStatus === 'PASS' ? 'Pass' : 'Fail'}</dd></div>
          </dl>
        )}
        <p className="mt-3 text-xs text-slate-500">Pass or fail is the platform’s own decision against the examination’s passing marks.</p>
      </Card>
      <Card title="Marks by question">
        <Table head={['No.', 'Question', 'Outcome', 'Marks']} rows={questions.map((q, i) => [
          i + 1,
          <span key="t" className="line-clamp-2 break-words">{q.questionSnapshot.questionText}</span>,
          <Badge key="o" label={outcome(q)} tone={TONE[outcome(q)]} />,
          q.answer?.awardedMarks == null ? `— / ${q.marks}` : `${q.answer.awardedMarks} / ${q.marks}`,
        ])} />
        <p className="mt-3 text-xs text-slate-500">Tutor comments and subject-wise results are not available from the platform yet.</p>
      </Card>
    </>
  );
}

function Pending() {
  return (
    <div role="status" className="flex flex-col items-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-10 text-center">
      <Hourglass className="size-8 text-slate-400" aria-hidden />
      <h2 className="font-bold">Results pending</h2>
      <p className="text-sm text-slate-600">Your result has not been released yet. It appears here as soon as your tutor releases it.</p>
      <Link href="/student/examinations" className={buttonClass('accent')}>Back to examinations</Link>
    </div>
  );
}

export default function ResultPage() {
  const { attemptId } = useParams<{ attemptId: string }>();
  // The API refuses this until the result is released, and for anyone but the student who sat the attempt.
  const result = useApi<Attempt>(`/examination-attempts/${encodeURIComponent(attemptId)}/result`, { refetchOnMount: 'always' });
  if (result.error instanceof ApiError && result.error.status === 403 && /not been published/i.test(result.error.message)) return <Pending />;
  return <CourseGate query={result} thing="result">{(attempt) => <Result attempt={attempt} />}</CourseGate>;
}
