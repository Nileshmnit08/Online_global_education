'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { FileRow } from '@/components/assignment/FileRow';
import { TutorFeedback } from '@/components/assignment/TutorFeedback';
import { CourseGate } from '@/components/course/CourseGate';
import { useApi } from '@/components/query';
import { Badge } from '@/components/student/badge';
import { buttonClass, Card } from '@/components/ui';
import { useAssignmentDetail, useDeadline } from '@/hooks/assignment';
import { eligibility, type Attempt } from '@/lib/assignment';
import { submissionLabel } from '@/lib/student';

function Submission({ attempt }: { attempt: Attempt }) {
  const when = useDeadline();
  const assignment = useAssignmentDetail(attempt.assignmentId).data;
  const again = assignment && eligibility(assignment).allowed;
  return (
    <>
      <Link href="/student/submissions" className="inline-flex min-h-11 items-center text-sm font-semibold text-(--accent)">← Submission history</Link>
      <Card>
        <div className="flex items-start justify-between gap-2">
          <h2 className="min-w-0 text-lg font-bold break-words">{assignment?.title ?? 'Submission'}</h2>
          <Badge {...submissionLabel(attempt.submissionStatus)} />
        </div>
        <p className="text-xs text-slate-500">
          Attempt {attempt.attemptNumber}{attempt.submittedAt ? ` · Submitted ${when(attempt.submittedAt)}` : ' · Not submitted'}{attempt.isLate && ' · Late'}
        </p>
        <p className="mt-1 text-xs text-slate-500">Reference <span className="font-mono break-all">{attempt.id}</span></p>
        <h3 className="mt-4 text-sm font-bold">Written answer</h3>
        <p className="text-sm break-words whitespace-pre-wrap">{attempt.writtenAnswer || 'None'}</p>
        {attempt.submissionComments && (
          <>
            <h3 className="mt-3 text-sm font-bold">Your comment</h3>
            <p className="text-sm break-words whitespace-pre-wrap">{attempt.submissionComments}</p>
          </>
        )}
        <h3 className="mt-3 text-sm font-bold">Files</h3>
        {attempt.files?.length
          ? <ul className="divide-y divide-slate-100">{attempt.files.map((f) => <FileRow key={f.resourceId} resourceId={f.resourceId} name={f.displayName} />)}</ul>
          : <p className="text-sm">None</p>}
        <div className="mt-4 flex flex-wrap gap-2">
          <Link href={`/student/assignments/${attempt.assignmentId}`} className={buttonClass('outline')}>View assignment</Link>
          {again && <Link href={`/student/assignments/${attempt.assignmentId}/submit`} className={buttonClass('accent')}>Submit again</Link>}
        </div>
      </Card>
      <TutorFeedback attempt={attempt} />
    </>
  );
}

export default function SubmissionPage() {
  const { submissionId } = useParams<{ submissionId: string }>();
  // The API returns this to the student who owns it, and refuses everyone else.
  const submission = useApi<Attempt>(`/assignments/submissions/${encodeURIComponent(submissionId)}/status`, { refetchOnMount: 'always' });
  return <CourseGate query={submission} thing="submission">{(attempt) => <Submission attempt={attempt} />}</CourseGate>;
}
