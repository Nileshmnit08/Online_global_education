'use client';

import { useState } from 'react';
import { useApi } from '@/components/query';
import { Button, cx, EmptyState, ErrorState, LoadingState } from '@/components/ui';
import { addDays, addMonths, API_BASE, type Audience, type ClassPage, dayKey, dayLabel, monthGrid, statusLabel, viewerZone, historyError } from '@/lib/classes';
import { ClassCard } from './shared';

const DOT: Record<string, string> = { Scheduled: 'bg-blue-600', 'In progress': 'bg-emerald-600', Completed: 'bg-slate-500', Cancelled: 'bg-red-600', 'Not yet marked': 'bg-amber-500' };

export function ClassCalendar({ audience, filters }: { audience: Audience; filters: string }) {
  const today = dayKey(Date.now());
  const [month, setMonth] = useState(today.slice(0, 7));
  const [day, setDay] = useState(today);
  const last = addDays(`${addMonths(month, 1)}-01`, -1);
  const list = useApi<ClassPage>(`${API_BASE[audience]}?from=${month}-01&to=${last}&limit=200&timezone=${encodeURIComponent(viewerZone())}${filters}`, { refetchOnMount: 'always' });
  const items = [...(list.data?.items ?? [])].sort((a, b) => a.startAt.localeCompare(b.startAt));
  const on = (date: string) => items.filter((c) => dayKey(c.startAt) === date);
  const title = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${month}-01T00:00:00Z`));
  const move = (by: number) => { const next = addMonths(month, by); setMonth(next); setDay(`${next}-01`); };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <Button variant="outline" onClick={() => move(-1)} aria-label="Previous month">‹</Button>
        <h3 className="text-sm font-bold" aria-live="polite">{title}</h3>
        <Button variant="outline" onClick={() => move(1)} aria-label="Next month">›</Button>
      </div>
      {list.isError ? <ErrorState message={historyError(list.error)} onRetry={() => void list.refetch()} /> : !list.data ? <LoadingState /> : (
        <>
          <div className="grid grid-cols-7 gap-1 text-center text-xs">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => <div key={d} className="font-semibold text-slate-500">{d}</div>)}
            {monthGrid(month).map((date, i) => date ? (
              <button key={date} type="button" aria-pressed={date === day} onClick={() => setDay(date)}
                aria-label={`${dayLabel(date)}, ${on(date).length} ${on(date).length === 1 ? 'class' : 'classes'}`}
                className={cx('flex min-h-11 flex-col items-center justify-center rounded-lg border', date === day ? 'border-(--accent) bg-(--accent) text-white' : date === today ? 'border-(--accent)' : 'border-transparent hover:bg-slate-50')}>
                <span>{Number(date.slice(8))}</span>
                <span className="flex h-1.5 gap-0.5" aria-hidden>
                  {on(date).slice(0, 3).map((c) => <span key={c.id} className={cx('size-1.5 rounded-full', date === day ? 'bg-white' : DOT[statusLabel(c)])} />)}
                </span>
              </button>
            ) : <div key={`pad-${i}`} />)}
          </div>
          {list.data.total > items.length && <p className="text-xs text-amber-800">This month has more classes than the calendar shows. Use the list with a date filter.</p>}
          <h3 className="text-sm font-bold">{dayLabel(day)}</h3>
          {on(day).length ? <ul className="space-y-2">{on(day).map((c) => <ClassCard key={c.id} audience={audience} item={c} />)}</ul> : <EmptyState title="No classes on this day" />}
        </>
      )}
    </div>
  );
}
