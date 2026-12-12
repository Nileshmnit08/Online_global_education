'use client';

import { useQueries } from '@tanstack/react-query';
import Link from 'next/link';
import { Query } from '@/components/query';
import { Badge } from '@/components/student/badge';
import { Card, EmptyState, ErrorState, LoadingState } from '@/components/ui';
import { useDeadline } from '@/hooks/assignment';
import { useAssignments } from '@/hooks/student';
import { api } from '@/lib/api';
import { releasedEvaluation, submittedAttempts, type AssignmentDetail } from '@/lib/assignment';
import { useSession } from '@/lib/session';
import { submissionLabel, type Assignment } from '@/lib/student';

// There is no "my submissions" endpoint, so attempts come from each assignment's details.
function History({ assignments }: { assignments: Assignment[] }) {
  const { user } = useSession();
  const when = useDeadline();
  const details = useQueries({
    queries: assignments.filter((a) => a.latestSubmission).map((a) => ({
      queryKey: [user?.id, `/students/me/assignments/${a.id}`],
      queryFn: () => api<AssignmentDetail>(`/students/me/assignments/${a.id}`),
      refetchOnMount: 'always' as const,
    })),
  });
  const failed = details.filter((d) => d.isError);
  if (details.some((d) => d.isPending)) return <LoadingState />;
  const rows = details
    .flatMap((d) => (d.data ? submittedAttempts(d.data.attempts).map((attempt) => ({ attempt, title: d.data!.title })) : []))
    .sort((a, b) => (b.attempt.submittedAt ?? '').localeCompare(a.attempt.submittedAt ?? ''));
  return (
    <>
      {failed.length > 0 && <ErrorState message="Some submissions could not be loaded, so this list is incomplete." onRetry={() => failed.forEach((q) => void q.refetch())} />}
      {rows.length ? (
        <ul className="divide-y divide-slate-100">
          {rows.map(({ attempt, title }) => {
            const evaluation = releasedEvaluation(attempt);
            return (
              <li key={attempt.id} className="flex flex-wrap items-center gap-3 py-3 text-sm">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold break-words">{title}</p>
                  <p className="text-xs text-slate-500">
                    Attempt {attempt.attemptNumber}{attempt.submittedAt && ` · ${when(attempt.submittedAt)}`}{attempt.isLate && ' · Late'}
                    {' · '}{evaluation ? `Marks ${evaluation.marksObtained} / ${evaluation.maximumMarks}` : 'Marks not released'}
                  </p>
                </div>
                <Badge {...submissionLabel(attempt.submissionStatus)} />
                <Link href={`/student/submissions/${attempt.id}`} className="flex min-h-11 items-center font-semibold text-(--accent)" aria-label={`View submission for ${title}, attempt ${attempt.attemptNumber}`}>View</Link>
              </li>
            );
          })}
        </ul>
      ) : !failed.length && <EmptyState title="You have not submitted anything yet" />}
    </>
  );
}

export default function SubmissionsPage() {
  const assignments = useAssignments();
  return (
    <>
      <Link href="/student/assignments" className="inline-flex min-h-11 items-center text-sm font-semibold text-(--accent)">← Assignments</Link>
      <Card title="Submission History">
        <Query query={assignments}>{(list) => <History assignments={list} />}</Query>
      </Card>
    </>
  );
}
