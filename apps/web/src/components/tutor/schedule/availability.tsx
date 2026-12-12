'use client';

import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Button, Card, EmptyState, ErrorState, LoadingState, Unavailable } from '@/components/ui';
import { ConfirmDialog, field, Labelled } from '@/components/tutor/course/shared';
import { ScheduleConflictAlert, ScheduleFrame, Success, TimeZoneSelect } from '@/components/tutor/schedule/shared';
import {
  useAvailability, useCancelLeave, useCreateException, useCreateRule, useDeactivateRule, useDeleteException, useRequestLeave, useSavePreferences, useSlots, useUpdateException, useUpdateRule,
} from '@/hooks/schedule';
import {
  addDays, browserZone, canConfigure, DEFAULT_PREFERENCES, DURATION_CHOICES, displayZone, emptyException, EXCEPTION_LABEL, EXCEPTION_TYPES, exceptionInstants, exceptionOverlaps, formatDateTime, formatTime,
  issueMessage, localTimeIssue, PREF_FIELDS, preferenceBody, ruleBody, ruleOverlap, todayIn, validateException, validateLeave, validatePreferences, validateRule, wallClock, WEEKDAYS, dateOnly,
  type AvailabilityException, type AvailabilityOverview, type AvailabilityRule, type ExceptionDraft, type ExceptionType, type RuleDraft, type SchedulingPreferences, type WindowDraft,
} from '@/lib/schedule';

const message = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong. Please try again.');
const Err = ({ id, text }: { id?: string; text?: string }) => (text ? <p id={id} role="alert" className="text-sm font-semibold text-red-700">{text}</p> : null);

export function TutorAvailability() {
  const av = useAvailability();
  if (av.loading) return <ScheduleFrame title="Availability"><LoadingState label="Loading your availability" /></ScheduleFrame>;
  if (av.error || !av.data) {
    return (
      <ScheduleFrame title="Availability">
        {av.noProfile
          ? <Unavailable title="No teaching profile yet">Availability belongs to a tutor profile and this account does not have one. Complete your tutor profile first.</Unavailable>
          : <ErrorState message={av.error?.message ?? 'We could not load your availability.'} onRetry={av.retry} />}
      </ScheduleFrame>
    );
  }
  return <AvailabilityBody o={av.data} />;
}

function AvailabilityBody({ o }: { o: AvailabilityOverview }) {
  const can = canConfigure(o);
  const prefs = o.schedulingPreferences ?? DEFAULT_PREFERENCES;
  const tz = displayZone(o.schedulingPreferences);
  return (
    <ScheduleFrame title="Availability">
      {!can && (
        <Unavailable title="Availability can be changed once you are approved">
          Your teaching profile status is {o.verificationStatus.toLowerCase().replace(/_/g, ' ')}. The platform only lets approved tutors change availability. You can still see what is saved.
        </Unavailable>
      )}
      <RulesSection o={o} can={can} maxDaily={prefs.maximumDailyTeachingMinutes} tz={tz} />
      <ExceptionsSection o={o} can={can} tz={tz} />
      <LeaveSection o={o} />
      <PreferencesSection o={o} can={can} />
      <UpcomingSlots tz={tz} enabled={o.rules.some((r) => r.ruleStatus === 'ACTIVE') || o.exceptions.some((e) => e.exceptionType === 'EXTRA_AVAILABILITY')} />
    </ScheduleFrame>
  );
}

// ------------------------------------------------------------------ weekly schedules

const summarise = (r: AvailabilityRule) =>
  [...r.windows].sort((a, b) => a.weekday - b.weekday || a.startTime.localeCompare(b.startTime)).map((w) => `${WEEKDAYS[w.weekday].slice(0, 3)} ${w.startTime.slice(0, 5)}–${w.endTime.slice(0, 5)}`);

function RulesSection({ o, can, maxDaily, tz }: { o: AvailabilityOverview; can: boolean; maxDaily: number; tz: string }) {
  const [editing, setEditing] = useState<AvailabilityRule | 'new' | null>(null);
  const [removing, setRemoving] = useState<AvailabilityRule | null>(null);
  const [done, setDone] = useState('');
  const deactivate = useDeactivateRule();
  return (
    <Card title="Weekly schedules" action={can && editing === null ? <Button variant="outline" onClick={() => { setDone(''); setEditing('new'); }}><Plus className="size-4" aria-hidden /> Add schedule</Button> : undefined}>
      <div className="space-y-3">
        {done && <Success>{done}</Success>}
        {editing && <RuleForm key={editing === 'new' ? 'new' : editing.id} rule={editing === 'new' ? null : editing} rules={o.rules} maxDaily={maxDaily} defaultTz={tz} onClose={(m) => { setEditing(null); if (m) setDone(m); }} />}
        {!o.rules.length && !editing && <EmptyState title="No weekly schedule yet">{can ? 'Add the weekday time windows when you are free to teach. Nothing is assumed for you.' : 'No weekly schedule has been saved.'}</EmptyState>}
        <ul className="space-y-2">
          {o.rules.map((r) => (
            <li key={r.id} className="rounded-xl border border-slate-200 p-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold">{r.ruleName} {r.ruleStatus !== 'ACTIVE' && <span className="ml-1 rounded bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">Inactive</span>}</p>
                  <p className="text-xs text-slate-600">From {dateOnly(r.effectiveFrom)}{r.effectiveUntil ? ` to ${dateOnly(r.effectiveUntil)}` : ', no end date'} · times in {r.timezone}</p>
                </div>
                {can && r.ruleStatus === 'ACTIVE' && (
                  <div className="flex gap-2">
                    <Button variant="outline" onClick={() => { setDone(''); setEditing(r); }} aria-label={`Edit ${r.ruleName}`}>Edit</Button>
                    <Button variant="outline" onClick={() => setRemoving(r)} aria-label={`Deactivate ${r.ruleName}`}><Trash2 className="size-4" aria-hidden /> Deactivate</Button>
                  </div>
                )}
              </div>
              <ul className="mt-2 flex flex-wrap gap-1 text-xs">{summarise(r).map((s) => <li key={s} className="rounded bg-(--accent-soft) px-2 py-1 font-semibold">{s}</li>)}</ul>
            </li>
          ))}
        </ul>
      </div>
      {removing && (
        <ConfirmDialog title="Deactivate this schedule?" confirm="Deactivate" busy={deactivate.isPending} error={deactivate.isError ? message(deactivate.error) : undefined}
          onCancel={() => { deactivate.reset(); setRemoving(null); }}
          onConfirm={() => void deactivate.mutateAsync(removing.id).then(() => { setDone(`“${removing.ruleName}” was deactivated. It stays in the list as inactive.`); setRemoving(null); }).catch(() => undefined)}>
          “{removing.ruleName}” will stop offering time to students. The record is kept; sessions that are already agreed are not changed.
        </ConfirmDialog>
      )}
    </Card>
  );
}

function RuleForm({ rule, rules, maxDaily, defaultTz, onClose }: { rule: AvailabilityRule | null; rules: AvailabilityRule[]; maxDaily: number; defaultTz: string; onClose: (m?: string) => void }) {
  const creating = !rule;
  const [d, setD] = useState<RuleDraft>(() => rule
    ? { name: rule.ruleName, timezone: rule.timezone, from: dateOnly(rule.effectiveFrom), until: rule.effectiveUntil ? dateOnly(rule.effectiveUntil) : '', windows: rule.windows.map((w) => ({ weekday: w.weekday, startTime: w.startTime.slice(0, 5), endTime: w.endTime.slice(0, 5) })) }
    : { name: '', timezone: defaultTz, from: todayIn(defaultTz), until: '', windows: [{ weekday: 1, startTime: '09:00', endTime: '12:00' }] });
  const [shown, setShown] = useState(false);
  const create = useCreateRule();
  const update = useUpdateRule();
  const pending = create.isPending || update.isPending;
  const v = validateRule(d, maxDaily, creating);
  const overlap = v.ok ? ruleOverlap(d, rules, rule?.id) : null;
  const apiError = create.isError ? message(create.error) : update.isError ? message(update.error) : '';
  const setWin = (i: number, p: Partial<WindowDraft>) => setD({ ...d, windows: d.windows.map((w, j) => (j === i ? { ...w, ...p } : w)) });
  const submit = async () => {
    setShown(true);
    if (!v.ok || overlap) return;
    try {
      if (rule) await update.mutateAsync({ id: rule.id, body: { ...ruleBody(d, false), ...(d.until ? {} : {}) } });
      else await create.mutateAsync(ruleBody(d, true));
      onClose(rule ? 'Schedule saved.' : 'Schedule added.');
    } catch { /* shown below */ }
  };
  return (
    <form noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }} aria-label={creating ? 'Add weekly schedule' : 'Edit weekly schedule'} className="space-y-3 rounded-xl border border-(--accent) p-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Labelled id="rule-name" label="Name" error={shown ? v.name : ''}><input id="rule-name" className={field} maxLength={160} value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} /></Labelled>
        <Labelled id="rule-tz" label="Time zone of these times" error={shown ? v.timezone : ''}><TimeZoneSelect id="rule-tz" value={d.timezone} onChange={(timezone) => setD({ ...d, timezone })} /></Labelled>
        <Labelled id="rule-from" label="First day" error={shown ? v.from : ''} hint={creating ? '' : 'The first day cannot be changed after saving.'}><input id="rule-from" type="date" className={field} value={d.from} disabled={!creating} onChange={(e) => setD({ ...d, from: e.target.value })} /></Labelled>
        <Labelled id="rule-until" label="Last day (optional)" error={shown ? v.until : ''}><input id="rule-until" type="date" className={field} value={d.until} onChange={(e) => setD({ ...d, until: e.target.value })} /></Labelled>
      </div>
      <fieldset className="space-y-2">
        <legend className="text-sm font-semibold">Weekly time windows</legend>
        {d.windows.map((w, i) => (
          <div key={i} className="flex flex-wrap items-end gap-2">
            <Labelled id={`w-day-${i}`} label="Day" error={undefined}>
              <select id={`w-day-${i}`} className={field} value={w.weekday} onChange={(e) => setWin(i, { weekday: Number(e.target.value) })}>{WEEKDAYS.map((n, k) => <option key={n} value={k}>{n}</option>)}</select>
            </Labelled>
            <Labelled id={`w-start-${i}`} label="From"><input id={`w-start-${i}`} type="time" className={field} value={w.startTime} onChange={(e) => setWin(i, { startTime: e.target.value })} /></Labelled>
            <Labelled id={`w-end-${i}`} label="To"><input id={`w-end-${i}`} type="time" className={field} value={w.endTime} onChange={(e) => setWin(i, { endTime: e.target.value })} /></Labelled>
            <Button type="button" variant="outline" aria-label={`Remove window ${i + 1}`} onClick={() => setD({ ...d, windows: d.windows.filter((_, j) => j !== i) })}><Trash2 className="size-4" aria-hidden /></Button>
            {shown && v.windows.rows[i] && <Err text={v.windows.rows[i]} />}
          </div>
        ))}
        <Button type="button" variant="outline" onClick={() => setD({ ...d, windows: [...d.windows, { weekday: 1, startTime: '09:00', endTime: '10:00' }] })}><Plus className="size-4" aria-hidden /> Add window</Button>
        {shown && <Err text={v.windows.general} />}
      </fieldset>
      {overlap && <ScheduleConflictAlert title="This schedule overlaps another one">It would offer the same time as “{overlap.rule}” on {WEEKDAYS[overlap.weekday]} {overlap.date}. Change a window or the dates, or edit the other schedule instead.</ScheduleConflictAlert>}
      <Err text={apiError} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="primary" busy={pending}>{pending ? 'Saving…' : 'Save schedule'}</Button>
        <Button type="button" variant="outline" disabled={pending} onClick={() => onClose()}>Cancel</Button>
      </div>
    </form>
  );
}

// ------------------------------------------------------------------ exceptions

const draftFrom = (e: AvailabilityException): ExceptionDraft => {
  const a = wallClock(e.startAt, e.timezone); const b = wallClock(e.endAt, e.timezone);
  return { type: e.exceptionType, timezone: e.timezone, startDate: a.date, startTime: a.time, endDate: b.date, endTime: b.time, reason: e.reason ?? '' };
};

function ExceptionsSection({ o, can, tz }: { o: AvailabilityOverview; can: boolean; tz: string }) {
  const [editing, setEditing] = useState<AvailabilityException | 'new' | null>(null);
  const [removing, setRemoving] = useState<AvailabilityException | null>(null);
  const [done, setDone] = useState('');
  const del = useDeleteException();
  const rows = [...o.exceptions].sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt));
  return (
    <Card title="Blocked time and extra availability" action={can && editing === null ? <Button variant="outline" onClick={() => { setDone(''); setEditing('new'); }}><Plus className="size-4" aria-hidden /> Add period</Button> : undefined}>
      <div className="space-y-3">
        {done && <Success>{done}</Success>}
        {editing && <ExceptionForm key={editing === 'new' ? 'new' : editing.id} existing={editing === 'new' ? null : editing} o={o} defaultTz={tz} onClose={(m) => { setEditing(null); if (m) setDone(m); }} />}
        {!rows.length && !editing && <EmptyState title="No special periods">Add a holiday, blocked time or one-off extra availability when your week is not typical.</EmptyState>}
        <ul className="space-y-2">
          {rows.map((e) => (
            <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 p-3">
              <div className="min-w-0">
                <p className="font-semibold">{EXCEPTION_LABEL[e.exceptionType]}</p>
                <p className="text-sm text-slate-700">{formatDateTime(e.startAt, e.timezone)} to {formatDateTime(e.endAt, e.timezone)}</p>
                {e.reason && <p className="text-xs text-slate-600">{e.reason}</p>}
              </div>
              {can && (
                <div className="flex gap-2">
                  <Button variant="outline" aria-label={`Edit ${EXCEPTION_LABEL[e.exceptionType]} ${wallClock(e.startAt, e.timezone).date}`} onClick={() => { setDone(''); setEditing(e); }}>Edit</Button>
                  <Button variant="outline" aria-label={`Delete ${EXCEPTION_LABEL[e.exceptionType]} ${wallClock(e.startAt, e.timezone).date}`} onClick={() => setRemoving(e)}><Trash2 className="size-4" aria-hidden /> Delete</Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      </div>
      {removing && (
        <ConfirmDialog title="Delete this period?" confirm="Delete" busy={del.isPending} error={del.isError ? message(del.error) : undefined}
          onCancel={() => { del.reset(); setRemoving(null); }}
          onConfirm={() => void del.mutateAsync(removing.id).then(() => { setDone('Period deleted.'); setRemoving(null); }).catch(() => undefined)}>
          {EXCEPTION_LABEL[removing.exceptionType]} on {formatDateTime(removing.startAt, removing.timezone)} will be removed. This cannot be undone.
        </ConfirmDialog>
      )}
    </Card>
  );
}

function ExceptionForm({ existing, o, defaultTz, onClose }: { existing: AvailabilityException | null; o: AvailabilityOverview; defaultTz: string; onClose: (m?: string) => void }) {
  const [d, setD] = useState<ExceptionDraft>(() => (existing ? draftFrom(existing) : emptyException(defaultTz)));
  const [shown, setShown] = useState(false);
  const create = useCreateException();
  const update = useUpdateException();
  const pending = create.isPending || update.isPending;
  const v = validateException(d);
  const overlaps = v.ok ? exceptionOverlaps(d, o.exceptions, o.leaveRequests, existing?.id) : [];
  const issue = d.startDate && d.endDate ? [localTimeIssue(d.startDate, d.startTime, d.timezone), localTimeIssue(d.endDate, d.endTime, d.timezone)].find((i) => i === 'AMBIGUOUS') ?? null : null;
  const apiError = create.isError ? message(create.error) : update.isError ? message(update.error) : '';
  const submit = async () => {
    setShown(true);
    const i = exceptionInstants(d);
    if (!v.ok || !i) return;
    const reason = d.reason.trim();
    try {
      if (existing) await update.mutateAsync({ id: existing.id, body: { exceptionType: d.type, startAt: i.startAt, endAt: i.endAt, reason } });
      else await create.mutateAsync({ exceptionType: d.type, startAt: i.startAt, endAt: i.endAt, timezone: d.timezone, ...(reason ? { reason } : {}) });
      onClose(existing ? 'Period saved.' : 'Period added.');
    } catch { /* shown below */ }
  };
  return (
    <form noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }} aria-label={existing ? 'Edit period' : 'Add period'} className="space-y-3 rounded-xl border border-(--accent) p-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Labelled id="ex-type" label="Type"><select id="ex-type" className={field} value={d.type} onChange={(e) => setD({ ...d, type: e.target.value as ExceptionType })}>{EXCEPTION_TYPES.map((t) => <option key={t} value={t}>{EXCEPTION_LABEL[t]}</option>)}</select></Labelled>
        <Labelled id="ex-tz" label="Time zone" error={shown ? v.timezone : ''} hint={existing ? 'The time zone of a saved period cannot be changed.' : ''}><TimeZoneSelect id="ex-tz" value={d.timezone} disabled={!!existing} onChange={(timezone) => setD({ ...d, timezone })} /></Labelled>
        <Labelled id="ex-sd" label="Start date" error={shown ? v.startDate : ''}><input id="ex-sd" type="date" className={field} value={d.startDate} onChange={(e) => setD({ ...d, startDate: e.target.value, endDate: d.endDate || e.target.value })} /></Labelled>
        <Labelled id="ex-st" label="Start time"><input id="ex-st" type="time" className={field} value={d.startTime} onChange={(e) => setD({ ...d, startTime: e.target.value })} /></Labelled>
        <Labelled id="ex-ed" label="End date" error={shown ? v.endDate : ''}><input id="ex-ed" type="date" className={field} value={d.endDate} onChange={(e) => setD({ ...d, endDate: e.target.value })} /></Labelled>
        <Labelled id="ex-et" label="End time"><input id="ex-et" type="time" className={field} value={d.endTime} onChange={(e) => setD({ ...d, endTime: e.target.value })} /></Labelled>
      </div>
      <Labelled id="ex-reason" label="Reason (optional)" error={shown ? v.reason : ''}><input id="ex-reason" className={field} maxLength={500} value={d.reason} onChange={(e) => setD({ ...d, reason: e.target.value })} /></Labelled>
      {shown && <Err text={v.time} />}
      {issue && <p className="text-sm text-amber-800">{issueMessage(issue)}</p>}
      {overlaps.length > 0 && <ScheduleConflictAlert title="This period overlaps one you already have" items={overlaps}>You can still save it; the platform does not reject overlaps, but the list will show both.</ScheduleConflictAlert>}
      <Err text={apiError} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="primary" busy={pending}>{pending ? 'Saving…' : 'Save period'}</Button>
        <Button type="button" variant="outline" disabled={pending} onClick={() => onClose()}>Cancel</Button>
      </div>
    </form>
  );
}

// ------------------------------------------------------------------ leave

const LEAVE_LABEL: Record<string, string> = { PENDING: 'Waiting for review', APPROVED: 'Approved', REJECTED: 'Rejected', CANCELLED: 'Cancelled' };

function LeaveSection({ o }: { o: AvailabilityOverview }) {
  const [adding, setAdding] = useState(false);
  const [from, setFrom] = useState(''); const [to, setTo] = useState(''); const [reason, setReason] = useState('');
  const [shown, setShown] = useState(false); const [done, setDone] = useState('');
  const request = useRequestLeave();
  const cancel = useCancelLeave();
  const v = validateLeave(from, to, reason);
  const submit = async () => {
    setShown(true);
    if (!v.ok) return;
    try { await request.mutateAsync({ startDate: from, endDate: to, leaveReason: reason.trim() }); setAdding(false); setFrom(''); setTo(''); setReason(''); setShown(false); setDone('Leave request sent. It stays pending until it is reviewed.'); } catch { /* shown */ }
  };
  const leaves = [...o.leaveRequests].sort((a, b) => b.startDate.localeCompare(a.startDate));
  return (
    <Card title="Leave" action={!adding ? <Button variant="outline" onClick={() => { setDone(''); setAdding(true); }}><Plus className="size-4" aria-hidden /> Request leave</Button> : undefined}>
      <div className="space-y-3">
        {done && <Success>{done}</Success>}
        {adding && (
          <form noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }} aria-label="Request leave" className="space-y-3 rounded-xl border border-(--accent) p-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Labelled id="lv-from" label="First day" error={shown ? v.from : ''}><input id="lv-from" type="date" className={field} value={from} onChange={(e) => { setFrom(e.target.value); if (!to) setTo(e.target.value); }} /></Labelled>
              <Labelled id="lv-to" label="Last day" error={shown ? v.to : ''}><input id="lv-to" type="date" className={field} value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} /></Labelled>
            </div>
            <Labelled id="lv-reason" label="Reason" error={shown ? v.reason : ''}><textarea id="lv-reason" rows={2} maxLength={500} className={`${field} py-2`} value={reason} onChange={(e) => setReason(e.target.value)} /></Labelled>
            <Err text={request.isError ? message(request.error) : ''} />
            <div className="flex flex-wrap gap-2">
              <Button type="submit" variant="primary" busy={request.isPending}>{request.isPending ? 'Sending…' : 'Send request'}</Button>
              <Button type="button" variant="outline" disabled={request.isPending} onClick={() => { request.reset(); setAdding(false); setShown(false); }}>Cancel</Button>
            </div>
          </form>
        )}
        {!leaves.length && !adding && <EmptyState title="No leave requests">Leave you request here is reviewed by an administrator. Tutors cannot approve their own leave.</EmptyState>}
        <ul className="space-y-2">
          {leaves.map((l) => (
            <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 p-3">
              <div className="min-w-0">
                <p className="font-semibold">{dateOnly(l.startDate)} to {dateOnly(l.endDate)} <span className="ml-1 rounded bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">{LEAVE_LABEL[l.leaveStatus] ?? l.leaveStatus}</span></p>
                <p className="text-sm text-slate-600">{l.leaveReason}</p>
              </div>
              {l.leaveStatus === 'PENDING' && <Button variant="outline" busy={cancel.isPending && cancel.variables === l.id} aria-label={`Cancel leave request ${dateOnly(l.startDate)}`} onClick={() => void cancel.mutateAsync(l.id).then(() => setDone('Leave request cancelled.')).catch(() => undefined)}>Cancel request</Button>}
            </li>
          ))}
        </ul>
        <Err text={cancel.isError ? message(cancel.error) : ''} />
      </div>
    </Card>
  );
}

// ------------------------------------------------------------------ preferences

function PreferencesSection({ o, can }: { o: AvailabilityOverview; can: boolean }) {
  const saved = o.schedulingPreferences;
  const current: SchedulingPreferences = saved ?? DEFAULT_PREFERENCES;
  const enabled = o.sessionDurations.filter((x) => x.isEnabled).map((x) => x.durationMinutes);
  const [vals, setVals] = useState<Record<string, string>>(() => Object.fromEntries(PREF_FIELDS.map((f) => [f.key, String(current[f.key])])));
  // Until preferences are saved there is no scheduling zone of the tutor's own, so the device's zone is offered, not UTC.
  const [tz, setTz] = useState(saved ? saved.timezone : browserZone());
  const [durations, setDurations] = useState<number[]>(enabled);
  const [shown, setShown] = useState(false); const [done, setDone] = useState('');
  const save = useSavePreferences();
  const v = validatePreferences(vals, tz);
  const submit = async () => {
    setShown(true); setDone('');
    if (!v.ok) return;
    const body = preferenceBody(current, vals, tz, durations, o.sessionDurations);
    if (saved && !Object.keys(body).length) { setDone('Nothing has changed.'); return; }
    try {
      await save.mutateAsync(saved ? body : { ...Object.fromEntries(PREF_FIELDS.map((f) => [f.key, Number(vals[f.key])])), timezone: tz, sessionDurations: DURATION_CHOICES.map((m) => ({ durationMinutes: m, isEnabled: durations.includes(m) })) });
      setDone('Scheduling preferences saved.'); setShown(false);
    } catch { /* shown */ }
  };
  return (
    <Card title="Scheduling preferences">
      <form noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }} aria-label="Scheduling preferences" className="space-y-3">
        {!saved && <p className="text-sm text-slate-600">You have not saved preferences yet. The values shown are the platform defaults, not choices you made.</p>}
        <div className="grid gap-3 sm:grid-cols-2">
          {PREF_FIELDS.map((f) => (
            <Labelled key={f.key} id={`pf-${f.key}`} label={f.label} error={shown ? v.errors[f.key] : ''} hint={f.hint}>
              <input id={`pf-${f.key}`} inputMode="numeric" className={field} value={vals[f.key]} disabled={!can} onChange={(e) => setVals({ ...vals, [f.key]: e.target.value })} />
            </Labelled>
          ))}
          <Labelled id="pf-tz" label="Your scheduling time zone" error={shown ? v.errors.timezone : ''}><TimeZoneSelect id="pf-tz" value={tz} disabled={!can} onChange={setTz} /></Labelled>
        </div>
        <fieldset disabled={!can}>
          <legend className="text-sm font-semibold">Session lengths you offer</legend>
          <div className="mt-1 flex flex-wrap gap-3">
            {DURATION_CHOICES.map((m) => (
              <label key={m} className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" className="size-4" checked={durations.includes(m)} onChange={(e) => setDurations(e.target.checked ? [...durations, m] : durations.filter((x) => x !== m))} />{m} min</label>
            ))}
          </div>
        </fieldset>
        <Err text={save.isError ? message(save.error) : ''} />
        {done && <Success>{done}</Success>}
        {can && <Button type="submit" variant="primary" busy={save.isPending}>{save.isPending ? 'Saving…' : 'Save preferences'}</Button>}
      </form>
    </Card>
  );
}

// ------------------------------------------------------------------ upcoming slots

function UpcomingSlots({ tz, enabled }: { tz: string; enabled: boolean }) {
  const today = todayIn(tz);
  const s = useSlots(today, addDays(today, 13), tz, enabled);
  return (
    <Card title={`Open slots, next 14 days (${tz})`}>
      {!enabled ? <EmptyState title="No open slots">Add a weekly schedule to see the slots students could book.</EmptyState>
        : s.loading ? <LoadingState label="Loading slots" />
        : s.error ? <ErrorState message={s.error.message} onRetry={s.retry} />
        : !s.slots.length ? <EmptyState title="No open slots in the next 14 days">Your schedules, blocked time or leave leave nothing open in this period.</EmptyState>
        : (
          <ul className="grid gap-1 text-sm sm:grid-cols-2">
            {s.slots.map((x) => (
              <li key={x.startAtUtc} className="flex justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2">
                <span>{new Intl.DateTimeFormat(undefined, { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(x.startAtUtc))}</span>
                <span className="font-semibold">{formatTime(x.startAtUtc, tz)} – {formatTime(x.endAtUtc, tz, true)}</span>
              </li>
            ))}
          </ul>
        )}
    </Card>
  );
}
