'use client';

import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { AttemptClosed } from '@/components/exam/AttemptClosed';
import { ExamPlayer } from '@/components/exam/ExamPlayer';
import { CourseGate } from '@/components/course/CourseGate';
import { buttonClass, LoadingState } from '@/components/ui';
import { useAttempt, useInstructions } from '@/hooks/exam';
import { isInProgress, type Attempt } from '@/lib/exam';

function AttemptPage() {
  const { examId } = useParams<{ examId: string }>();
  const attemptId = useSearchParams().get('attempt');
  const router = useRouter();
  const [submitted, setSubmitted] = useState<Attempt | null>(null);
  // The attempt comes from the API every time, so a reload carries on with the same server deadline.
  const query = useAttempt(attemptId);
  const title = useInstructions(examId).data?.title ?? 'Examination';

  // Without an attempt in the address there is nothing to resume; starting is a deliberate step on the instructions page.
  useEffect(() => { if (!attemptId) router.replace(`/student/examinations/${examId}/instructions`); }, [attemptId, examId, router]);
  if (!attemptId) return <div className="p-6"><LoadingState label="Opening instructions" /></div>;

  return (
    <CourseGate query={query} thing="attempt">
      {(data) => {
        const attempt = submitted ?? data;
        if (attempt.examinationId !== examId) {
          return <div role="alert" className="m-6 space-y-2 text-center"><p className="font-semibold">This attempt belongs to a different examination.</p><Link href="/student/examinations" className={buttonClass('accent')}>Back to examinations</Link></div>;
        }
        return isInProgress(attempt)
          ? <ExamPlayer key={attempt.id} attempt={attempt} title={title} onSubmitted={setSubmitted} onClosed={() => void query.refetch()} />
          : <AttemptClosed attempt={attempt} title={title} />;
      }}
    </CourseGate>
  );
}

export default function Page() {
  return <Suspense fallback={<div className="p-6"><LoadingState /></div>}><AttemptPage /></Suspense>;
}
