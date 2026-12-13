'use client';

import { cloneElement, useId, useState, type ReactElement } from 'react';
import type { CourseStatus } from '@/lib/courseAdmin';
import { words } from '@/lib/discovery';
import { Badge } from '../student/badge';
import { Button, cx } from '../ui';

export const control = 'min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm disabled:bg-slate-100 disabled:text-slate-600';

export const StatusBadge = ({ status }: { status: CourseStatus }) => (
  <Badge label={words(status)} tone={status === 'PUBLISHED' ? 'good' : status === 'ARCHIVED' ? 'neutral' : 'info'} />
);

/**
 * A labelled control with its error. The label points at the control instead of wrapping it:
 * a wrapping label would take the options of a select into the field's name.
 */
export function Labelled({ label, error, children, className }: { label: string; error?: string; children: ReactElement<{ id?: string; 'aria-invalid'?: boolean; 'aria-describedby'?: string }>; className?: string }) {
  const id = useId();
  return (
    <div className={cx('min-w-0', className)}>
      <label htmlFor={id} className="mb-1 block text-sm font-semibold">{label}</label>
      {cloneElement(children, { id, 'aria-invalid': !!error, 'aria-describedby': error ? `${id}-error` : undefined })}
      {error && <p id={`${id}-error`} role="alert" className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  );
}

export const Problem = ({ error }: { error: Error | null }) =>
  error ? <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{error.message}</p> : null;

/** A button that asks once before doing something that changes what the public sees or deletes work. */
export function ConfirmButton({ label, question, onConfirm, busy, variant = 'outline', keep = 'Cancel' }: {
  label: string; question: string; onConfirm: () => void; busy?: boolean; variant?: 'primary' | 'outline' | 'accent'; keep?: string;
}) {
  const [asking, setAsking] = useState(false);
  if (!asking) return <Button variant={variant} busy={busy} onClick={() => setAsking(true)}>{label}</Button>;
  return (
    <span role="group" aria-label={`Confirm: ${label}`} className="flex flex-wrap items-center gap-2">
      <span className="text-sm">{question}</span>
      <Button variant="accent" busy={busy} onClick={() => { setAsking(false); onConfirm(); }}>Yes, {label.toLowerCase()}</Button>
      <Button variant="outline" onClick={() => setAsking(false)}>{keep}</Button>
    </span>
  );
}
