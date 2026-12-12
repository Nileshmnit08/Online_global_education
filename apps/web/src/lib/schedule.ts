// Pure scheduling rules for the tutor portal. The API has availability, exceptions, leave and preferences
// but NO class or session records, so nothing here fabricates a class. Time handling follows the API:
// instants travel as UTC ISO strings, recurring windows are wall-clock times in a named IANA zone.

export interface AvailabilityWindow { id?: string; weekday: number; startTime: string; endTime: string; courseId?: string | null; subjectId?: string | null }
export interface AvailabilityRule {
  id: string; ruleName: string; recurrenceType: string; effectiveFrom: string; effectiveUntil: string | null; timezone: string;
  ruleStatus: 'ACTIVE' | 'INACTIVE' | 'ARCHIVED'; windows: AvailabilityWindow[];
}
export const EXCEPTION_TYPES = ['EXTRA_AVAILABILITY', 'BLOCKED_TIME', 'HOLIDAY', 'PERSONAL_LEAVE'] as const;
export type ExceptionType = (typeof EXCEPTION_TYPES)[number];
export const EXCEPTION_LABEL: Record<string, string> = { EXTRA_AVAILABILITY: 'Extra availability', BLOCKED_TIME: 'Blocked time', HOLIDAY: 'Holiday', PERSONAL_LEAVE: 'Personal leave' };
export interface AvailabilityException { id: string; exceptionType: ExceptionType; startAt: string; endAt: string; timezone: string; reason: string | null }
export interface LeaveRequest { id: string; startDate: string; endDate: string; leaveReason: string; leaveStatus: 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED'; reviewNotes: string | null }
export interface SchedulingPreferences {
  minimumNoticeMinutes: number; maximumBookingDays: number; bufferMinutes: number; maximumSessionsPerDay: number;
  maximumDailyTeachingMinutes: number; maximumConsecutiveSessions: number; timezone: string;
}
export interface DurationPreference { durationMinutes: number; isEnabled: boolean }
export interface AvailabilityOverview {
  tutorId: string; verificationStatus: string; rules: AvailabilityRule[]; exceptions: AvailabilityException[]; leaveRequests: LeaveRequest[];
  schedulingPreferences: SchedulingPreferences | null; sessionDurations: DurationPreference[];
}
export interface Slot { startAtUtc: string; endAtUtc: string; tutorTimezone: string; source: 'RECURRING_RULE' | 'EXTRA_AVAILABILITY'; courseId: string | null }

/** The API's own defaults when a tutor has saved no preferences (schema defaults). */
export const DEFAULT_PREFERENCES: SchedulingPreferences = {
  minimumNoticeMinutes: 120, maximumBookingDays: 60, bufferMinutes: 10, maximumSessionsPerDay: 8, maximumDailyTeachingMinutes: 480, maximumConsecutiveSessions: 3, timezone: 'UTC',
};
export const DURATION_CHOICES = [30, 45, 60, 90, 120];
export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const canConfigure = (o: Pick<AvailabilityOverview, 'verificationStatus'> | undefined) => o?.verificationStatus === 'APPROVED';

// ------------------------------------------------------------------ time zones

const pad = (n: number) => String(n).padStart(2, '0');
const fmtParts = (ms: number, tz: string) => {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(ms));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return { y: get('year'), mo: get('month'), d: get('day'), h: get('hour') % 24, mi: get('minute'), s: get('second') };
};
/** The wall-clock date and time an instant has in a zone. */
export function wallClock(iso: string | number, tz: string): { date: string; time: string } {
  const p = fmtParts(typeof iso === 'number' ? iso : Date.parse(iso), tz);
  return { date: `${p.y}-${pad(p.mo)}-${pad(p.d)}`, time: `${pad(p.h)}:${pad(p.mi)}` };
}
/**
 * The instant at which the clocks of a zone show this date and time. Mirrors the API's own conversion and is
 * DST-safe: for a time that does not exist (spring forward) or occurs twice (fall back) it returns one instant,
 * and `localTimeIssue` tells the person.
 */
export function zonedToUtc(date: string, time: string, tz: string): number {
  const [y, mo, d] = date.split('-').map(Number);
  const [h, mi] = time.split(':').map(Number);
  const naive = Date.UTC(y, mo - 1, d, h, mi, 0);
  const offsetAt = (ms: number) => { const p = fmtParts(ms, tz); return Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi, p.s) - ms; };
  let guess = naive - offsetAt(naive);
  guess = naive - offsetAt(guess); // a second pass settles the offset when the first guess sat across a transition
  return guess;
}
export type LocalTimeIssue = 'GAP' | 'AMBIGUOUS' | null;
/** Whether a wall-clock time is skipped or repeated by a daylight-saving change in that zone. */
export function localTimeIssue(date: string, time: string, tz: string): LocalTimeIssue {
  const ms = zonedToUtc(date, time, tz);
  const back = wallClock(ms, tz);
  if (back.date !== date || back.time !== time) return 'GAP';
  const HOUR = 3600_000;
  const other = [ms - HOUR, ms + HOUR].find((c) => { const w = wallClock(c, tz); return w.date === date && w.time === time; });
  return other === undefined ? null : 'AMBIGUOUS';
}
export const issueMessage = (i: LocalTimeIssue) => (i === 'GAP' ? 'That clock time does not exist on this date in this time zone (clocks move forward). Choose another time.' : i === 'AMBIGUOUS' ? 'That clock time happens twice on this date in this time zone (clocks move back). The earlier one is used.' : '');

export function formatTime(iso: string | number, tz: string, withZone = false) {
  return new Intl.DateTimeFormat(undefined, { timeZone: tz, hour: 'numeric', minute: '2-digit', ...(withZone ? { timeZoneName: 'short' } : {}) }).format(new Date(iso));
}
export function formatDateTime(iso: string | number, tz: string) {
  return new Intl.DateTimeFormat(undefined, { timeZone: tz, dateStyle: 'medium', timeStyle: 'short', }).format(new Date(iso)) + ` (${zoneName(iso, tz)})`;
}
export function zoneName(iso: string | number, tz: string) {
  return new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'short' }).formatToParts(new Date(iso)).find((p) => p.type === 'timeZoneName')?.value ?? tz;
}
export const browserZone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; } };
/** Zone shown on screen: the tutor's saved scheduling zone when there is one, otherwise the device's. */
export const displayZone = (prefs: SchedulingPreferences | null | undefined) => prefs?.timezone && prefs.timezone !== 'UTC' ? prefs.timezone : (prefs?.timezone === 'UTC' ? 'UTC' : browserZone());
export const isZone = (tz: string) => { try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return !!tz; } catch { return false; } };

// ------------------------------------------------------------------ dates

export const dateOnly = (iso: string) => iso.slice(0, 10);
export const addDays = (date: string, n: number) => { const d = new Date(`${date}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const weekdayOf = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();
export type CalendarView = 'month' | 'week' | 'day';
const startOfWeek = (date: string) => addDays(date, -weekdayOf(date)); // weeks start on Sunday, as the API numbers weekdays
export function viewRange(view: CalendarView, anchor: string): { from: string; to: string; days: string[] } {
  let from: string; let to: string;
  if (view === 'day') { from = to = anchor; }
  else if (view === 'week') { from = startOfWeek(anchor); to = addDays(from, 6); }
  else {
    const first = `${anchor.slice(0, 8)}01`;
    const next = new Date(`${first}T00:00:00Z`); next.setUTCMonth(next.getUTCMonth() + 1);
    const last = addDays(next.toISOString().slice(0, 10), -1);
    from = startOfWeek(first); to = addDays(startOfWeek(last), 6);
  }
  const days: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) days.push(d);
  return { from, to, days };
}
export function shiftAnchor(view: CalendarView, anchor: string, dir: -1 | 1): string {
  if (view === 'day') return addDays(anchor, dir);
  if (view === 'week') return addDays(anchor, 7 * dir);
  const d = new Date(`${anchor.slice(0, 8)}01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + dir);
  return d.toISOString().slice(0, 10);
}
export const todayIn = (tz: string, now = Date.now()) => wallClock(now, tz).date;

// ------------------------------------------------------------------ calendar entries

export type EntryKind = 'AVAILABLE' | 'EXTRA' | 'BLOCKED' | 'LEAVE_APPROVED' | 'LEAVE_PENDING';
export interface CalendarEntry { id: string; kind: EntryKind; startMs: number; endMs: number; label: string; allDay?: boolean }
export const KIND_LABEL: Record<EntryKind, string> = { AVAILABLE: 'Available', EXTRA: 'Extra availability', BLOCKED: 'Blocked', LEAVE_APPROVED: 'Leave (approved)', LEAVE_PENDING: 'Leave (pending)' };

export function buildEntries(slots: Slot[], exceptions: AvailabilityException[], leaves: LeaveRequest[]): CalendarEntry[] {
  const out: CalendarEntry[] = slots.map((s, i) => ({
    id: `s${i}`, kind: s.source === 'EXTRA_AVAILABILITY' ? 'EXTRA' : 'AVAILABLE', startMs: Date.parse(s.startAtUtc), endMs: Date.parse(s.endAtUtc), label: s.source === 'EXTRA_AVAILABILITY' ? 'Extra availability' : 'Available',
  }));
  for (const e of exceptions) {
    if (e.exceptionType === 'EXTRA_AVAILABILITY') continue; // already in the slots
    out.push({ id: `e${e.id}`, kind: 'BLOCKED', startMs: Date.parse(e.startAt), endMs: Date.parse(e.endAt), label: e.reason ? `${EXCEPTION_LABEL[e.exceptionType]}: ${e.reason}` : EXCEPTION_LABEL[e.exceptionType] });
  }
  for (const l of leaves) {
    if (l.leaveStatus !== 'APPROVED' && l.leaveStatus !== 'PENDING') continue;
    out.push({ id: `l${l.id}`, kind: l.leaveStatus === 'APPROVED' ? 'LEAVE_APPROVED' : 'LEAVE_PENDING', startMs: Date.parse(`${dateOnly(l.startDate)}T00:00:00Z`), endMs: Date.parse(`${dateOnly(l.endDate)}T23:59:59Z`), label: 'Leave', allDay: true });
  }
  return out.sort((a, b) => a.startMs - b.startMs);
}
/** An entry as it falls on one calendar day of the display zone. Leave is a whole-date range and is matched by date, not by instant. */
export function entriesOnDay(entries: CalendarEntry[], date: string, tz: string): (CalendarEntry & { from: number; to: number })[] {
  const start = zonedToUtc(date, '00:00', tz);
  const end = zonedToUtc(addDays(date, 1), '00:00', tz);
  return entries.flatMap((e) => {
    if (e.allDay) {
      const s = new Date(e.startMs).toISOString().slice(0, 10); const f = new Date(e.endMs).toISOString().slice(0, 10);
      return date >= s && date <= f ? [{ ...e, from: start, to: end }] : [];
    }
    return e.startMs < end && e.endMs > start ? [{ ...e, from: Math.max(e.startMs, start), to: Math.min(e.endMs, end) }] : [];
  });
}

// ------------------------------------------------------------------ form rules (advisory: the API re-checks)

export const toMinutes = (hhmm: string) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
export interface WindowDraft { weekday: number; startTime: string; endTime: string }

/** One message per row that is wrong, matching the API's own checks (range, same-weekday overlap, daily limit). */
export function validateWindows(rows: WindowDraft[], maxDailyMinutes: number): { rows: string[]; general: string } {
  const messages: string[] = rows.map((r) => {
    if (!HHMM.test(r.startTime) || !HHMM.test(r.endTime)) return 'Enter a start and an end time.';
    if (toMinutes(r.endTime) <= toMinutes(r.startTime)) return 'The end time must be after the start time.';
    return '';
  });
  rows.forEach((a, i) => rows.forEach((b, j) => {
    if (j <= i || messages[i] || messages[j] || a.weekday !== b.weekday) return;
    if (toMinutes(a.startTime) < toMinutes(b.endTime) && toMinutes(a.endTime) > toMinutes(b.startTime)) messages[j] = `Overlaps another ${WEEKDAYS[a.weekday]} window.`;
  }));
  let general = '';
  if (!rows.length) general = 'Add at least one weekly time window.';
  else if (!messages.some(Boolean)) {
    for (let day = 0; day < 7; day++) {
      const total = rows.filter((r) => r.weekday === day).reduce((n, r) => n + toMinutes(r.endTime) - toMinutes(r.startTime), 0);
      if (total > maxDailyMinutes) { general = `${WEEKDAYS[day]} has ${total} minutes of availability; the limit is ${maxDailyMinutes} minutes a day (change it under scheduling preferences).`; break; }
    }
  }
  return { rows: messages, general };
}

export interface RuleDraft { name: string; timezone: string; from: string; until: string; windows: WindowDraft[] }
export function validateRule(d: RuleDraft, maxDaily: number, creating: boolean): { name: string; timezone: string; from: string; until: string; windows: { rows: string[]; general: string }; ok: boolean } {
  const name = d.name.trim() ? (d.name.trim().length > 160 ? 'Use at most 160 characters.' : '') : 'Enter a name for this schedule.';
  const timezone = isZone(d.timezone) ? '' : 'Choose a time zone from the list.';
  const from = creating && !/^\d{4}-\d{2}-\d{2}$/.test(d.from) ? 'Choose the first day this schedule applies.' : '';
  const until = d.until && !/^\d{4}-\d{2}-\d{2}$/.test(d.until) ? 'Enter a valid date.' : d.until && d.from && d.until < d.from ? 'The last day must be on or after the first day.' : '';
  const windows = validateWindows(d.windows, maxDaily);
  return { name, timezone, from, until, windows, ok: !name && !timezone && !from && !until && !windows.general && !windows.rows.some(Boolean) };
}

/**
 * Another active schedule that already offers a time the new one would offer again. The API checks overlap only
 * inside one request, so this is the only guard against duplicates across schedules. Compared as real instants.
 */
export function ruleOverlap(draft: RuleDraft, others: AvailabilityRule[], ignoreId?: string): { rule: string; date: string; weekday: number } | null {
  const until = draft.until || addDays(draft.from, 366);
  for (const other of others) {
    if (other.id === ignoreId || other.ruleStatus !== 'ACTIVE') continue;
    const oFrom = dateOnly(other.effectiveFrom);
    const oUntil = other.effectiveUntil ? dateOnly(other.effectiveUntil) : addDays(draft.from, 366);
    const lo = draft.from > oFrom ? draft.from : oFrom;
    const hi = (until < oUntil ? until : oUntil);
    for (let day = lo; day <= hi; day = addDays(day, 1)) {
      const wd = weekdayOf(day);
      for (const a of draft.windows.filter((w) => w.weekday === wd)) {
        for (const b of other.windows.filter((w) => w.weekday === wd)) {
          const a0 = zonedToUtc(day, a.startTime, draft.timezone); const a1 = zonedToUtc(day, a.endTime, draft.timezone);
          const b0 = zonedToUtc(day, b.startTime, other.timezone); const b1 = zonedToUtc(day, b.endTime, other.timezone);
          if (a0 < b1 && a1 > b0) return { rule: other.ruleName, date: day, weekday: wd };
        }
      }
    }
  }
  return null;
}

export interface ExceptionDraft { type: ExceptionType; timezone: string; startDate: string; startTime: string; endDate: string; endTime: string; reason: string }
export const emptyException = (tz: string): ExceptionDraft => ({ type: 'BLOCKED_TIME', timezone: tz, startDate: '', startTime: '09:00', endDate: '', endTime: '10:00', reason: '' });
export function exceptionInstants(d: ExceptionDraft): { startAt: string; endAt: string } | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(d.endDate) || !HHMM.test(d.startTime) || !HHMM.test(d.endTime) || !isZone(d.timezone)) return null;
  return { startAt: new Date(zonedToUtc(d.startDate, d.startTime, d.timezone)).toISOString(), endAt: new Date(zonedToUtc(d.endDate, d.endTime, d.timezone)).toISOString() };
}
export function validateException(d: ExceptionDraft): { startDate: string; endDate: string; timezone: string; reason: string; time: string; ok: boolean } {
  const timezone = isZone(d.timezone) ? '' : 'Choose a time zone from the list.';
  const startDate = d.startDate ? '' : 'Choose the start date.';
  const endDate = d.endDate ? '' : 'Choose the end date.';
  const reason = d.reason.length > 500 ? 'Use at most 500 characters.' : '';
  let time = '';
  if (!startDate && !endDate && !timezone) {
    const i = exceptionInstants(d);
    if (!i) time = 'Enter valid start and end times.';
    else if (Date.parse(i.endAt) <= Date.parse(i.startAt)) time = 'The end must be after the start.';
    else if (localTimeIssue(d.startDate, d.startTime, d.timezone) === 'GAP' || localTimeIssue(d.endDate, d.endTime, d.timezone) === 'GAP') time = issueMessage('GAP');
  }
  return { startDate, endDate, timezone, reason, time, ok: !startDate && !endDate && !timezone && !reason && !time };
}
/** Existing periods that a new or edited exception overlaps. Advisory: the API accepts overlaps. */
export function exceptionOverlaps(d: ExceptionDraft, existing: AvailabilityException[], leaves: LeaveRequest[], ignoreId?: string): string[] {
  const i = exceptionInstants(d);
  if (!i) return [];
  const a0 = Date.parse(i.startAt); const a1 = Date.parse(i.endAt);
  const found: string[] = [];
  for (const e of existing) {
    if (e.id === ignoreId) continue;
    if ((e.exceptionType === 'EXTRA_AVAILABILITY') !== (d.type === 'EXTRA_AVAILABILITY')) continue;
    if (a0 < Date.parse(e.endAt) && a1 > Date.parse(e.startAt)) found.push(`${EXCEPTION_LABEL[e.exceptionType]} ${formatDateTime(e.startAt, e.timezone)} to ${formatTime(e.endAt, e.timezone, true)}`);
  }
  if (d.type !== 'EXTRA_AVAILABILITY') {
    for (const l of leaves) {
      if (l.leaveStatus !== 'APPROVED') continue;
      if (a0 <= Date.parse(`${dateOnly(l.endDate)}T23:59:59Z`) && a1 >= Date.parse(`${dateOnly(l.startDate)}T00:00:00Z`)) found.push(`Approved leave ${dateOnly(l.startDate)} to ${dateOnly(l.endDate)}`);
    }
  }
  return found;
}

export function validateLeave(from: string, to: string, reason: string): { from: string; to: string; reason: string; ok: boolean } {
  const f = from ? '' : 'Choose the first day of leave.';
  const t = !to ? 'Choose the last day of leave.' : from && to < from ? 'The last day must be on or after the first day.' : '';
  const r = !reason.trim() ? 'Say why you need leave.' : reason.trim().length > 500 ? 'Use at most 500 characters.' : '';
  return { from: f, to: t, reason: r, ok: !f && !t && !r };
}

const INT = (v: string, min: number, max: number, label: string) => (!/^\d+$/.test(v.trim()) ? `${label}: enter a whole number.` : Number(v) < min || Number(v) > max ? `${label}: enter a number from ${min} to ${max}.` : '');
export const PREF_FIELDS: { key: keyof Omit<SchedulingPreferences, 'timezone'>; label: string; min: number; max: number; hint: string }[] = [
  { key: 'minimumNoticeMinutes', label: 'Minimum notice (minutes)', min: 0, max: 10080, hint: 'How far ahead a booking must be made.' },
  { key: 'maximumBookingDays', label: 'Booking window (days)', min: 1, max: 365, hint: 'How far into the future students can book.' },
  { key: 'bufferMinutes', label: 'Buffer between sessions (minutes)', min: 0, max: 120, hint: 'Rest time kept between two sessions.' },
  { key: 'maximumSessionsPerDay', label: 'Most sessions in a day', min: 1, max: 24, hint: '' },
  { key: 'maximumDailyTeachingMinutes', label: 'Most teaching minutes in a day', min: 30, max: 1440, hint: 'Also limits the availability you can offer in one day.' },
  { key: 'maximumConsecutiveSessions', label: 'Most sessions in a row', min: 1, max: 12, hint: '' },
];
export function validatePreferences(v: Record<string, string>, tz: string): { errors: Record<string, string>; ok: boolean } {
  const errors: Record<string, string> = {};
  for (const f of PREF_FIELDS) { const m = INT(v[f.key] ?? '', f.min, f.max, f.label); if (m) errors[f.key] = m; }
  if (!isZone(tz)) errors.timezone = 'Choose a time zone from the list.';
  return { errors, ok: !Object.keys(errors).length };
}
/** Only what changed, so the PUT never rewrites values the tutor did not touch. */
export function preferenceBody(current: SchedulingPreferences, v: Record<string, string>, tz: string, durations: number[], currentDurations: DurationPreference[]) {
  const body: Record<string, unknown> = {};
  for (const f of PREF_FIELDS) if (Number(v[f.key]) !== current[f.key]) body[f.key] = Number(v[f.key]);
  if (tz !== current.timezone) body.timezone = tz;
  const before = currentDurations.filter((d) => d.isEnabled).map((d) => d.durationMinutes).sort((a, b) => a - b).join(',');
  const after = [...durations].sort((a, b) => a - b).join(',');
  if (before !== after) body.sessionDurations = DURATION_CHOICES.concat(durations.filter((d) => !DURATION_CHOICES.includes(d))).map((m) => ({ durationMinutes: m, isEnabled: durations.includes(m) }));
  return body;
}

export const ruleBody = (d: RuleDraft, creating: boolean) => ({
  ruleName: d.name.trim(), timezone: d.timezone,
  ...(creating ? { effectiveFrom: d.from, recurrenceType: 'WEEKLY' as const } : {}),
  ...(d.until ? { effectiveUntil: d.until } : {}),
  windows: d.windows.map((w) => ({ weekday: w.weekday, startTime: w.startTime, endTime: w.endTime })),
});
