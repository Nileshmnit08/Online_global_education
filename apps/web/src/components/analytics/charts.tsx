import type { ReactNode } from 'react';

// Small dependency-free charts. Each draws bars with CSS and carries the same numbers as a
// visually hidden table, so a screen reader gets a tabular summary instead of a picture.

export interface Bar { label: string; value: number | null; detail?: string }

/** Horizontal bars on a fixed 0–100 scale. A bar with no value says "No data", never an empty or zero bar. */
export function BarList({ title, bars, unit = '%', max = 100 }: { title: string; bars: Bar[]; unit?: string; max?: number }) {
  return (
    <figure className="min-w-0">
      <figcaption className="sr-only">{title}</figcaption>
      <ul aria-hidden className="space-y-2">
        {bars.map((b) => (
          <li key={b.label} className="grid grid-cols-[minmax(0,8rem)_1fr_3.5rem] items-center gap-2 text-xs sm:grid-cols-[minmax(0,11rem)_1fr_4rem]">
            <span className="truncate" title={b.label}>{b.label}</span>
            <span className="h-2.5 overflow-hidden rounded-full bg-slate-100">
              {b.value !== null && <span className="block h-full rounded-full bg-(--accent)" style={{ width: `${Math.min(100, Math.max(0, (b.value / max) * 100))}%` }} />}
            </span>
            <span className="text-right font-semibold">{b.value === null ? 'No data' : `${b.value}${unit}`}</span>
          </li>
        ))}
      </ul>
      <table className="sr-only">
        <caption>{title}</caption>
        <thead><tr><th>Item</th><th>Value</th></tr></thead>
        <tbody>
          {bars.map((b) => <tr key={b.label}><td>{b.label}</td><td>{b.value === null ? 'No data' : `${b.value}${unit}`}{b.detail ? `, ${b.detail}` : ''}</td></tr>)}
        </tbody>
      </table>
    </figure>
  );
}

export interface Column { label: string; value: number }

/** Vertical count columns, scaled to the largest value in view. */
export function ColumnChart({ title, columns, noun }: { title: string; columns: Column[]; noun: string }) {
  const top = Math.max(1, ...columns.map((c) => c.value));
  return (
    <figure className="min-w-0">
      <figcaption className="sr-only">{title}</figcaption>
      <div aria-hidden className="flex h-32 items-end gap-2 overflow-x-auto pb-1">
        {columns.map((c) => (
          <div key={c.label} className="flex h-full min-w-10 flex-1 flex-col justify-end text-center">
            <span className="text-[11px] font-semibold">{c.value}</span>
            <span className="mx-auto w-full max-w-10 rounded-t bg-(--accent)" style={{ height: `${(c.value / top) * 80}%`, minHeight: c.value ? 4 : 0 }} />
            <span className="mt-1 truncate text-[10px] text-slate-600">{c.label}</span>
          </div>
        ))}
      </div>
      <table className="sr-only">
        <caption>{title}</caption>
        <thead><tr><th>Group</th><th>{noun}</th></tr></thead>
        <tbody>{columns.map((c) => <tr key={c.label}><td>{c.label}</td><td>{c.value}</td></tr>)}</tbody>
      </table>
    </figure>
  );
}

/** A two-part split such as on time and late. Renders nothing meaningful without a total. */
export function SplitBar({ title, parts }: { title: string; parts: { label: string; value: number; tone: string }[] }) {
  const total = parts.reduce((s, p) => s + p.value, 0);
  if (!total) return null;
  return (
    <figure>
      <figcaption className="sr-only">{title}</figcaption>
      <div aria-hidden className="flex h-3 overflow-hidden rounded-full bg-slate-100">
        {parts.map((p) => p.value > 0 && <span key={p.label} className={p.tone} style={{ width: `${(p.value / total) * 100}%` }} />)}
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">
        {parts.map((p) => (
          <li key={p.label} className="flex items-center gap-1.5">
            <span aria-hidden className={`size-2.5 rounded-sm ${p.tone}`} />
            {p.label}: <b>{p.value}</b>
          </li>
        ))}
      </ul>
    </figure>
  );
}

export function Caveat({ children }: { children: ReactNode }) {
  return <p className="mt-3 text-xs text-slate-500">{children}</p>;
}
