'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { FileRow } from '@/components/assignment/FileRow';
import { TutorFeedback } from '@/components/assignment/TutorFeedback';
import { CourseGate } from '@/components/course/CourseGate';
import { Badge } from '@/components/student/badge';
import { buttonClass, Card, EmptyState } from '@/components/ui';
import { useAssignmentDetail, useDeadline } from '@/hooks/assignment';
import { useCourseSubjects } from '@/hooks/student';
import { eligibility, FORMATS_TEXT, latestOf, submittedAttempts, type AssignmentDetail } from '@/lib/assignment';
import { assignmentStatus, submissionLabel } from '@/lib/student';

function Details({ a }: { a: AssignmentDetail }) {
  const when = useDeadline();
  const meta = useCourseSubjects([a.courseId]).metaOf(a.courseId);
  const state = eligibility(a);
  const history = submittedAttempts(a.attempts);
  const facts: [string, string][] = [
    ['Course', meta?.courseName ?? '…'],
    ['Subject', meta?.subjectName ?? 'Not specified'],
    ['Tutor', 'Not available'],
    ['Assigned', when(a.startAt)],
    ['Due', when(a.dueAt)],
    ['Maximum marks', String(a.maximumMarks)],
    ['Late submissions', a.allowLateSubmission ? 'Accepted, marked late' : 'Not accepted'],
    ['Attempts left', `${state.remaining} of ${a.maximumAttempts}`],
  ];
  return (
    <>
      <Link href="/student/assignments" className="inline-flex min-h-11 items-center text-sm font-semibold text-(--accent)">← Assignments</Link>
      <Card>
        <div className="flex items-start justify-between gap-2">
          <h2 className="min-w-0 text-lg font-bold break-words">{a.title}</h2>
          <Badge {...assignmentStatus({ ...a, latestSubmission: latestOf(a) })} />
        </div>
        <dl className="my-4 grid grid-cols-2 gap-3 text-sm lg:grid-cols-4">
          {facts.map(([term, value]) => <div key={term}><dt className="text-xs text-slate-500">{term}</dt><dd className="font-semibold">{value}</dd></div>)}
        </dl>
        {state.allowed ? (
          <Link href={`/student/assignments/${a.id}/submit`} className={buttonClass('accent')}>
            {state.draft ? 'Continue draft' : state.resubmitting ? 'Submit again' : 'Submit Assignment'}
          </Link>
        ) : <p className="rounded-lg bg-slate-100 px-3 py-2 text-sm font-semibold">{state.reason}</p>}
      </Card>
      <Card title="Instructions">
        {a.description && <p className="mb-3 text-sm break-words whitespace-pre-wrap text-slate-600">{a.description}</p>}
        <p className="text-sm break-words whitespace-pre-wrap">{a.instructions ?? 'No instructions were provided.'}</p>
        <p className="mt-3 text-xs text-slate-500">Accepted files: {FORMATS_TEXT}. A written answer is also accepted.</p>
      </Card>
      <Card title="Reference materials">
        {a.resources.length
          ? <ul className="divide-y divide-slate-100">{a.resources.map((r, i) => <FileRow key={r.id} resourceId={r.resourceId} name={r.displayTitle ?? `Attachment ${i + 1}`} />)}</ul>
          : <EmptyState title="No attachments" />}
      </Card>
      <Card title="Your submissions">
        {history.length ? (
          <ul className="divide-y divide-slate-100">
            {history.map((s) => (
              <li key={s.id} className="flex items-center gap-3 py-2 text-sm">
                <p className="min-w-0 flex-1">Attempt {s.attemptNumber}{s.submittedAt && ` · ${when(s.submittedAt)}`}{s.isLate && ' · Late'}</p>
                <Badge {...submissionLabel(s.submissionStatus)} />
                <Link href={`/student/submissions/${s.id}`} className="flex min-h-11 items-center font-semibold text-(--accent)" aria-label={`View attempt ${s.attemptNumber}`}>View</Link>
              </li>
            ))}
          </ul>
        ) : <EmptyState title="Nothing submitted yet" />}
      </Card>
      {history[0] && <TutorFeedback attempt={history[0]} />}
    </>
  );
}

export default function AssignmentPage() {
  const { assignmentId } = useParams<{ assignmentId: string }>();
  // The API refuses this for an assignment that was not given to this student.
  const detail = useAssignmentDetail(assignmentId);
  return <CourseGate query={detail} thing="assignment">{(a) => <Details a={a} />}</CourseGate>;
}
