'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Button, Card, ErrorState, LoadingState, buttonClass, cx } from '@/components/ui';
import { message, when } from '@/components/tutor/account/shared';
import { useSubmitVerification, useTutorVerification } from '@/hooks/tutorAccount';
import { failed, waiting } from '@/hooks/tutor';
import {
  PHASE, REQUIREMENT_NOTE, phaseOf, requirementHref, requirementLabel, showSubmit, submitFailure, unmetMandatory,
  type Phase, type Requirement, type Tone, type VerificationStatus,
} from '@/lib/tutorVerification';

const TONE: Record<Tone, string> = {
  neutral: 'border-slate-300 bg-slate-50 text-slate-800',
  wait: 'border-amber-300 bg-amber-50 text-amber-900',
  good: 'border-emerald-300 bg-emerald-50 text-emerald-900',
  bad: 'border-rose-300 bg-rose-50 text-rose-900',
};

function Checklist({ title, items, highlight }: { title: string; items: Requirement[]; highlight: boolean }) {
  return (
    <div>
      <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</h3>
      <ul className="mt-1 space-y-1">
        {items.map((r) => {
          const href = requirementHref(r.code);
          const note = REQUIREMENT_NOTE[r.code];
          const flagged = highlight && !r.met;
          return (
            <li key={r.code} data-testid={`requirement-${r.code}`} data-met={r.met} className={cx('rounded-lg px-2 py-1 text-sm', flagged && 'border border-rose-300 bg-rose-50')}>
              <span className="flex flex-wrap items-center gap-2">
                <span aria-hidden className={r.met ? 'font-bold text-emerald-700' : 'font-bold text-slate-400'}>{r.met ? '✓' : '○'}</span>
                <span className={r.met ? 'text-slate-800' : 'font-semibold text-slate-900'}>{requirementLabel(r.code)}</span>
                <span className="text-xs text-slate-600">{r.met ? 'Done' : flagged ? 'Needs attention' : 'Missing'}</span>
                {!r.met && href && <Link href={href} className="text-xs font-semibold text-(--accent) underline">Add it</Link>}
              </span>
              {!r.met && note && <span className="mt-0.5 block pl-6 text-xs text-slate-600">{note}</span>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function SubmitBox({ status }: { status: VerificationStatus }) {
  const submit = useSubmitVerification();
  const [agree, setAgree] = useState(false);
  const [failure, setFailure] = useState('');
  const resubmitting = phaseOf(status.verificationStatus) !== 'NOT_SUBMITTED';
  // Success needs no message here: once the API has answered, the status is refetched and this box is replaced by the pending banner.
  const send = async () => {
    setFailure('');
    try { await submit.mutateAsync(); }
    catch (e) { setFailure(submitFailure(message(e, ''))); }
  };
  return (
    <div className="space-y-2 rounded-lg border border-slate-200 p-3">
      <label className="flex min-h-11 items-start gap-2 text-sm">
        <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-1 size-4" />
        <span>I confirm that the information and documents in my profile are accurate and belong to me.</span>
      </label>
      <Button type="button" disabled={!agree || submit.isPending} busy={submit.isPending} onClick={() => void send()}>
        {resubmitting ? 'Resubmit for Verification' : 'Submit for Verification'}
      </Button>
      <div aria-live="polite">
        {failure && <p role="alert" className="text-sm font-semibold text-red-700">{failure}</p>}
      </div>
    </div>
  );
}

function Body({ status }: { status: VerificationStatus }) {
  const phase: Phase = phaseOf(status.verificationStatus);
  const view = PHASE[phase];
  const missing = unmetMandatory(status);
  const correcting = phase === 'CHANGES_REQUIRED' || phase === 'REJECTED';
  const editable = phase === 'NOT_SUBMITTED' || correcting;
  return (
    <div className="space-y-3">
      <div role="status" data-testid="verification-phase" data-phase={phase} className={cx('rounded-lg border p-3', TONE[view.tone])}>
        <p className="text-base font-bold">{view.title}</p>
        <p className="mt-1 text-sm">{view.summary}</p>
        {status.submittedAt && phase !== 'NOT_SUBMITTED' && <p className="mt-1 text-sm">Submitted on <strong>{when(status.submittedAt)}</strong>.</p>}
        {phase === 'VERIFIED' && <p className="mt-1 text-sm">Verified on <strong>{when(status.verifiedAt)}</strong>.</p>}
      </div>

      {correcting && (
        <div data-testid="reviewer-message" className="rounded-lg border border-slate-300 p-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Message from the reviewer{status.feedback?.decidedAt ? ` · ${when(status.feedback.decidedAt)}` : ''}</p>
          <p className="mt-1 whitespace-pre-line text-sm text-slate-900">{status.feedback?.message || 'The reviewer did not leave a message. Check the items below, then contact the platform team if you are unsure what to change.'}</p>
        </div>
      )}

      {editable && !status.requirements && (
        <div data-testid="checklist-unavailable" className="space-y-2">
          <p className="text-sm text-slate-700">The list of required items is not available right now, so submitting is switched off. Please check back soon.</p>
          <Link href="/tutor/profile/edit" className={buttonClass('outline')}>Complete Profile</Link>
        </div>
      )}

      {editable && status.requirements && (
        <>
          <Checklist title="Required" items={status.requirements.mandatory ?? []} highlight={correcting} />
          <Checklist title="Recommended (not required)" items={status.requirements.optional ?? []} highlight={false} />
          <div className="flex flex-wrap gap-2">
            <Link href="/tutor/profile/edit" className={buttonClass(missing.length || correcting ? 'primary' : 'outline')}>Complete Profile</Link>
          </div>
          {showSubmit(status) ? <SubmitBox status={status} /> : (
            <p data-testid="cannot-submit" className="text-sm text-slate-700">
              {missing.length ? `You can submit once the required items above are done (${missing.length} left).` : 'Your profile cannot be submitted right now.'}
            </p>
          )}
        </>
      )}
    </div>
  );
}

/** The verification section of /tutor/profile: what the status is, what is missing, and the one way to submit. */
export function TutorVerificationCard() {
  const q = useTutorVerification();
  return (
    <Card title="Verification">
      {failed(q) ? <ErrorState message={(q.error as Error | null)?.message ?? 'Your verification status could not be loaded.'} onRetry={() => void q.refetch()} />
        : waiting(q) || !q.data ? <LoadingState />
        : <Body status={q.data} />}
    </Card>
  );
}
