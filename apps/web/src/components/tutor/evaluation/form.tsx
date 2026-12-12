'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button, Card, buttonClass, cx } from '@/components/ui';
import { useEvaluate, useRequestRevision } from '@/hooks/evaluation';
import {
  FEEDBACK_MAX, NOTES_MAX, attemptsOf, evaluability, evaluationBody, parseMarks, percentageOf, revisionEligibility, validateMarks, validateRevision, validateText,
} from '@/lib/evaluation';
import { studentLabel } from '@/lib/tutor';
import {
  DocumentPreview, Facts, MarksInput, SubmissionLoader, StatePill, TutorFeedbackEditor, dateTime, input, reviewHref, type SubmissionContext,
} from './shared';

/** A confirmation step before anything is sent that a student will see. */
export function EvaluationConfirmation({ title, children, confirm, busy, error, onConfirm, onCancel }: {
  title: string; children: ReactNode; confirm: string; busy: boolean; error?: string; onConfirm: () => void; onCancel: () => void;
}) {
  const cancel = useRef<HTMLButtonElement>(null);
  useEffect(() => { cancel.current?.focus(); }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !busy) onCancel(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onCancel]);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/50 p-4">
      <div role="alertdialog" aria-modal="true" aria-labelledby="eval-confirm-title" className="max-h-full w-full max-w-lg space-y-3 overflow-y-auto rounded-2xl bg-white p-5 shadow-xl">
        <h2 id="eval-confirm-title" className="text-lg font-bold">{title}</h2>
        <div className="space-y-2 text-sm text-slate-700">{children}</div>
        {error && <p role="alert" className="text-sm font-semibold text-red-700">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <button ref={cancel} type="button" disabled={busy} onClick={onCancel} className="min-h-11 rounded-lg border border-slate-300 px-4 text-sm font-semibold">Go back</button>
          <Button type="button" variant="accent" busy={busy} onClick={onConfirm}>{busy ? 'Sending…' : confirm}</Button>
        </div>
      </div>
    </div>
  );
}

function Done({ title, children, links }: { title: string; children: ReactNode; links: [string, string][] }) {
  return (
    <div role="status" className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5">
      <h2 className="text-lg font-bold text-emerald-900">{title}</h2>
      <div className="mt-1 text-sm text-emerald-950">{children}</div>
      <div className="mt-3 flex flex-wrap gap-2">
        {links.map(([href, label], i) => <Link key={href} href={href} className={buttonClass(i === 0 ? 'accent' : 'outline')}>{label}</Link>)}
      </div>
    </div>
  );
}

type Tab = 'evaluate' | 'revision';

export function EvaluationForm({ submissionId }: { submissionId: string }) {
  return <SubmissionLoader submissionId={submissionId}>{(ctx) => <Screen ctx={ctx} />}</SubmissionLoader>;
}

function Screen({ ctx }: { ctx: SubmissionContext }) {
  const { assignment: a, submission: s, attempts, courseName } = ctx;
  const [tab, setTab] = useState<Tab>(useSearchParams().get('tab') === 'revision' ? 'revision' : 'evaluate');
  const [done, setDone] = useState<ReactNode>(null);
  const can = evaluability(s);
  const files = [...(s.files ?? [])].sort((x, y) => x.sequenceNumber - y.sequenceNumber);

  const header = (
    <>
      <nav aria-label="Breadcrumb" className="flex flex-wrap gap-2 text-sm font-semibold">
        <Link href="/tutor/assignments" className="text-(--accent) underline">Assignments</Link><span aria-hidden>›</span>
        <Link href={reviewHref(s)} className="text-(--accent) underline">Review submission</Link>
      </nav>
      <h2 className="text-xl font-bold">Evaluate submission</h2>
      <Card>
        <Facts items={[
          ['Assignment', a.title], ['Student', studentLabel(s.studentId)], ['Course', courseName ?? 'Course not named'],
          ['Maximum marks', a.maximumMarks ?? 'Not recorded'], ['Submitted', s.submittedAt ? dateTime(s.submittedAt) + (s.isLate ? ' (late)' : '') : 'Not submitted yet'],
          ['Status', <StatePill key="p" status={s.submissionStatus} />],
        ]} />
      </Card>
    </>
  );
  if (done) return <div className="space-y-4">{header}{done}</div>;

  const work = (
    <Card title="The student’s work">
      {s.writtenAnswer?.trim() ? <p className="whitespace-pre-wrap break-words rounded-lg bg-slate-50 p-3 text-sm">{s.writtenAnswer}</p> : <p className="text-sm text-slate-600">The student did not write an answer.</p>}
      {files.length > 0 && <ul className="mt-3 space-y-2">{files.map((f) => <DocumentPreview key={f.id} file={f} />)}</ul>}
    </Card>
  );

  const revisionOk = revisionEligibility(a, s, attemptsOf(attempts, s.studentId));
  return (
    <div className="space-y-4">
      {header}
      {!can.ok && tab === 'evaluate' ? (
        <div role="status" className="rounded-2xl border border-slate-200 bg-white p-5">
          <h3 className="text-base font-bold">{s.submissionStatus === 'EVALUATED' ? 'This submission is already evaluated' : 'This submission cannot be evaluated'}</h3>
          <p className="mt-1 text-sm text-slate-700">{can.reason}</p>
          <Link href={reviewHref(s)} className="mt-3 inline-block font-semibold text-(--accent) underline">Back to the submission</Link>
        </div>
      ) : (
        <>
          <div role="tablist" aria-label="Evaluation action" className="flex gap-2">
            {([['evaluate', 'Evaluate and publish'], ['revision', 'Request revision']] as [Tab, string][]).map(([key, label]) => (
              <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)}
                className={cx('min-h-11 rounded-lg border px-4 text-sm font-semibold', tab === key ? 'border-(--accent) bg-(--accent) text-white' : 'border-slate-300 bg-white')}>{label}</button>
            ))}
          </div>
          {work}
          {tab === 'evaluate'
            ? <MarksAndFeedback ctx={ctx} onDone={setDone} />
            : <RevisionRequestForm ctx={ctx} eligible={revisionOk} onDone={setDone} />}
        </>
      )}
    </div>
  );
}

function MarksAndFeedback({ ctx, onDone }: { ctx: SubmissionContext; onDone: (n: ReactNode) => void }) {
  const { assignment: a, submission: s } = ctx;
  const max = Number(a.maximumMarks ?? 0);
  const [marks, setMarks] = useState('');
  const [feedback, setFeedback] = useState('');
  const [notes, setNotes] = useState('');
  const [shown, setShown] = useState(false); // errors appear once the tutor has tried to continue or left the field
  const [confirming, setConfirming] = useState(false);
  const [serverError, setServerError] = useState('');
  const evaluate = useEvaluate(s.id);
  const sending = useRef(false);

  const errors = {
    marks: max > 0 ? validateMarks(marks, max) : 'The maximum marks for this assignment are not available, so marks cannot be checked.',
    feedback: validateText(feedback, FEEDBACK_MAX, 'Feedback'),
    notes: validateText(notes, NOTES_MAX, 'Private notes'),
  };
  const valid = !errors.marks && !errors.feedback && !errors.notes;

  async function submit() {
    if (sending.current) return;
    sending.current = true;
    setServerError('');
    const value = parseMarks(marks);
    if (value === null) { sending.current = false; return; }
    try {
      // Reported only after the API has answered. The parent's state holds the result, so it survives this form
      // being replaced once the refreshed submission shows as evaluated.
      const ev = await evaluate.mutateAsync(evaluationBody(value, feedback, notes));
      setConfirming(false);
      onDone(
        <Done title="Evaluation published" links={[[`/tutor/evaluations/${ev.id}`, 'View evaluation'], ['/tutor/assignments/pending', 'Next pending submission'], [reviewHref(s), 'Back to the submission']]}>
          <p>{value} / {max} ({percentageOf(value, max)}%) was recorded and is now visible to the student. It can no longer be edited.</p>
        </Done>,
      );
    } catch (e) {
      setServerError((e as Error).message);
    } finally {
      sending.current = false;
    }
  }

  const value = parseMarks(marks);
  return (
    <form noValidate onSubmit={(e) => { e.preventDefault(); setShown(true); if (valid) setConfirming(true); }} className="space-y-4" aria-label="Evaluation form">
      <Card title="Marks and feedback">
        <div className="space-y-5">
          <MarksInput value={marks} max={max} onChange={(v) => { setMarks(v); setServerError(''); }} error={shown || marks.trim() ? errors.marks : ''} />
          <TutorFeedbackEditor feedback={feedback} onFeedback={setFeedback} notes={notes} onNotes={setNotes} feedbackError={errors.feedback} notesError={errors.notes} />
        </div>
      </Card>
      <p className="text-xs text-slate-600">Saving a draft is not offered: the system cannot edit or publish a saved draft, so a draft would block the evaluation permanently. Publishing is final.</p>
      {serverError && !confirming && <p role="alert" className="text-sm font-semibold text-red-700">{serverError}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="accent">Review and publish</Button>
        <Link href={reviewHref(s)} className={buttonClass('outline')}>Cancel</Link>
      </div>
      {confirming && value !== null && (
        <EvaluationConfirmation title="Publish this evaluation?" confirm="Publish evaluation" busy={evaluate.isPending} error={serverError} onConfirm={submit} onCancel={() => { setConfirming(false); setServerError(''); }}>
          <p><strong>{value} / {max}</strong> ({percentageOf(value, max)}%) for {studentLabel(s.studentId)}.</p>
          {feedback.trim() ? <p className="max-h-40 overflow-y-auto whitespace-pre-wrap break-words rounded bg-slate-50 p-2">{feedback.trim()}</p> : <p className="font-semibold text-amber-800">No feedback has been written.</p>}
          <p>The student can see the marks and feedback straight away. Published evaluations cannot be changed.</p>
        </EvaluationConfirmation>
      )}
    </form>
  );
}

export function RevisionRequestForm({ ctx, eligible, onDone }: { ctx: SubmissionContext; eligible: ReturnType<typeof revisionEligibility>; onDone: (n: ReactNode) => void }) {
  const { submission: s } = ctx;
  const [text, setText] = useState('');
  const [shown, setShown] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [serverError, setServerError] = useState('');
  const revise = useRequestRevision(s.id);
  const sending = useRef(false);
  const error = validateRevision(text);

  if (!eligible.ok) {
    return <div role="status" className="rounded-2xl border border-slate-200 bg-white p-5 text-sm"><h3 className="font-bold">Revision cannot be requested</h3><p className="mt-1 text-slate-700">{eligible.reason}</p></div>;
  }
  async function submit() {
    if (sending.current) return;
    sending.current = true;
    setServerError('');
    try {
      await revise.mutateAsync(text.trim());
      setConfirming(false);
      onDone(<Done title="Revision requested" links={[['/tutor/assignments/pending', 'Next pending submission'], [reviewHref(s), 'Back to the submission']]}><p>The attempt was returned to {studentLabel(s.studentId)} with your instructions. Their earlier attempt stays on record.</p></Done>);
    } catch (e) {
      setServerError((e as Error).message);
    } finally {
      sending.current = false;
    }
  }
  return (
    <form noValidate onSubmit={(e) => { e.preventDefault(); setShown(true); if (!error) setConfirming(true); }} className="space-y-4" aria-label="Revision request">
      <Card title="Request a revision">
        <div className="flex flex-col gap-1 text-sm font-semibold">
          <label htmlFor="revision">Instructions for the student</label>
          <textarea id="revision" rows={6} value={text} onChange={(e) => setText(e.target.value)} aria-invalid={shown && !!error} aria-describedby="revision-hint"
            placeholder="Describe clearly what the student should change before they resubmit." className={cx(input, 'py-2 font-normal', shown && error && 'border-red-500')} />
          <span id="revision-hint" role={shown && error ? 'alert' : undefined} className={cx('text-xs font-normal', shown && error ? 'font-semibold text-red-700' : 'text-slate-500')}>{shown && error ? error : `${text.trim().length} / 4000 characters.`}</span>
        </div>
        <p className="mt-3 text-xs text-slate-600">The student keeps their earlier attempt and submits a new one. A revision deadline cannot be set: the system does not support one.</p>
      </Card>
      {serverError && !confirming && <p role="alert" className="text-sm font-semibold text-red-700">{serverError}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="accent">Review and send</Button>
        <Link href={reviewHref(s)} className={buttonClass('outline')}>Cancel</Link>
      </div>
      {confirming && (
        <EvaluationConfirmation title="Return this submission for revision?" confirm="Request revision" busy={revise.isPending} error={serverError} onConfirm={submit} onCancel={() => { setConfirming(false); setServerError(''); }}>
          <p className="max-h-40 overflow-y-auto whitespace-pre-wrap break-words rounded bg-slate-50 p-2">{text.trim()}</p>
          <p>The student is asked to resubmit. This attempt is no longer open for evaluation.</p>
        </EvaluationConfirmation>
      )}
    </form>
  );
}
