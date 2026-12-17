'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { control } from '@/components/admin-courses/shared';
import type { useApi } from '@/components/query';
import { Button, cx, ErrorState } from '@/components/ui';
import { friendlyError, MAX_REASON_LENGTH, reasonProblem } from '@/lib/adminQueues';

/** Placeholder rows the size of the real ones, so the list does not jump when the answer arrives. */
export function ListSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div role="status" aria-busy="true" className="space-y-3">
      <span className="sr-only">Loading…</span>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4">
          <div className="min-w-0 flex-1 space-y-2">
            <div className="h-4 w-1/3 animate-pulse rounded bg-slate-200" />
            <div className="h-3 w-2/3 animate-pulse rounded bg-slate-100" />
          </div>
          <div className="h-9 w-24 animate-pulse rounded bg-slate-100" />
        </div>
      ))}
    </div>
  );
}

/**
 * Loading, failed and ready for a list. A failure is never shown as an empty list, and a slow answer is never shown as one either.
 * While a new filter is loading, the previous answer stays on screen (dimmed) instead of flashing a skeleton.
 */
export function QueueBody<T>({ query, children }: { query: ReturnType<typeof useApi<T>>; children: (data: T) => ReactNode }) {
  // The browser is offline, so the request waits instead of failing. It goes out by itself when the connection returns.
  const offline = query.fetchStatus === 'paused';
  if (query.data === undefined) {
    if (query.isError) return <ErrorState message={friendlyError(query.error)} onRetry={() => void query.refetch()} />;
    if (offline) return <p role="status" className="rounded-lg bg-amber-50 px-3 py-3 text-sm text-amber-900">You are offline. This will load as soon as you reconnect.</p>;
    return <ListSkeleton />;
  }
  return (
    <div className={cx(query.isPlaceholderData && 'opacity-60 transition-opacity')} aria-busy={query.isFetching}>
      {offline && <p role="status" className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">You are offline. What you see may be out of date, and it refreshes when you reconnect.</p>}
      {query.isError && (
        // Showing older data after a failed refresh: say so, and let the person retry.
        <div role="alert" className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <span>{friendlyError(query.error)} The list below may be out of date.</span>
          <button type="button" onClick={() => void query.refetch()} className="min-h-11 font-semibold underline">Try again</button>
        </div>
      )}
      {children(query.data)}
    </div>
  );
}

const TONE = {
  good: 'accent',
  warn: 'outline',
  bad: 'outline',
} as const;

/**
 * One decision button. A click opens a small form (reason box when one is needed, then a confirm button).
 * While the request is out the controls stay disabled, so one click can never become two requests.
 */
export function DecisionButton({ label, question, askNote, reasonRequired, disabled, tone = 'good', onSubmit }: {
  label: string;
  question: string;
  /** Show a note box. */
  askNote: boolean;
  reasonRequired: boolean;
  /** Another action on the same item is in flight. */
  disabled: boolean;
  tone?: 'good' | 'warn' | 'bad';
  /** Resolves true when the server accepted the decision. On false the form stays open with what was typed. */
  onSubmit: (note: string) => Promise<boolean>;
}) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const id = useId();
  const box = useRef<HTMLTextAreaElement>(null);
  const alive = useRef(true);
  const problem = askNote ? reasonProblem(note, reasonRequired) : null;

  useEffect(() => { if (open) box.current?.focus(); }, [open]);
  useEffect(() => () => { alive.current = false; }, []);

  if (!open) {
    return <Button variant={TONE[tone]} disabled={disabled} onClick={() => setOpen(true)} className={cx(tone === 'bad' && 'border-red-300 text-red-800')}>{label}</Button>;
  }
  const submit = async () => {
    setTouched(true);
    // A second click, or Enter, while the first is out does nothing.
    if (problem || busy) return;
    setBusy(true);
    const ok = await onSubmit(note.trim());
    if (!alive.current) return;
    setBusy(false);
    if (ok) { setOpen(false); setNote(''); setTouched(false); }
  };
  return (
    <form
      aria-label={`Confirm: ${label}`}
      onSubmit={(e) => { e.preventDefault(); void submit(); }}
      className="w-full min-w-0 space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:w-80"
    >
      <p className="text-sm font-semibold">{question}</p>
      {askNote && (
        <div>
          <label htmlFor={id} className="mb-1 block text-xs font-semibold">{reasonRequired ? 'Reason (required)' : 'Note (optional)'}</label>
          <textarea
            id={id}
            ref={box}
            rows={2}
            maxLength={MAX_REASON_LENGTH}
            value={note}
            disabled={busy}
            aria-invalid={touched && !!problem}
            aria-describedby={touched && problem ? `${id}-err` : undefined}
            onChange={(e) => setNote(e.target.value)}
            className={cx(control, 'min-h-20 py-2')}
          />
          {touched && problem && <p id={`${id}-err`} role="alert" className="mt-1 text-xs text-red-700">{problem}</p>}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="accent" busy={busy} disabled={disabled && !busy}>Yes, {label.toLowerCase()}</Button>
        <Button type="button" variant="outline" disabled={busy} onClick={() => { setOpen(false); setNote(''); setTouched(false); }}>Keep as is</Button>
      </div>
    </form>
  );
}

/** Previous / next with the page size, for a list the server pages. */
export function Pager({ page, pages, pageSize, sizes, total, busy, onPage, onSize }: {
  page: number; pages: number; pageSize: number; sizes: readonly number[]; total: number; busy?: boolean;
  onPage: (page: number) => void; onSize: (size: number) => void;
}) {
  const id = useId();
  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm">
      <div className="flex items-center gap-2">
        <Button variant="outline" disabled={page <= 1 || busy} onClick={() => onPage(page - 1)}>Previous</Button>
        <span aria-live="polite">Page {page} of {pages} · {total} in total</span>
        <Button variant="outline" disabled={page >= pages || busy} onClick={() => onPage(page + 1)}>Next</Button>
      </div>
      <div className="flex items-center gap-2">
        <label htmlFor={id} className="text-xs font-semibold">Rows per page</label>
        <select id={id} className={cx(control, 'w-20')} value={pageSize} onChange={(e) => onSize(Number(e.target.value))}>
          {sizes.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>
    </div>
  );
}

/** Keeps a typed value for `delay` ms after the last keystroke, then reports it. The timer is cleared on every change and on unmount. */
export function useDebounced(value: string, delay = 300): string {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return debounced;
}
