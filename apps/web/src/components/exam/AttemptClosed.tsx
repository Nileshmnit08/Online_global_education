'use client';

import { CheckCircle2, Clock } from 'lucide-react';
import Link from 'next/link';
import { useDeadline } from '@/hooks/assignment';
import type { Attempt } from '@/lib/exam';
import { buttonClass, Card } from '../ui';

/** Shown for an attempt the server has closed: submitted by the student, or by the server at the deadline. */
export function AttemptClosed({ attempt, title }: { attempt: Attempt; title: string }) {
  const when = useDeadline();
  const auto = attempt.attemptStatus === 'AUTO_SUBMITTED';
  const Icon = auto ? Clock : CheckCircle2;
  return (
    <div className="mx-auto w-full max-w-xl p-3 sm:p-6">
      <Card>
        <div role="status" className="flex flex-col items-center gap-2 py-4 text-center">
          <Icon className={auto ? 'size-10 text-amber-600' : 'size-10 text-green-600'} aria-hidden />
          <h1 className="text-lg font-bold">{auto ? 'Time ran out. Your answers were submitted.' : 'Examination submitted'}</h1>
          <p className="text-sm">{title}</p>
          {auto && <p className="text-sm text-slate-600">The server closed this attempt at its deadline and submitted the answers you had saved.</p>}
          <dl className="my-2 space-y-1 text-sm">
            <div><dt className="inline text-slate-500">Attempt: </dt><dd className="inline font-semibold">{attempt.attemptNumber}</dd></div>
            {attempt.submittedAt && <div><dt className="inline text-slate-500">Submitted: </dt><dd className="inline font-semibold">{when(attempt.submittedAt)}</dd></div>}
          </dl>
          {attempt.resultStatus === 'PUBLISHED'
            ? <p className="text-sm font-semibold text-green-700">Your result has been released.</p>
            : <p className="text-sm text-slate-600">Results pending. They appear once your tutor releases them.</p>}
          <div className="flex flex-wrap justify-center gap-2">
            {attempt.resultStatus === 'PUBLISHED' && <Link href={`/student/examinations/results/${attempt.id}`} className={buttonClass('accent')}>View result</Link>}
            <Link href="/student/examinations" className={buttonClass('outline')}>Back to examinations</Link>
          </div>
        </div>
      </Card>
    </div>
  );
}
