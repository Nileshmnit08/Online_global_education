'use client';

import { Hourglass } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { CourseGate } from '@/components/course/CourseGate';
import { useApi } from '@/components/query';
import { Badge } from '@/components/student/badge';
import { buttonClass, Card } from '@/components/ui';
import { useDeadline } from '@/hooks/assignment';
import { useInstructions } from '@/hooks/exam';
import { ApiError } from '@/lib/api';
import { answerText, correctAnswerText, draftsFrom, outcome, spokenClock, type Attempt } from '@/lib/exam';
import type { Tone } from '@/lib/student';

const TONE: Record<string, Tone> = { Correct: 'good', Incorrect: 'bad', Awarded: 'info', 'Awaiting marking': 'neutral', 'Not answered': 'neutral' };

function Result({ attempt }: { attempt: Attempt }) {
  const when = useDeadline();
  const title = useInstructions(attempt.examinationId).data?.title ?? 'Examination';
  const { result } = attempt;
  const questions = [...attempt.questions].sort((a, b) => a.sequenceNumber - b.sequenceNumber);
  const given = draftsFrom(attempt);
  const released = attempt.answersReleased === true;
  const taken = attempt.submittedAt ? new Date(attempt.submittedAt).getTime() - new Date(attempt.startedAt).getTime() : null;
  return (
    <>
      <Link href="/student/examinations/results" className="inline-flex min-h-11 items-center text-sm font-semibold text-(--accent)">← Results</Link>
      <Card>
        <div className="flex items-start justify-between gap-2">
          <h2 className="min-w-0 text-lg font-bold break-words">{title}</h2>
          {result && <Badge label={result.passStatus === 'PASS' ? 'Passed' : 'Not passed'} tone={result.passStatus === 'PASS' ? 'good' : 'bad'} />}
        </div>
        <p className="text-xs text-slate-500">Attempt {attempt.attemptNumber}{attempt.submittedAt && ` · Submitted ${when(attempt.submittedAt)}`}{result?.publishedAt && ` · Released ${when(result.publishedAt)}`}{taken !== null && ` · Time taken ${spokenClock(taken)}`}</p>
        {result && (
          <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div><dt className="text-xs text-slate-500">Marks obtained</dt><dd className="text-2xl font-bold">{result.marksObtained} / {result.totalMarks}</dd></div>
            <div><dt className="text-xs text-slate-500">Percentage</dt><dd className="text-2xl font-bold">{result.percentage}%</dd></div>
            <div><dt className="text-xs text-slate-500">Result</dt><dd className="text-2xl font-bold">{result.passStatus === 'PASS' ? 'Pass' : 'Fail'}</dd></div>
          </dl>
        )}
        <p className="mt-3 text-xs text-slate-500">Pass or fail is the platform’s own decision against the examination’s passing marks.</p>
      </Card>
      <Card title="Question by question">
        {!released && (
          <p role="note" className="mb-3 rounded-lg bg-slate-100 px-3 py-2 text-sm">
            Marking for each question, correct answers and explanations are released after the examination closes
            {attempt.answersReleaseAt ? ` on ${when(attempt.answersReleaseAt)}` : ''}.
          </p>
        )}
        <ol className="divide-y divide-slate-100">
          {questions.map((q, i) => {
            const mine = answerText(q, given[q.questionId].data);
            const key = released ? correctAnswerText(q) : null;
            return (
              <li key={q.id} className="space-y-1 py-3 text-sm">
                <div className="flex items-start justify-between gap-2">
                  <p className="min-w-0 font-semibold break-words">{i + 1}. {q.questionSnapshot.questionText}</p>
                  {released && <Badge label={outcome(q)} tone={TONE[outcome(q)]} />}
                </div>
                <p className="break-words whitespace-pre-wrap"><span className="text-slate-500">Your answer: </span>{mine ?? 'Not answered'}</p>
                {key && <p className="break-words"><span className="text-slate-500">Correct answer: </span>{key}</p>}
                {released && q.questionSnapshot.explanation && <p className="break-words whitespace-pre-wrap"><span className="text-slate-500">Explanation: </span>{q.questionSnapshot.explanation}</p>}
                <p className="text-xs text-slate-500">
                  {released ? `Marks: ${q.answer?.awardedMarks ?? '—'} / ${q.marks}` : `Worth ${q.marks} mark(s)`}
                </p>
              </li>
            );
          })}
        </ol>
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
