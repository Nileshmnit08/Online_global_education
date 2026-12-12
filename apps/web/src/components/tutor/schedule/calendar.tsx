'use client';

import { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button, Card, ErrorState, LoadingState, Unavailable, cx } from '@/components/ui';
import { ScheduleFrame, TimeZoneSelect } from '@/components/tutor/schedule/shared';
import { useAvailability, useSlots } from '@/hooks/schedule';
import {
  addDays, buildEntries, displayZone, entriesOnDay, formatTime, KIND_LABEL, shiftAnchor, todayIn, viewRange, weekdayOf, WEEKDAYS,
  type CalendarEntry, type CalendarView,
} from '@/lib/schedule';

const TONE: Record<CalendarEntry['kind'], string> = {
  AVAILABLE: 'border-emerald-300 bg-emerald-50 text-emerald-900',
  EXTRA: 'border-sky-300 bg-sky-50 text-sky-900',
  BLOCKED: 'border-red-300 bg-red-50 text-red-900',
  LEAVE_APPROVED: 'border-slate-400 bg-slate-100 text-slate-800',
  LEAVE_PENDING: 'border-amber-300 bg-amber-50 text-amber-900',
};

/** One block on the calendar. Only availability, blocked time and leave exist; there are no class records to show. */
export function CalendarSessionCard({ e, tz }: { e: CalendarEntry & { from: number; to: number }; tz: string }) {
  const when = e.allDay ? 'All day' : `${formatTime(e.from, tz)}–${formatTime(e.to, tz)}`;
  return (
    <li className={cx('rounded-lg border px-2 py-1 text-xs', TONE[e.kind])}>
      <span className="font-semibold">{when}</span> <span>{e.kind === 'BLOCKED' || e.kind.startsWith('LEAVE') ? e.label : KIND_LABEL[e.kind]}</span>
    </li>
  );
}

export function CalendarToolbar({ view, setView, label, onPrev, onNext, onToday, tz, setTz }: {
  view: CalendarView; setView: (v: CalendarView) => void; label: string; onPrev: () => void; onNext: () => void; onToday: () => void; tz: string; setTz: (t: string) => void;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" onClick={onPrev} aria-label={`Previous ${view}`}><ChevronLeft className="size-4" aria-hidden /></Button>
        <Button variant="outline" onClick={onToday}>Today</Button>
        <Button variant="outline" onClick={onNext} aria-label={`Next ${view}`}><ChevronRight className="size-4" aria-hidden /></Button>
        <h2 className="text-base font-bold" aria-live="polite">{label}</h2>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <div role="group" aria-label="Calendar view" className="flex overflow-hidden rounded-lg border border-slate-300">
          {(['month', 'week', 'day'] as const).map((v) => (
            <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)} className={cx('min-h-11 px-3 text-sm font-semibold capitalize', view === v ? 'bg-(--accent) text-white' : 'bg-white')}>{v}</button>
          ))}
        </div>
        <div className="flex flex-col gap-1 text-sm font-semibold">
          <label htmlFor="cal-tz">Show times in</label>
          <TimeZoneSelect id="cal-tz" value={tz} onChange={setTz} />
        </div>
      </div>
    </div>
  );
}

const labelFor = (view: CalendarView, anchor: string, tz: string) => {
  const d = new Date(`${anchor}T12:00:00Z`);
  if (view === 'month') return new Intl.DateTimeFormat(undefined, { timeZone: 'UTC', month: 'long', year: 'numeric' }).format(d);
  if (view === 'day') return new Intl.DateTimeFormat(undefined, { timeZone: 'UTC', dateStyle: 'full' }).format(d);
  const r = viewRange('week', anchor);
  const f = (x: string) => new Intl.DateTimeFormat(undefined, { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(`${x}T12:00:00Z`));
  return `${f(r.from)} – ${f(r.to)}`;
};

export function TutorCalendar() {
  const av = useAvailability();
  const [view, setView] = useState<CalendarView>('month');
  const [pickedTz, setTz] = useState<string | null>(null);
  const tz = pickedTz ?? displayZone(av.data?.schedulingPreferences);
  const [anchorPicked, setAnchor] = useState<string | null>(null);
  const anchor = anchorPicked ?? todayIn(tz);
  const range = viewRange(view, anchor);
  const approved = av.data?.verificationStatus === 'APPROVED';
  // Slots are generated per day of the tutor's own calendar, so one extra day each side covers the display zone's edges.
  const slots = useSlots(addDays(range.from, -1), addDays(range.to, 1), tz, !!av.data && approved);
  if (av.loading) return <ScheduleFrame title="Calendar"><LoadingState label="Loading calendar" /></ScheduleFrame>;
  if (av.error || !av.data) {
    return (
      <ScheduleFrame title="Calendar">
        {av.noProfile ? <Unavailable title="No teaching profile yet">The calendar needs a tutor profile, and this account does not have one.</Unavailable> : <ErrorState message={av.error?.message ?? 'We could not load your calendar.'} onRetry={av.retry} />}
      </ScheduleFrame>
    );
  }
  const entries = buildEntries(slots.slots, av.data.exceptions, av.data.leaveRequests);
  const today = todayIn(tz);
  const month = anchor.slice(0, 7);
  return (
    <ScheduleFrame title="Calendar">
      <Unavailable title="Classes are not on this calendar">
        The platform has no class or live-session records, so no classes can be shown and there are no course or status filters to apply. This calendar shows your real availability, blocked time and leave.
      </Unavailable>
      <Card>
        <div className="space-y-4">
          <CalendarToolbar view={view} setView={setView} label={labelFor(view, anchor, tz)} tz={tz} setTz={setTz}
            onPrev={() => setAnchor(shiftAnchor(view, anchor, -1))} onNext={() => setAnchor(shiftAnchor(view, anchor, 1))} onToday={() => setAnchor(null)} />
          {!approved && <p className="text-sm text-slate-600">Open slots appear here once your profile is approved. Blocked time and leave are shown below as saved.</p>}
          {slots.error && <ErrorState message={slots.error.message} onRetry={slots.retry} />}
          {slots.loading && <LoadingState label="Loading availability" />}
          <ul className="flex flex-wrap gap-2 text-xs" aria-label="Legend">
            {(Object.keys(TONE) as CalendarEntry['kind'][]).map((k) => <li key={k} className={cx('rounded border px-2 py-0.5 font-semibold', TONE[k])}>{KIND_LABEL[k]}</li>)}
          </ul>
          <div role="grid" aria-label={`${view} calendar`} className={cx(view === 'month' && 'sm:grid sm:grid-cols-7', view === 'week' && 'sm:grid sm:grid-cols-7', 'gap-1')}>
            {view === 'month' && WEEKDAYS.map((w) => <div key={w} role="columnheader" className="hidden pb-1 text-center text-xs font-bold text-slate-600 sm:block">{w.slice(0, 3)}</div>)}
            {range.days.map((day) => {
              const list = entriesOnDay(entries, day, tz);
              const outside = view === 'month' && day.slice(0, 7) !== month;
              const shown = view === 'month' ? list.slice(0, 2) : list;
              return (
                <div key={day} role="gridcell" aria-label={day} className={cx('min-h-16 min-w-0 rounded-lg border p-1.5', day === today ? 'border-(--accent) bg-(--accent-soft)' : 'border-slate-200', outside && 'opacity-50', view === 'month' && !list.length && 'max-sm:hidden')}>
                  <button type="button" className="mb-1 min-h-6 text-xs font-bold underline-offset-2 hover:underline" onClick={() => { setAnchor(day); setView('day'); }}>
                    {WEEKDAYS[weekdayOf(day)].slice(0, 3)} {Number(day.slice(8))}
                  </button>
                  {shown.length > 0 ? <ul className="space-y-1">{shown.map((e) => <CalendarSessionCard key={`${day}${e.id}`} e={e} tz={tz} />)}</ul> : view !== 'month' && <p className="text-xs text-slate-500">Nothing open</p>}
                  {view === 'month' && list.length > 2 && <p className="mt-1 text-xs text-slate-600">+{list.length - 2} more</p>}
                </div>
              );
            })}
          </div>
          <p className="text-xs text-slate-600">All times are shown in {tz}. Weekly availability is stored in the time zone you saved it in and converted for each date, so daylight-saving changes move the clock time shown here, not the schedule.</p>
        </div>
      </Card>
    </ScheduleFrame>
  );
}
