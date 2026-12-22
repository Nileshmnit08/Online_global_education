import { Clock, GraduationCap, Inbox, Info, Loader2, PlugZap, RefreshCw, ShieldAlert, WifiOff, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { forwardRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from 'react';
import { Msg } from '@/i18n/msg';
import { classifyError } from '@/lib/errors';

export const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' ');

export function Brand({ light, href = '/' }: { light?: boolean; href?: string }) {
  return (
    <Link href={href} className={cx('flex items-center gap-2 font-bold leading-tight', light ? 'text-white' : 'text-navy-900')}>
      <GraduationCap className={cx('size-8 shrink-0', !light && 'text-blue-700')} aria-hidden />
      <span className="text-sm">
        Global Online
        <br />
        Education
      </span>
    </Link>
  );
}

const BUTTON = {
  primary: 'bg-blue-600 text-white hover:bg-blue-700',
  outline: 'border border-slate-300 bg-white text-slate-800 hover:bg-slate-50',
  accent: 'bg-(--accent) text-white hover:brightness-110',
};
export const buttonClass = (variant: keyof typeof BUTTON = 'primary') =>
  cx('inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition disabled:opacity-60', BUTTON[variant]);

export function Button({ variant, busy, children, className, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof BUTTON; busy?: boolean }) {
  return (
    <button {...props} disabled={busy || props.disabled} className={cx(buttonClass(variant), className)}>
      {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
}

export const Field = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string; trailing?: ReactNode }>(
  function Field({ label, error, trailing, id, name, ...props }, ref) {
    const key = id ?? name;
    return (
      <div>
        <label htmlFor={key} className="mb-1 block text-sm font-semibold">
          {label}
        </label>
        <div className="relative">
          <input
            ref={ref}
            id={key}
            name={name}
            aria-invalid={!!error}
            aria-describedby={error ? `${key}-error` : undefined}
            className={cx('min-h-11 w-full rounded-lg border bg-white px-3 text-sm', error ? 'border-red-500' : 'border-slate-300', !!trailing && 'pr-12')}
            {...props}
          />
          {trailing && <div className="absolute inset-y-0 right-0 flex items-center">{trailing}</div>}
        </div>
        {error && (
          <p id={`${key}-error`} className="mt-1 text-xs text-red-600">
            {error}
          </p>
        )}
      </div>
    );
  },
);

export function Card({ title, action, children, className }: { title?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cx('min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5', className)}>
      {(title || action) && (
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="text-base font-bold">{title}</h2>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function CardLink({ href, children = 'View all' }: { href: string; children?: ReactNode }) {
  return (
    <Link href={href} className="shrink-0 text-sm font-semibold text-(--accent) hover:underline">
      {children} →
    </Link>
  );
}

/** eserveNote keeps room for a note line that arrives with the data, so the card does not grow when it does. */
export function StatCard({ label, value, icon: Icon, href, note, reserveNote }: { label: string; value: ReactNode; icon: LucideIcon; href?: string; note?: string; reserveNote?: boolean }) {
  const body = (
    <div className="flex h-full items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <span className="rounded-xl bg-(--accent-soft) p-3 text-(--accent)">
        <Icon className="size-5" aria-hidden />
      </span>
      <div className="min-w-0">
        <div className="text-2xl font-bold">{value}</div>
        <div className="text-xs text-slate-600">{label}</div>
        {(note || reserveNote) && <div className="min-h-[17px] text-[11px] text-slate-500">{note}</div>}
      </div>
    </div>
  );
  return href ? (
    <Link href={href} className="block rounded-2xl hover:shadow-md">
      {body}
    </Link>
  ) : (
    body
  );
}

export function Progress({ value, label }: { value: number; label: string }) {
  const pct = Math.min(100, Math.max(0, Math.round(value)));
  return (
    <div className="flex items-center gap-3">
      <div role="progressbar" aria-label={label} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
        <div className="h-full rounded-full bg-(--accent)" style={{ width: `${pct}%` }} />
      </div>
      <span className="w-10 text-right text-xs font-semibold">{pct}%</span>
    </div>
  );
}

function Notice({ icon: Icon, title, children, tone }: { icon: LucideIcon; title: ReactNode; children?: ReactNode; tone?: 'error' }) {
  return (
    <div role={tone ? 'alert' : undefined} className={cx('flex flex-col items-center gap-1 rounded-xl border border-dashed px-4 py-6 text-center', tone ? 'border-red-200 bg-red-50' : 'border-slate-200')}>
      <Icon className={cx('size-6', tone ? 'text-red-600' : 'text-slate-400')} aria-hidden />
      <p className="text-sm font-semibold">{title}</p>
      {children && <div className="text-xs text-slate-600">{children}</div>}
    </div>
  );
}

export const EmptyState = ({ title, children }: { title: ReactNode; children?: ReactNode }) => (
  <Notice icon={Inbox} title={title}>{children}</Notice>
);
/** No backend endpoint provides this yet. Never replace with placeholder numbers. */
export const Unavailable = ({ title = <Msg k="common.notConnected" />, children }: { title?: ReactNode; children?: ReactNode }) => (
  <Notice icon={PlugZap} title={title}>{children}</Notice>
);
export const ComingSoon = ({ title, children }: { title: ReactNode; children?: ReactNode }) => (
  <Notice icon={Clock} title={title}>{children ?? <Msg k="common.plannedLater" />}</Notice>
);
const ERROR_ICONS: Record<string, LucideIcon> = {
  offline: WifiOff,
  timeout: Clock,
  session_expired: ShieldAlert,
  forbidden: ShieldAlert,
  rate_limited: Clock,
  service: Info,
  unknown: Info,
};

export function ErrorState({
  message,
  error,
  onRetry,
  isRetrying,
}: {
  message?: string;
  error?: unknown;
  onRetry?: () => void;
  isRetrying?: boolean;
}) {
  const classified = classifyError(error);
  const Icon = error ? (ERROR_ICONS[classified.kind] ?? Info) : Info;
  const isCritical = classified.kind === 'session_expired';
  const isWarning = classified.kind === 'forbidden' || classified.kind === 'rate_limited';
  const showRetry = Boolean(onRetry && (!error || classified.retryable));

  return (
    <div
      role="alert"
      className={cx(
        'flex flex-col items-center gap-1.5 rounded-xl border px-4 py-5 text-center',
        isCritical
          ? 'border-amber-200 bg-amber-50/70 text-slate-800'
          : isWarning
            ? 'border-slate-200 bg-slate-50 text-slate-700'
            : 'border-blue-100 bg-blue-50/50 text-slate-700',
      )}
    >
      <Icon
        className={cx('size-5', isCritical ? 'text-amber-700' : isWarning ? 'text-slate-500' : 'text-blue-600')}
        aria-hidden
      />
      <p className="text-sm font-semibold text-slate-800">
        {error ? <Msg k={classified.titleKey} /> : <Msg k="errors.serviceIssueTitle" />}
      </p>
      <p className="max-w-sm text-xs wrap-anywhere text-slate-600">
        {error ? (classified.detail ?? <Msg k={classified.messageKey} />) : (message ?? <Msg k="errors.serviceIssue" />)}
      </p>
      {classified.kind === 'session_expired' && (
        <Link
          href="/login"
          className="mt-1 inline-flex min-h-11 items-center rounded-lg bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-blue-600"
        >
          <Msg k="errors.signInAgain" />
        </Link>
      )}
      {showRetry && (
        <button
          type="button"
          onClick={onRetry}
          disabled={isRetrying}
          className="mt-1 inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-blue-200 bg-white px-3.5 text-xs font-semibold text-blue-700 hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-blue-600 disabled:opacity-60"
        >
          <RefreshCw className={cx('size-3.5', isRetrying && 'animate-spin')} aria-hidden />
          {isRetrying ? <Msg k="errors.retrying" /> : <Msg k="common.tryAgain" />}
        </button>
      )}
    </div>
  );
}

export function StaleBanner({ onRefresh, isRefreshing }: { onRefresh?: () => void; isRefreshing?: boolean }) {
  return (
    <div
      role="status"
      className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200/80 bg-amber-50/70 px-3 py-2 text-xs text-amber-900"
    >
      <span className="flex items-center gap-1.5">
        <Clock className="size-3.5 shrink-0 text-amber-700" aria-hidden />
        <span><Msg k="errors.staleNotice" /></span>
      </span>
      {onRefresh && (
        <button
          type="button"
          onClick={onRefresh}
          disabled={isRefreshing}
          className="inline-flex min-h-8 items-center gap-1 rounded-md border border-amber-300 bg-white px-2.5 text-xs font-semibold text-amber-900 hover:bg-amber-50 focus-visible:outline-2 focus-visible:outline-blue-600 disabled:opacity-60"
        >
          <RefreshCw className={cx('size-3', isRefreshing && 'animate-spin')} aria-hidden />
          {isRefreshing ? <Msg k="errors.retrying" /> : <Msg k="errors.refresh" />}
        </button>
      )}
    </div>
  );
}

export function LoadingState({
  label = <Msg k="common.loading" />,
  className,
}: {
  label?: ReactNode;
  className?: string;
}) {
  return (
    // Holds a realistic block of space so the content that replaces it does not push the rest of the page down.
    <div role="status" className={cx('min-h-32 space-y-2 py-2', className)}>
      <span className="sr-only">{label}…</span>
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-4 animate-pulse rounded bg-slate-100" />
      ))}
    </div>
  );
}

export function Table({ head, rows }: { head: string[]; rows: ReactNode[][] }) {
  return (
    <div className="relative overflow-x-auto">
      <table className="w-full min-w-[32rem] text-left text-sm">
        <thead className="text-xs uppercase text-slate-500">
          <tr>{head.map((h) => <th key={h} className="border-b border-slate-200 py-2 pr-3">{h}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i} className="border-b border-slate-100">
              {row.map((cell, j) => <td key={j} className="py-2 pr-3">{cell}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
