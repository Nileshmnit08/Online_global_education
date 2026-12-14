'use client';

import { CheckCircle2, ChevronLeft, ChevronRight, Clock, ListChecks, WifiOff } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useAnswerSaver, useCountdown } from '@/hooks/exam';
import { api } from '@/lib/api';
import { formatClock, spokenClock, summarize, type Attempt } from '@/lib/exam';
import { Button, cx } from '../ui';
import { QuestionView } from './QuestionView';

/**
 * The focused examination screen. The deadline shown is the server's; reaching zero here does
 * not submit anything. The page asks the API, which closes the attempt when its own clock says so.
 */
export function ExamPlayer({ attempt, title, onSubmitted, onClosed }: {
  attempt: Attempt;
  title: string;
  onSubmitted: (attempt: Attempt) => void;
  onClosed: () => void;
}) {
  const questions = [...attempt.questions].sort((a, b) => a.sequenceNumber - b.sequenceNumber);
  const [index, setIndex] = useState(0);
  const [showNav, setShowNav] = useState(false);
  const [only, setOnly] = useState<'ALL' | 'UNANSWERED' | 'REVIEW'>('ALL');
  const [reviewing, setReviewing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  // State changes only after a re-render, so a quick double click needs a lock that is set at once.
  const sending = useRef(false);
  const [refused, setRefused] = useState<string | null>(null);
  const saver = useAnswerSaver(attempt, onClosed);
  const remaining = useCountdown(attempt.serverDeadlineAt);
  const expired = remaining <= 0;
  const summary = summarize(questions, saver.drafts);
  const current = questions[index];
  const draft = saver.drafts[current?.questionId];
  const low = remaining <= 5 * 60_000;

  // At zero the server is asked what happened; it closes the attempt on its own clock, which may differ slightly from ours.
  useEffect(() => {
    if (!expired) return;
    onClosed();
    const poll = setInterval(onClosed, 3000);
    return () => clearInterval(poll);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expired]);

  const submit = async () => {
    if (sending.current) return;
    sending.current = true;
    setSubmitting(true);
    setRefused(null);
    try {
      if (!(await saver.saveAll())) {
        setRefused('Some answers could not be saved, so nothing was submitted. Check your connection and try again.');
        return;
      }
      onSubmitted(await api<Attempt>(`/examination-attempts/${encodeURIComponent(attempt.id)}/submit`, { method: 'POST' }));
    } catch (error) {
      setRefused(`Not submitted. ${error instanceof Error ? error.message : ''}`);
      onClosed();
    } finally {
      sending.current = false;
      setSubmitting(false);
    }
  };

  const go = (to: number) => { setIndex(to); setReviewing(false); setShowNav(false); };

  const saveLine = expired ? 'Time is up. Checking with the server…'
    : saver.offline ? 'You appear to be offline. Answers will be saved when you reconnect.'
    : saver.failed ? `Not saved yet. ${saver.problem} Trying again…`
    : saver.saving ? 'Saving…' : 'All answers saved';

  const navigation = (
    <nav aria-label="Question navigation">
      <div className="mb-2 h-2 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-label="Questions answered" aria-valuemin={0} aria-valuemax={questions.length} aria-valuenow={summary.answered}>
        <div className="h-full bg-(--accent)" style={{ width: `${(summary.answered / (questions.length || 1)) * 100}%` }} />
      </div>
      <div role="group" aria-label="Show in the question list" className="mb-2 flex flex-wrap gap-1">
        {([['ALL', 'All'], ['UNANSWERED', 'Unanswered'], ['REVIEW', 'Marked']] as const).map(([value, text]) => (
          <button key={value} type="button" aria-pressed={only === value} onClick={() => setOnly(value)}
            className={cx('min-h-11 rounded-lg border px-2 text-xs font-semibold', only === value ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 bg-white')}>
            {text}
          </button>
        ))}
      </div>
      <ul className="grid grid-cols-5 gap-2">
        {summary.rows.filter((r) => only === 'ALL' || (only === 'REVIEW' ? r.review : !r.answered)).map((r) => (
          <li key={r.q.id}>
            <button type="button" onClick={() => go(r.number - 1)} aria-current={!reviewing && r.number - 1 === index ? 'true' : undefined}
              aria-label={`Question ${r.number}, ${r.answered ? 'answered' : 'not answered'}${r.review ? ', marked for review' : ''}`}
              className={cx('relative flex size-11 items-center justify-center rounded-lg border text-sm font-semibold',
                r.answered ? 'border-(--accent) bg-(--accent) text-white' : 'border-slate-300 bg-white',
                !reviewing && r.number - 1 === index && 'ring-2 ring-offset-1 ring-slate-900')}>
              {r.number}
              {r.review && <span aria-hidden className="absolute -right-1 -top-1 size-3 rounded-full bg-amber-500" />}
            </button>
          </li>
        ))}
      </ul>
      <p className="mt-3 space-y-1 text-xs text-slate-600">
        <span className="mr-3 inline-flex items-center gap-1"><span className="size-3 rounded bg-(--accent)" /> Answered</span>
        <span className="mr-3 inline-flex items-center gap-1"><span className="size-3 rounded border border-slate-300" /> Not answered</span>
        <span className="inline-flex items-center gap-1"><span className="size-3 rounded-full bg-amber-500" /> Review</span>
      </p>
    </nav>
  );

  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white px-3 py-2 sm:px-5">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-1">
          <h1 className="min-w-0 flex-1 truncate text-base font-bold max-sm:basis-full">{title}</h1>
          <div role="timer" aria-label={`Time remaining: ${spokenClock(remaining)}`}
            className={cx('flex items-center gap-1 rounded-lg px-3 py-1 text-lg font-bold tabular-nums', low ? 'bg-red-50 text-red-700' : 'bg-slate-100')}>
            <Clock className="size-4" aria-hidden /> <span aria-hidden>{formatClock(remaining)}</span>
          </div>
          <p className="text-sm text-slate-600">{summary.answered} of {questions.length} answered</p>
          <Button variant="accent" disabled={expired} onClick={() => setReviewing(true)}>Submit</Button>
        </div>
        <p role="status" className={cx('mx-auto mt-1 flex max-w-6xl items-center gap-1 text-xs', saver.offline || saver.failed ? 'font-semibold text-red-700' : 'text-slate-500')}>
          {(saver.offline || saver.failed) ? <WifiOff className="size-3" aria-hidden /> : saver.saving ? null : <CheckCircle2 className="size-3" aria-hidden />}
          {saveLine}
        </p>
      </header>

      <div className="mx-auto grid w-full max-w-6xl flex-1 gap-4 p-3 sm:p-5 max-lg:content-start lg:grid-cols-[15rem_1fr]">
        <aside className="lg:sticky lg:top-24 lg:self-start">
          <button type="button" aria-expanded={showNav} onClick={() => setShowNav((o) => !o)}
            className="flex min-h-11 w-full items-center justify-between rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold lg:hidden">
            <span className="flex items-center gap-2"><ListChecks className="size-4" aria-hidden /> Questions</span>
            <span>{showNav ? 'Hide' : 'Show'}</span>
          </button>
          <div className={cx('mt-2 rounded-xl border border-slate-200 bg-white p-3 lg:mt-0 lg:block', showNav ? 'block' : 'hidden')}>{navigation}</div>
        </aside>

        <main className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
          {reviewing ? (
            <section aria-labelledby="review-title" className="space-y-4">
              <h2 id="review-title" className="text-lg font-bold">Check before you submit</h2>
              <dl className="grid grid-cols-3 gap-3 text-center">
                <div className="rounded-lg bg-slate-50 p-3"><dd className="text-2xl font-bold">{summary.answered}</dd><dt className="text-xs text-slate-600">Answered</dt></div>
                <div className="rounded-lg bg-slate-50 p-3"><dd className="text-2xl font-bold">{summary.unanswered.length}</dd><dt className="text-xs text-slate-600">Not answered</dt></div>
                <div className="rounded-lg bg-slate-50 p-3"><dd className="text-2xl font-bold">{summary.review.length}</dd><dt className="text-xs text-slate-600">Marked for review</dt></div>
              </dl>
              {[['Not answered', summary.unanswered], ['Marked for review', summary.review]].map(([label, rows]) => (rows as typeof summary.rows).length > 0 && (
                <div key={label as string}>
                  <h3 className="text-sm font-bold">{label as string}</h3>
                  <ul className="mt-1 flex flex-wrap gap-2">
                    {(rows as typeof summary.rows).map((r) => <li key={r.q.id}><button type="button" onClick={() => go(r.number - 1)} className="min-h-11 min-w-11 rounded-lg border border-slate-300 px-3 text-sm font-semibold">{r.number}</button></li>)}
                  </ul>
                </div>
              ))}
              {summary.unsupported.length > 0 && <p className="text-sm text-amber-800">{summary.unsupported.length} question(s) cannot be answered in this portal and will count as unanswered.</p>}
              <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-950">Once you submit, you cannot change your answers or take this attempt again.</p>
              {refused && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{refused}</p>}
              <div className="flex flex-wrap gap-2">
                <Button variant="accent" busy={submitting} onClick={() => void submit()}>Confirm and submit</Button>
                <Button variant="outline" disabled={submitting} onClick={() => setReviewing(false)}>Return to the examination</Button>
              </div>
            </section>
          ) : current && (
            <section aria-labelledby="question-title" className="space-y-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 id="question-title" className="text-sm font-bold text-slate-600">Question {index + 1} of {questions.length}</h2>
                <p className="text-xs text-slate-600">
                  {current.marks} mark{current.marks === 1 ? '' : 's'}{current.negativeMarks > 0 && ` · −${current.negativeMarks} for a wrong answer`}
                </p>
              </div>
              <QuestionView key={current.id} question={current} data={draft?.data ?? {}} disabled={expired}
                onChange={(data, delay) => saver.change(current.questionId, current.questionSnapshot.questionType, data, draft?.review ?? false, delay)} />
              <label className="flex min-h-11 w-fit cursor-pointer items-center gap-2 text-sm">
                <input type="checkbox" className="size-5" checked={draft?.review ?? false} disabled={expired}
                  onChange={(e) => saver.change(current.questionId, current.questionSnapshot.questionType, draft?.data ?? {}, e.target.checked)} />
                Mark for review
              </label>
              <div className="flex justify-between gap-2 border-t border-slate-100 pt-3">
                <Button variant="outline" disabled={index === 0} onClick={() => go(index - 1)}><ChevronLeft className="size-4" aria-hidden /> Previous</Button>
                <Button variant="outline" disabled={index === questions.length - 1} onClick={() => go(index + 1)}>Next <ChevronRight className="size-4" aria-hidden /></Button>
              </div>
            </section>
          )}
        </main>
      </div>
    </div>
  );
}
