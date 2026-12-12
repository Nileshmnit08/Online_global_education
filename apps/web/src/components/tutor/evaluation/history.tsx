'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Card, EmptyState, ErrorState, LoadingState, Table, cx } from '@/components/ui';
import { useEvaluationData } from '@/hooks/evaluation';
import { NO_FILTER, evaluationDate, evaluationRows, evaluationState, filterEvaluations, isDraft, type EvaluationFilter } from '@/lib/evaluation';
import { distinct, studentLabel } from '@/lib/tutor';
import { useSession } from '@/lib/session';
import { Facts, dateTime, input, reviewHref } from './shared';

function Select({ id, label, value, onChange, children }: { id: string; label: string; value: string; onChange: (v: string) => void; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1 text-sm font-semibold">
      <label htmlFor={id}>{label}</label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={input}>{children}</select>
    </div>
  );
}

const marksText = (e: { marksObtained?: number; maximumMarks?: number }) => (typeof e.marksObtained === 'number' ? `${e.marksObtained} / ${e.maximumMarks}` : 'Not recorded');

/** Evaluations written by this tutor, with search and filters. Other evaluators' work is never listed. */
export function EvaluationHistory() {
  const d = useEvaluationData();
  const { user } = useSession();
  const [f, setF] = useState<EvaluationFilter>(NO_FILTER);
  const set = (patch: Partial<EvaluationFilter>) => setF((x) => ({ ...x, ...patch }));
  if (d.loading) return <LoadingState label="Loading evaluations" />;
  if (d.failed && !d.rows.length) return <ErrorState message={d.failed} onRetry={d.retry} />;

  const all = evaluationRows(d.rows, user?.id);
  const rows = filterEvaluations(all, f);
  const courseIds = distinct(all.map((r) => r.assignment.courseId));
  const filtered = JSON.stringify(f) !== JSON.stringify(NO_FILTER);
  return (
    <Card title={`Your evaluations (${all.length})`}>
      {d.failed && <p role="alert" className="mb-2 text-sm font-semibold text-red-700">{d.failed}</p>}
      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <div className="flex flex-col gap-1 text-sm font-semibold">
          <label htmlFor="eval-search">Search</label>
          <input id="eval-search" type="search" value={f.q} onChange={(e) => set({ q: e.target.value })} placeholder="Assignment or student" className={input} />
        </div>
        <Select id="eval-course" label="Course" value={f.courseId} onChange={(v) => set({ courseId: v })}>
          <option value="">All courses</option>
          {courseIds.map((id) => <option key={id} value={id}>{d.nameOf(id) ?? 'Course not named'}</option>)}
        </Select>
        <Select id="eval-status" label="Evaluation status" value={f.status} onChange={(v) => set({ status: v })}>
          <option value="">All</option><option value="PUBLISHED">Published</option><option value="DRAFT">Draft</option>
        </Select>
        <div className="flex flex-col gap-1 text-sm font-semibold"><label htmlFor="eval-from">From</label><input id="eval-from" type="date" value={f.from} max={f.to || undefined} onChange={(e) => set({ from: e.target.value })} className={input} /></div>
        <div className="flex flex-col gap-1 text-sm font-semibold"><label htmlFor="eval-to">To</label><input id="eval-to" type="date" value={f.to} min={f.from || undefined} onChange={(e) => set({ to: e.target.value })} className={input} /></div>
      </div>
      {filtered && <button type="button" onClick={() => setF(NO_FILTER)} className="mb-3 min-h-11 text-sm font-semibold text-(--accent) underline">Clear filters</button>}
      {rows.length ? (
        <Table
          head={['Assignment', 'Student', 'Course', 'Marks', 'Evaluated', 'State', '']}
          rows={rows.map(({ evaluation: e, submission: s, assignment: a }) => [
            a.title, studentLabel(s.studentId), d.nameOf(a.courseId) ?? 'Course not named', marksText(e), dateTime(evaluationDate(e)),
            <span key="s" className={cx('rounded-full px-2.5 py-0.5 text-xs font-semibold', isDraft(e) ? 'bg-amber-100 text-amber-900' : 'bg-emerald-100 text-emerald-900')}>{evaluationState(e)}</span>,
            <Link key="v" href={`/tutor/evaluations/${e.id}`} aria-label={`View evaluation of ${a.title} by ${studentLabel(s.studentId)}`} className="font-semibold text-(--accent) underline">View</Link>,
          ])}
        />
      ) : <EmptyState title={all.length ? 'No evaluations match these filters' : 'You have not evaluated any submissions yet'} />}
      {d.truncated && <p className="mt-2 text-xs text-slate-500">Only the first 30 assignments are included.</p>}
    </Card>
  );
}

/** One evaluation in full. It is found among the tutor's own evaluations, so another tutor's id never opens. */
export function EvaluationDetail({ evaluationId }: { evaluationId: string }) {
  const d = useEvaluationData();
  const { user } = useSession();
  if (d.loading) return <LoadingState label="Loading evaluation" />;
  if (d.failed && !d.rows.length) return <ErrorState message={d.failed} onRetry={d.retry} />;
  const row = evaluationRows(d.rows, user?.id).find((r) => r.evaluation.id === evaluationId);
  if (!row) {
    return (
      <div role="alert" className="rounded-2xl border border-slate-200 bg-white p-6 text-center">
        <h2 className="text-lg font-bold">This evaluation is unavailable</h2>
        <p className="mt-1 text-sm text-slate-600">It does not exist, or it was not written by you.</p>
        <Link href="/tutor/evaluations" className="mt-3 inline-block font-semibold text-(--accent) underline">Back to your evaluations</Link>
      </div>
    );
  }
  const { evaluation: e, submission: s, assignment: a } = row;
  return (
    <div className="space-y-4">
      <Link href="/tutor/evaluations" className="text-sm font-semibold text-(--accent) underline">Your evaluations</Link>
      <Card title={`${a.title}: ${studentLabel(s.studentId)}`}>
        <Facts items={[
          ['Course', d.nameOf(a.courseId) ?? 'Course not named'], ['Attempt', a.maximumAttempts ? `${s.attemptNumber} of ${a.maximumAttempts}` : s.attemptNumber],
          ['Marks', marksText(e)], ['Percentage', typeof e.percentage === 'number' ? `${e.percentage}%` : 'Not recorded'], ['State', evaluationState(e)],
          ['Evaluated', dateTime(evaluationDate(e))], ['Published', e.publishedAt ? dateTime(e.publishedAt) : 'Not published'], ['Submitted', dateTime(s.submittedAt)],
        ]} />
      </Card>
      <Card title="Feedback given to the student">
        {e.feedback ? <p className="whitespace-pre-wrap break-words text-sm">{e.feedback}</p> : <p className="text-sm text-slate-600">No feedback was written.</p>}
        {isDraft(e) && <p className="mt-2 text-xs font-semibold text-amber-800">This is a draft. Students cannot see it.</p>}
      </Card>
      {e.privateNotes && <Card title="Private notes (only you)"><p className="whitespace-pre-wrap break-words text-sm">{e.privateNotes}</p></Card>}
      <Link href={reviewHref(s)} className="inline-block font-semibold text-(--accent) underline">Open the submission</Link>
    </div>
  );
}
