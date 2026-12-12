'use client';

import Link from 'next/link';
import { Suspense, useState, type ReactNode } from 'react';
import { useSearchParams } from 'next/navigation';
import { ErrorState, LoadingState, Button, cx } from '@/components/ui';
import { ApiError } from '@/lib/api';
import { isApiError, requestFile, useSubmission } from '@/hooks/evaluation';
import { useTutorSubmissions } from '@/hooks/tutor';
import { fileSize } from '@/lib/course-content';
import { FEEDBACK_MAX, NOTES_MAX, browserPreviewable, fileError, fileKind, kindMessage, stateLabel, percentageOf, validateMarks, parseMarks } from '@/lib/evaluation';
import type { SubmissionFile, TutorAssignment, TutorSubmission } from '@/lib/tutor';

export const input = 'min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm';
export const dateTime = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : 'Not recorded');
export const reviewHref = (s: { id: string; assignmentId: string }) => `/tutor/submissions/${s.id}?assignmentId=${s.assignmentId}`;
export const evaluateHref = (s: { id: string; assignmentId: string }, tab?: 'revision') => `/tutor/submissions/${s.id}/evaluate?assignmentId=${s.assignmentId}${tab ? `&tab=${tab}` : ''}`;

const TONE: Record<string, string> = {
  SUBMITTED: 'bg-amber-100 text-amber-900', LATE_SUBMITTED: 'bg-amber-100 text-amber-900', RESUBMITTED: 'bg-amber-100 text-amber-900', UNDER_REVIEW: 'bg-amber-100 text-amber-900',
  EVALUATED: 'bg-emerald-100 text-emerald-900', RETURNED_FOR_REVISION: 'bg-violet-100 text-violet-900', IN_PROGRESS: 'bg-slate-100 text-slate-700',
};
export function StatePill({ status }: { status: string }) {
  return <span className={cx('inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold', TONE[status] ?? 'bg-slate-100 text-slate-700')}>{stateLabel(status)}</span>;
}

export function Facts({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
      {items.map(([k, v]) => (
        <div key={k} className="min-w-0">
          <dt className="text-xs font-semibold uppercase text-slate-500">{k}</dt>
          <dd className="break-words font-medium">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

/** What the API's refusal means for the person reading it. */
export function Problem({ error, what, onRetry }: { error: Error | null; what: string; onRetry?: () => void }) {
  const status = isApiError(error) ? error.status : 0;
  if (status === 403) {
    return (
      <div role="alert" className="rounded-2xl border border-slate-200 bg-white p-6 text-center">
        <h2 className="text-lg font-bold">You are not authorised to open this {what}</h2>
        <p className="mt-1 text-sm text-slate-600">Only the tutor who manages the assignment can review and evaluate its submissions.</p>
        <Link href="/tutor/assignments" className="mt-3 inline-block font-semibold text-(--accent) underline">Back to assignments</Link>
      </div>
    );
  }
  if (status === 404 || status === 400) {
    return (
      <div role="alert" className="rounded-2xl border border-slate-200 bg-white p-6 text-center">
        <h2 className="text-lg font-bold">This {what} is unavailable</h2>
        <p className="mt-1 text-sm text-slate-600">It does not exist, or it is not one of your assignments.</p>
        <Link href="/tutor/assignments" className="mt-3 inline-block font-semibold text-(--accent) underline">Back to assignments</Link>
      </div>
    );
  }
  return <ErrorState message={error?.message ?? `The ${what} could not be loaded.`} onRetry={onRetry} />;
}

export interface SubmissionContext {
  assignment: TutorAssignment; submission: TutorSubmission; attempts: TutorSubmission[]; courseName: string | null;
}

function Loaded({ assignmentId, submissionId, children }: { assignmentId: string; submissionId: string; children: (ctx: SubmissionContext) => ReactNode }) {
  const s = useSubmission(assignmentId, submissionId);
  if (s.error) return <Problem error={s.error} what="submission" onRetry={s.retry} />;
  if (s.loading || !s.assignment || !s.submission) return <LoadingState label="Loading submission" />;
  return <>{children({ assignment: s.assignment, submission: s.submission, attempts: s.attempts, courseName: s.courseName })}</>;
}

/** Without an assignment id in the address, the submission is found among the tutor's own assignments. */
function Locate({ submissionId, children }: { submissionId: string; children: (ctx: SubmissionContext) => ReactNode }) {
  const s = useTutorSubmissions();
  if (s.loading) return <LoadingState label="Looking for the submission" />;
  const row = s.rows.find((r) => r.submission.id === submissionId);
  if (!row) {
    if (s.failed && !s.rows.length) return <ErrorState message={s.failed} onRetry={s.retry} />;
    return <Problem error={new ApiError('Not found', 404, 'NOT_FOUND')} what="submission" />;
  }
  return <Loaded assignmentId={row.assignment.id} submissionId={submissionId}>{children}</Loaded>;
}

function Resolve({ submissionId, children }: { submissionId: string; children: (ctx: SubmissionContext) => ReactNode }) {
  const hint = useSearchParams().get('assignmentId');
  return hint && /^[0-9a-f-]{36}$/i.test(hint)
    ? <Loaded assignmentId={hint} submissionId={submissionId}>{children}</Loaded>
    : <Locate submissionId={submissionId}>{children}</Locate>;
}

/** Loads one submission for a review page and handles loading, unauthorised, missing and failed states. */
export function SubmissionLoader({ submissionId, children }: { submissionId: string; children: (ctx: SubmissionContext) => ReactNode }) {
  return <Suspense fallback={<LoadingState />}><Resolve submissionId={submissionId}>{children}</Resolve></Suspense>;
}

// ------------------------------------------------------------------ documents

type FileState = { phase: 'idle' } | { phase: 'loading'; action: 'open' | 'download' } | { phase: 'done'; note: string } | { phase: 'error'; message: string };

/**
 * One submitted file. The link to the stored file is requested from the API only when the tutor presses a
 * button, is short-lived, and is handed straight to the browser: it is never rendered, stored or logged.
 */
export function DocumentPreview({ file }: { file: SubmissionFile }) {
  const kind = fileKind(file.displayName);
  const [state, setState] = useState<FileState>({ phase: 'idle' });
  const note = kindMessage(kind);

  async function run(action: 'open' | 'download') {
    setState({ phase: 'loading', action });
    // A blank tab is opened inside the click so pop-up blockers allow it; it is pointed at the file afterwards.
    const tab = action === 'open' ? window.open('about:blank', '_blank') : null;
    try {
      const resource = await requestFile(file.resourceId);
      const url = resource.signedDownload?.downloadUrl;
      if (!url) throw new Error('This file has no stored copy that can be opened.'); // status 0: the message is already for the reader
      const meta = [resource.mimeType, resource.fileSizeBytes ? fileSize(resource.fileSizeBytes) : null].filter(Boolean).join(' · ');
      if (action === 'open' && tab) { tab.opener = null; tab.location.href = url; }
      else {
        const a = document.createElement('a');
        a.href = url; a.download = file.displayName; a.rel = 'noopener noreferrer'; a.target = '_blank';
        document.body.append(a); a.click(); a.remove();
      }
      setState({ phase: 'done', note: `${action === 'open' ? 'Opened in a new tab' : 'Download started'}${meta ? ` (${meta})` : ''}. The link expires in a few minutes.` });
    } catch (e) {
      tab?.close();
      const err = e as Error & { status?: number };
      setState({ phase: 'error', message: fileError(err.status ?? 0, err.message) });
    }
  }

  const busy = state.phase === 'loading';
  return (
    <li className="rounded-xl border border-slate-200 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="break-all text-sm font-semibold">{file.displayName}</p>
          <p className="text-xs text-slate-500">{file.fileCategory.replace(/_/g, ' ').toLowerCase()}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {browserPreviewable(kind) && <Button type="button" variant="outline" busy={state.phase === 'loading' && state.action === 'open'} disabled={busy} onClick={() => void run('open')} aria-label={`Open ${file.displayName}`}>Open</Button>}
          <Button type="button" variant="outline" busy={state.phase === 'loading' && state.action === 'download'} disabled={busy} onClick={() => void run('download')} aria-label={`Download ${file.displayName}`}>Download</Button>
        </div>
      </div>
      {note && <p className="mt-2 text-xs text-slate-600">{note}</p>}
      {state.phase === 'loading' && <p role="status" className="mt-2 text-xs text-slate-600">Getting a secure link…</p>}
      {state.phase === 'done' && <p role="status" className="mt-2 text-xs text-emerald-800">{state.note}</p>}
      {state.phase === 'error' && <p role="alert" className="mt-2 text-xs font-semibold text-red-700">{state.message}</p>}
    </li>
  );
}

// ------------------------------------------------------------------ marks and feedback inputs

export function MarksInput({ value, onChange, max, error, disabled }: { value: string; onChange: (v: string) => void; max: number; error?: string; disabled?: boolean }) {
  const n = parseMarks(value);
  const live = n !== null && !validateMarks(value, max) ? `${percentageOf(n, max)}%` : null;
  return (
    <div className="flex flex-col gap-1 text-sm font-semibold">
      <label htmlFor="marks">Marks awarded (out of {max})</label>
      <div className="flex items-center gap-3">
        <input id="marks" inputMode="decimal" autoComplete="off" value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}
          aria-invalid={!!error} aria-describedby={error ? 'marks-error' : 'marks-hint'} className={cx(input, 'max-w-40', error && 'border-red-500')} />
        <span className="text-sm text-slate-600" aria-live="polite">{live ? `${live} of the total` : ''}</span>
      </div>
      {error ? <span id="marks-error" role="alert" className="text-xs font-semibold text-red-700">{error}</span> : <span id="marks-hint" className="text-xs font-normal text-slate-500">A number from 0 to {max}, with up to two decimal places.</span>}
    </div>
  );
}

const HEADINGS = 'Strengths:\n\nAreas to improve:\n\nSuggested next steps:\n';
export function TutorFeedbackEditor({ feedback, onFeedback, notes, onNotes, feedbackError, notesError, disabled }: {
  feedback: string; onFeedback: (v: string) => void; notes: string; onNotes: (v: string) => void; feedbackError?: string; notesError?: string; disabled?: boolean;
}) {
  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-1 text-sm font-semibold">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label htmlFor="feedback">Feedback for the student</label>
          <button type="button" disabled={disabled || !!feedback.trim()} onClick={() => onFeedback(HEADINGS)} className="min-h-11 text-xs font-semibold text-(--accent) underline disabled:text-slate-400 disabled:no-underline">Add headings: strengths, improvements, next steps</button>
        </div>
        <textarea id="feedback" rows={9} value={feedback} disabled={disabled} onChange={(e) => onFeedback(e.target.value)} aria-invalid={!!feedbackError} aria-describedby="feedback-hint"
          placeholder="Say what worked, what to improve and what to learn next. Keep it clear and kind." className={cx(input, 'py-2 font-normal', feedbackError && 'border-red-500')} />
        <span id="feedback-hint" className={cx('text-xs font-normal', feedbackError ? 'font-semibold text-red-700' : 'text-slate-500')} role={feedbackError ? 'alert' : undefined}>
          {feedbackError || `The student sees this once you publish. ${feedback.trim().length} / ${FEEDBACK_MAX} characters.`}
        </span>
      </div>
      <div className="flex flex-col gap-1 text-sm font-semibold">
        <label htmlFor="notes">Private notes (only you)</label>
        <textarea id="notes" rows={3} value={notes} disabled={disabled} onChange={(e) => onNotes(e.target.value)} aria-invalid={!!notesError} className={cx(input, 'py-2 font-normal', notesError && 'border-red-500')} />
        <span className={cx('text-xs font-normal', notesError ? 'font-semibold text-red-700' : 'text-slate-500')} role={notesError ? 'alert' : undefined}>
          {notesError || `Never shown to the student or parents. ${notes.trim().length} / ${NOTES_MAX} characters.`}
        </span>
      </div>
    </div>
  );
}
