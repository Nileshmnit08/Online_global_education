'use client';

import { useState } from 'react';
import { useApi } from '@/components/query';
import { Button, cx, EmptyState, ErrorState, LoadingState } from '@/components/ui';
import { addDays, dayKey, dayLabel, type SlotList, timeLabel, viewerZone } from '@/lib/classes';

const SPAN = 14;
const chip = (on: boolean) => cx('min-h-11 rounded-lg border px-3 text-sm font-semibold', on ? 'border-(--accent) bg-(--accent) text-white' : 'border-slate-300 bg-white hover:bg-slate-50');

/** Days and times that are free right now. The server checks the chosen one again when it is saved. */
export function SlotPicker({ path, durationMinutes, value, onChange }: {
  /** The slots endpoint, ending in ? or & so that the date range can be appended. */
  path: string; durationMinutes: number; value: string; onChange: (startAt: string) => void;
}) {
  const [offset, setOffset] = useState(0);
  const [day, setDay] = useState('');
  const today = dayKey(Date.now());
  const from = addDays(today, offset * SPAN);
  const slots = useApi<SlotList>(`${path}from=${from}&to=${addDays(from, SPAN - 1)}&durationMinutes=${durationMinutes}`, { refetchOnMount: 'always' });

  // Grouped by the viewer's own date; a day outside this page belongs to the next or previous one.
  const byDay = new Map<string, string[]>();
  for (const s of slots.data?.slots ?? []) {
    const key = dayKey(s.startAt);
    if (key < from || key > addDays(from, SPAN - 1)) continue;
    byDay.set(key, [...(byDay.get(key) ?? []), s.startAt]);
  }
  const days = [...byDay.keys()].sort();
  const current = byDay.has(day) ? day : days[0];

  return (
    <fieldset className="space-y-3">
      <legend className="text-sm font-semibold">Available time slots ({viewerZone()})</legend>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" disabled={offset === 0} onClick={() => { setOffset(offset - 1); onChange(''); }}>Earlier dates</Button>
        <Button variant="outline" onClick={() => { setOffset(offset + 1); onChange(''); }}>Later dates</Button>
        <span className="text-xs text-slate-600">{dayLabel(from)} – {dayLabel(addDays(from, SPAN - 1))}</span>
      </div>
      {slots.isError ? <ErrorState message={slots.error.message} onRetry={() => void slots.refetch()} />
        : !slots.data ? <LoadingState label="Loading time slots" />
        : !days.length ? <EmptyState title="No free times in these dates">Try later dates.</EmptyState>
        : (
          <>
            <div role="group" aria-label="Days" className="flex flex-wrap gap-2">
              {days.map((d) => <button key={d} type="button" aria-pressed={d === current} className={chip(d === current)} onClick={() => { setDay(d); onChange(''); }}>{dayLabel(d)}</button>)}
            </div>
            <div role="group" aria-label="Times" className="flex flex-wrap gap-2">
              {byDay.get(current)!.map((s) => <button key={s} type="button" aria-pressed={s === value} className={chip(s === value)} onClick={() => onChange(s)}>{timeLabel(s)}</button>)}
            </div>
          </>
        )}
    </fieldset>
  );
}
