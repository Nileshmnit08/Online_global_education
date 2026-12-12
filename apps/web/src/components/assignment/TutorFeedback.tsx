'use client';

import { useDeadline } from '@/hooks/assignment';
import { releasedEvaluation, type Attempt } from '@/lib/assignment';
import { Card, EmptyState } from '../ui';

/** Marks, comments and revision requests for one attempt. Nothing unreleased is shown. */
export function TutorFeedback({ attempt }: { attempt: Attempt }) {
  const when = useDeadline();
  const evaluation = releasedEvaluation(attempt);
  const revisions = attempt.revisionRequests ?? [];
  return (
    <Card title="Tutor Feedback">
      {revisions.map((r) => (
        <div key={r.id} className="mb-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-950">
          <p className="font-bold">Revision requested {when(r.requestedAt)}</p>
          <p className="break-words whitespace-pre-wrap">{r.revisionInstructions}</p>
        </div>
      ))}
      {evaluation ? (
        <>
          <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
            <div><dt className="text-xs text-slate-500">Marks</dt><dd className="text-xl font-bold">{evaluation.marksObtained} / {evaluation.maximumMarks}</dd></div>
            <div><dt className="text-xs text-slate-500">Percentage</dt><dd className="text-xl font-bold">{evaluation.percentage}%</dd></div>
            <div><dt className="text-xs text-slate-500">Evaluated</dt><dd className="font-semibold">{when(evaluation.publishedAt!)}</dd></div>
          </dl>
          <p className="mt-3 text-sm break-words whitespace-pre-wrap">{evaluation.feedback ?? 'No written comments.'}</p>
        </>
      ) : !revisions.length && (
        <EmptyState title="Awaiting evaluation">Marks and comments appear here once your tutor releases them.</EmptyState>
      )}
    </Card>
  );
}
