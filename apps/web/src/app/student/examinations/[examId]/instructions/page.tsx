'use client';

import { useMutation } from '@tanstack/react-query';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { CourseGate } from '@/components/course/CourseGate';
import { Button, buttonClass, Card } from '@/components/ui';
import { useDeadline } from '@/hooks/assignment';
import { useInstructions } from '@/hooks/exam';
import { useExaminations } from '@/hooks/student';
import { api } from '@/lib/api';
import { attemptEnd, availability, policyFacts, type Attempt, type ExamInstructions } from '@/lib/exam';

function Instructions({ exam }: { exam: ExamInstructions }) {
  const router = useRouter();
  const when = useDeadline();
  const [acknowledged, setAcknowledged] = useState(false);
  const starting = useRef(false);
  const listed = useExaminations().data?.find((e) => e.id === exam.examinationId);
  const policy = listed ? policyFacts(listed) : null;
  const state = availability(exam);

  // Starting creates the attempt and its server-side deadline. Starting again only resumes it.
  const start = useMutation({
    mutationFn: () => api<Attempt>(`/examinations/${encodeURIComponent(exam.examinationId)}/start`, { method: 'POST' }),
    onSuccess: (attempt) => router.push(`/student/examinations/${exam.examinationId}/attempt?attempt=${encodeURIComponent(attempt.id)}`),
    onSettled: (_data, error) => { if (error) starting.current = false; },
  });
  const rules: [string, string][] = [
    ['Duration', `${exam.durationMinutes} minutes from the moment you start.`],
    ['Submission deadline', `The server ends your attempt ${exam.durationMinutes} minutes after you start, or at ${when(exam.endAt)} if that is sooner. Answers saved by then are submitted for you.`],
    ['Moving between questions', 'You can go back and forth freely and change an answer until you submit.'],
    ['Saving', 'Each answer is saved as you give it. If you lose your connection, your answers are kept and saved when it returns. If you reload the page, you continue with the same time left.'],
    ['Attempts', policy ? `${policy.attemptLimit} attempt(s) allowed, ${listed?.attempts?.length ?? 0} used. Starting again while an attempt is running resumes it.` : 'The server applies the attempt limit when you start.'],
    ['Marking', policy?.negativeMarking && policy.negativeMarking !== 'None' ? `Negative marking applies. ${policy.negativeMarking}.` : 'No negative marking is configured.'],
  ];
  return (
    <>
      <Link href={`/student/examinations/${exam.examinationId}`} className="inline-flex min-h-11 items-center text-sm font-semibold text-(--accent)">← Examination details</Link>
      <Card title={`Instructions: ${exam.title}`}>
        <p className="mb-4 text-sm break-words whitespace-pre-wrap">{exam.description ?? 'No additional instructions were provided.'}</p>
        <dl className="space-y-3 text-sm">
          {rules.map(([term, text]) => <div key={term}><dt className="font-bold">{term}</dt><dd className="text-slate-700">{text}</dd></div>)}
        </dl>
        <p className="mt-3 text-xs text-slate-500">If you start now, your attempt would end by {when(attemptEnd(exam).toISOString())}.</p>
      </Card>
      <Card>
        {state === 'OPEN' ? (
          <div className="space-y-3">
            <label className="flex min-h-11 cursor-pointer items-start gap-3 text-sm">
              <input type="checkbox" checked={acknowledged} onChange={(e) => setAcknowledged(e.target.checked)} className="mt-0.5 size-5" />
              <span>I have read these instructions. I understand that starting the examination begins my attempt and the timer.</span>
            </label>
            {start.isError && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">The examination was not started. {start.error.message}</p>}
            <Button variant="accent" disabled={!acknowledged} busy={start.isPending} onClick={() => { if (!starting.current) { starting.current = true; start.mutate(); } }}>Start Examination</Button>
          </div>
        ) : (
          <div className="space-y-2">
            <p className="text-sm font-semibold">{state === 'UPCOMING' ? `This examination opens ${when(exam.startAt)}.` : 'This examination is closed.'}</p>
            <Link href="/student/examinations" className={buttonClass('outline')}>Back to examinations</Link>
          </div>
        )}
      </Card>
    </>
  );
}

export default function InstructionsPage() {
  const { examId } = useParams<{ examId: string }>();
  return <CourseGate query={useInstructions(examId)} thing="examination">{(exam) => <Instructions exam={exam} />}</CourseGate>;
}
