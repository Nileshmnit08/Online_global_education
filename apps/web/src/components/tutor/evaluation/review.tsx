'use client';

import Link from 'next/link';
import { Card, EmptyState, Table, buttonClass } from '@/components/ui';
import { attemptsOf, evaluability, evaluationState, isDraft, revisionEligibility } from '@/lib/evaluation';
import { studentLabel, type SubmissionEvaluation, type TutorSubmission } from '@/lib/tutor';
import { DocumentPreview, Facts, SubmissionLoader, StatePill, dateTime, evaluateHref, reviewHref, type SubmissionContext } from './shared';

/** Who, what and when for one submission. The API names no student to a tutor, so a short identifier is shown. */
export function StudentSubmissionDetails({ ctx }: { ctx: SubmissionContext }) {
  const { assignment: a, submission: s, courseName } = ctx;
  return (
    <Card title="Student and assignment">
      <Facts items={[
        ['Student', studentLabel(s.studentId)], ['Student identifier', <span key="i" className="break-all font-mono text-xs">{s.studentId}</span>],
        ['Course', courseName ?? 'Course not named'], ['Assignment', a.title],
        ['Submitted', s.submittedAt ? dateTime(s.submittedAt) + (s.isLate ? ' (late)' : '') : 'Not submitted yet'],
        ['Attempt', a.maximumAttempts ? `${s.attemptNumber} of ${a.maximumAttempts}` : s.attemptNumber],
        ['Maximum marks', a.maximumMarks ?? 'Not recorded'], ['Due', dateTime(a.dueAt)], ['Status', <StatePill key="p" status={s.submissionStatus} />],
      ]} />
    </Card>
  );
}

function EvaluationRecord({ e }: { e: SubmissionEvaluation }) {
  return (
    <li className="rounded-xl border border-slate-200 p-3 text-sm">
      <p className="font-semibold">{evaluationState(e)}: {e.marksObtained} / {e.maximumMarks}{typeof e.percentage === 'number' ? ` (${e.percentage}%)` : ''}</p>
      <p className="text-xs text-slate-500">{dateTime(e.evaluatedAt ?? e.createdAt)}{e.publishedAt ? `, published ${dateTime(e.publishedAt)}` : ''}</p>
      {e.feedback && <p className="mt-2 whitespace-pre-wrap break-words">{e.feedback}</p>}
      {e.privateNotes && <p className="mt-2 whitespace-pre-wrap break-words rounded bg-slate-50 p-2 text-xs"><span className="font-semibold">Private notes (only you): </span>{e.privateNotes}</p>}
      {isDraft(e) && <p className="mt-2 text-xs font-semibold text-amber-800">Saved as a draft. Students cannot see it.</p>}
    </li>
  );
}

function History({ s }: { s: TutorSubmission }) {
  const revisions = s.revisionRequests ?? [];
  if (!s.evaluations.length && !revisions.length) return <p className="text-sm text-slate-600">Nothing has been recorded for this attempt yet.</p>;
  return (
    <div className="space-y-3">
      {s.evaluations.length > 0 && <ul className="space-y-2">{s.evaluations.map((e, i) => <EvaluationRecord key={e.id ?? i} e={e} />)}</ul>}
      {revisions.length > 0 && (
        <ul className="space-y-2">
          {revisions.map((r) => (
            <li key={r.id} className="rounded-xl border border-violet-200 bg-violet-50 p-3 text-sm">
              <p className="font-semibold">Revision requested ({r.status === 'OPEN' ? 'open' : 'resolved'}) · {dateTime(r.requestedAt)}</p>
              <p className="mt-1 whitespace-pre-wrap break-words">{r.revisionInstructions}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** The read-only review page. Nothing here changes the student's submission. */
export function SubmissionReview({ submissionId }: { submissionId: string }) {
  return <SubmissionLoader submissionId={submissionId}>{(ctx) => <Review ctx={ctx} />}</SubmissionLoader>;
}

function Review({ ctx }: { ctx: SubmissionContext }) {
  const { assignment: a, submission: s, attempts } = ctx;
  const can = evaluability(s);
  const mine = attemptsOf(attempts, s.studentId);
  const revision = revisionEligibility(a, s, mine);
  const files = [...(s.files ?? [])].sort((x, y) => x.sequenceNumber - y.sequenceNumber);
  return (
    <div className="space-y-4">
      <nav aria-label="Breadcrumb" className="flex flex-wrap gap-2 text-sm font-semibold">
        <Link href="/tutor/assignments" className="text-(--accent) underline">Assignments</Link><span aria-hidden>›</span>
        <Link href={`/tutor/assignments/${a.id}`} className="text-(--accent) underline">{a.title}</Link>
      </nav>
      <h2 className="text-xl font-bold">Review submission</h2>
      <StudentSubmissionDetails ctx={ctx} />

      <Card title="Submitted work">
        <h3 className="text-sm font-semibold">Written answer</h3>
        {s.writtenAnswer?.trim()
          ? <p data-testid="written-answer" className="mt-1 whitespace-pre-wrap break-words rounded-lg bg-slate-50 p-3 text-sm">{s.writtenAnswer}</p>
          : <p className="mt-1 text-sm text-slate-600">The student did not write an answer.</p>}
        {s.submissionComments?.trim() && (
          <>
            <h3 className="mt-4 text-sm font-semibold">Comment from the student</h3>
            <p className="mt-1 whitespace-pre-wrap break-words text-sm">{s.submissionComments}</p>
          </>
        )}
        <h3 className="mt-4 text-sm font-semibold">Attached files</h3>
        {files.length
          ? <ul className="mt-2 space-y-2">{files.map((f) => <DocumentPreview key={f.id} file={f} />)}</ul>
          : <p className="mt-1 text-sm text-slate-600">No files were attached.</p>}
      </Card>

      <Card title="Evaluation">
        {can.ok ? (
          <div className="flex flex-wrap gap-2">
            <Link href={evaluateHref(s)} className={buttonClass('accent')}>Start evaluation</Link>
            {revision.ok && <Link href={evaluateHref(s, 'revision')} className={buttonClass('outline')}>Request revision</Link>}
          </div>
        ) : <p role="status" className="text-sm font-semibold text-slate-700">{can.reason}</p>}
        <h3 className="mb-2 mt-4 text-sm font-semibold">History for this attempt</h3>
        <History s={s} />
      </Card>

      <Card title="All attempts by this student">
        {mine.length ? (
          <Table
            head={['Attempt', 'Submitted', 'Status', 'Marks', '']}
            rows={mine.map((x) => {
              const e = x.evaluations.find((v) => v.evaluationStatus === 'PUBLISHED');
              return [
                x.attemptNumber, x.submittedAt ? dateTime(x.submittedAt) + (x.isLate ? ' (late)' : '') : 'Not submitted', <StatePill key="p" status={x.submissionStatus} />,
                e ? `${e.marksObtained} / ${e.maximumMarks}` : '—',
                x.id === s.id ? <span key="c" className="text-xs text-slate-500">This attempt</span> : <Link key="o" href={reviewHref(x)} className="font-semibold text-(--accent) underline" aria-label={`Open attempt ${x.attemptNumber}`}>Open</Link>,
              ];
            })}
          />
        ) : <EmptyState title="No other attempts" />}
      </Card>
    </div>
  );
}
