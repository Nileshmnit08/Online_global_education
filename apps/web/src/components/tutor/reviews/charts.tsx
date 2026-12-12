'use client';

import type { ReactNode } from 'react';
import { Table } from '@/components/ui';
import { monthLabel, type AspectRow, type DistributionRow, type MonthPoint } from '@/lib/reviews';

export function Stars({ value }: { value: number }) {
  return <span role="img" aria-label={`${value} out of 5 stars`} className="whitespace-nowrap text-amber-500">{'★'.repeat(value)}<span className="text-slate-300">{'★'.repeat(5 - value)}</span></span>;
}

/** Every chart carries a text summary for screen readers and a table with the same numbers. */
export function ChartFrame({ title, summary, head, rows, children }: { title: string; summary: string; head: string[]; rows: ReactNode[][]; children: ReactNode }) {
  return (
    <figure className="space-y-2">
      <figcaption className="text-sm font-semibold">{title}</figcaption>
      <div role="img" aria-label={`${title}. ${summary}`}>{children}</div>
      <details className="text-sm">
        <summary className="min-h-11 cursor-pointer font-semibold text-(--accent)">View {title.toLowerCase()} as a table</summary>
        <div className="mt-2"><Table head={head} rows={rows} /></div>
      </details>
    </figure>
  );
}

const Bar = ({ pct, tone = 'bg-(--accent)' }: { pct: number; tone?: string }) => (
  <div className="h-3 flex-1 overflow-hidden rounded-full bg-slate-100" aria-hidden><div className={`h-full rounded-full ${tone}`} style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} /></div>
);

export function RatingDistributionChart({ rows, total, average }: { rows: DistributionRow[]; total: number; average: number | null }) {
  const summary = total ? `${total} published reviews, average ${average} out of 5. ${rows.map((r) => `${r.stars} stars: ${r.count}`).join(', ')}.` : 'No published ratings.';
  return (
    <ChartFrame title="Rating distribution" summary={summary} head={['Stars', 'Reviews', 'Share']} rows={rows.map((r) => [`${r.stars} stars`, r.count, r.percent === null ? '—' : `${r.percent}%`])}>
      <ul className="space-y-1.5">
        {rows.map((r) => (
          <li key={r.stars} className="flex items-center gap-3 text-sm">
            <span className="w-12 shrink-0 font-semibold">{r.stars} star{r.stars === 1 ? '' : 's'}</span>
            <Bar pct={r.percent ?? 0} tone="bg-amber-400" />
            <span className="w-24 shrink-0 text-right text-xs text-slate-600">{r.count} · {r.percent === null ? '—' : `${r.percent}%`}</span>
          </li>
        ))}
      </ul>
    </ChartFrame>
  );
}

export function AspectChart({ rows }: { rows: AspectRow[] }) {
  return (
    <ChartFrame title="Average rating by aspect" summary={rows.map((r) => `${r.label} ${r.average} from ${r.count} ratings`).join(', ')} head={['Aspect', 'Average', 'Ratings']} rows={rows.map((r) => [r.label, r.average, r.count])}>
      <ul className="space-y-1.5">
        {rows.map((r) => (
          <li key={r.code} className="flex items-center gap-3 text-sm">
            <span className="w-36 shrink-0 font-semibold">{r.label}</span>
            <Bar pct={(r.average / 5) * 100} />
            <span className="w-24 shrink-0 text-right text-xs text-slate-600">{r.average} · {r.count} rated</span>
          </li>
        ))}
      </ul>
    </ChartFrame>
  );
}

/** Monthly bars on a 0–5 scale for the rating, or on the busiest month for counts. Months without a review show a gap, not a zero rating. */
export function PerformanceTrendChart({ title, points, kind, tz }: { title: string; points: MonthPoint[]; kind: 'rating' | 'volume'; tz: string }) {
  const max = Math.max(1, ...points.map((p) => p.count));
  const value = (p: MonthPoint) => (kind === 'rating' ? p.average : p.count);
  const pctOf = (p: MonthPoint) => (kind === 'rating' ? ((p.average ?? 0) / 5) * 100 : (p.count / max) * 100);
  const summary = `Months in ${tz}. ${points.map((p) => `${monthLabel(p.month)}: ${kind === 'rating' ? (p.average === null ? 'no reviews' : `${p.average} from ${p.count}`) : p.count}`).join('; ')}.`;
  return (
    <ChartFrame title={title} summary={summary} head={['Month', kind === 'rating' ? 'Average rating' : 'Reviews', kind === 'rating' ? 'Reviews' : '']} rows={points.map((p) => [monthLabel(p.month), kind === 'rating' ? (p.average ?? 'No reviews') : p.count, kind === 'rating' ? p.count : ''])}>
      <ul className="space-y-1.5">
        {points.map((p) => (
          <li key={p.month} className="flex items-center gap-3 text-sm">
            <span className="w-20 shrink-0 font-semibold">{monthLabel(p.month)}</span>
            <Bar pct={pctOf(p)} tone={kind === 'rating' ? 'bg-amber-400' : 'bg-(--accent)'} />
            <span className="w-28 shrink-0 text-right text-xs text-slate-600">{value(p) === null ? 'No reviews' : kind === 'rating' ? `${value(p)} · ${p.count} ${p.count === 1 ? 'review' : 'reviews'}` : value(p)}</span>
          </li>
        ))}
      </ul>
    </ChartFrame>
  );
}

export function TeachingActivityChart({ title, points, tz }: { title: string; points: { month: string; count: number }[]; tz: string }) {
  const max = Math.max(1, ...points.map((p) => p.count));
  return (
    <ChartFrame title={title} summary={`Months in ${tz}. ${points.map((p) => `${monthLabel(p.month)}: ${p.count}`).join('; ')}.`} head={['Month', 'Count']} rows={points.map((p) => [monthLabel(p.month), p.count])}>
      <ul className="space-y-1.5">
        {points.map((p) => (
          <li key={p.month} className="flex items-center gap-3 text-sm">
            <span className="w-20 shrink-0 font-semibold">{monthLabel(p.month)}</span>
            <Bar pct={(p.count / max) * 100} />
            <span className="w-10 shrink-0 text-right text-xs text-slate-600">{p.count}</span>
          </li>
        ))}
      </ul>
    </ChartFrame>
  );
}
