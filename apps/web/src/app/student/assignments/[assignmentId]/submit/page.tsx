'use client';

import { useQueryClient } from '@tanstack/react-query';
import { CheckCircle2 } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { SubmissionForm } from '@/components/assignment/SubmissionForm';
import { CourseGate } from '@/components/course/CourseGate';
import { buttonClass, Card } from '@/components/ui';
import { useAssignmentDetail, useDeadline } from '@/hooks/assignment';
import { eligibility, submittedAttempts, type AssignmentDetail, type Attempt } from '@/lib/assignment';
import { submissionLabel } from '@/lib/student';

function Submit({ a }: { a: AssignmentDetail }) {
  const [receipt, setReceipt] = useState<Attempt | null>(null);
  const queryClient = useQueryClient();
  const when = useDeadline();
  const state = eligibility(a);
  const back = `/student/assignments/${a.id}`;
  const revision = submittedAttempts(a.attempts)[0]?.revisionRequests?.at(-1);

  // Held here, so refreshed data (which may close the assignment) cannot hide the confirmation.
  if (receipt) {
    return (
      <Card>
        <div role="status" className="flex flex-col items-center gap-2 py-4 text-center">
          <CheckCircle2 className="size-10 text-green-600" aria-hidden />
          <h2 className="text-lg font-bold">Submission received</h2>
          <p className="text-sm">{a.title}</p>
          <dl className="my-2 space-y-1 text-sm">
            <div><dt className="inline text-slate-500">Status: </dt><dd className="inline font-semibold">{submissionLabel(receipt.submissionStatus).label}</dd></div>
            {receipt.submittedAt && <div><dt className="inline text-slate-500">Submitted: </dt><dd className="inline font-semibold">{when(receipt.submittedAt)}</dd></div>}
            <div><dt className="inline text-slate-500">Reference: </dt><dd className="inline font-mono text-xs break-all">{receipt.id}</dd></div>
          </dl>
          <div className="flex flex-wrap justify-center gap-2">
            <Link href={`/student/submissions/${receipt.id}`} className={buttonClass('accent')}>View submission</Link>
            <Link href="/student/assignments" className={buttonClass('outline')}>Back to assignments</Link>
          </div>
        </div>
      </Card>
    );
  }

  return (
    <>
      <Link href={back} className="inline-flex min-h-11 items-center text-sm font-semibold text-(--accent)">← Assignment details</Link>
      <Card title={a.title}>
        <p className="mb-3 text-xs text-slate-500">
          Due {when(a.dueAt)} · {a.maximumMarks} marks{state.allowed && ` · Attempt ${state.attempt} of ${a.maximumAttempts}`}
        </p>
        {revision && <p className="mb-3 rounded-lg bg-amber-50 p-3 text-sm break-words whitespace-pre-wrap text-amber-950"><strong>Your tutor asked for changes: </strong>{revision.revisionInstructions}</p>}
        {state.allowed ? (
          <>
            {state.late && <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">The deadline has passed. Late submissions are accepted and marked late.</p>}
            <SubmissionForm assignment={a} state={state}
              onSaved={() => void queryClient.invalidateQueries()}
              onSubmitted={(attempt) => { setReceipt(attempt); void queryClient.invalidateQueries(); }} />
          </>
        ) : (
          <div role="alert" className="space-y-3">
            <p className="text-sm font-semibold">{state.reason}</p>
            <div className="flex flex-wrap gap-2">
              <Link href={back} className={buttonClass('outline')}>View assignment</Link>
              <Link href="/student/submissions" className={buttonClass('outline')}>Submission history</Link>
            </div>
          </div>
        )}
      </Card>
    </>
  );
}

export default function SubmitPage() {
  const { assignmentId } = useParams<{ assignmentId: string }>();
  const detail = useAssignmentDetail(assignmentId);
  return <CourseGate query={detail} thing="assignment">{(a) => <Submit a={a} />}</CourseGate>;
}
