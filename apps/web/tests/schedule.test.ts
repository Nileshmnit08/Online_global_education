import { describe, expect, it } from 'vitest';
import {
  addDays, buildEntries, canConfigure, entriesOnDay, exceptionInstants, exceptionOverlaps, localTimeIssue, preferenceBody, ruleBody, ruleOverlap, shiftAnchor, validateException, validateLeave,
  validatePreferences, validateRule, validateWindows, viewRange, wallClock, zonedToUtc, DEFAULT_PREFERENCES, type AvailabilityRule, type RuleDraft,
} from '@/lib/schedule';

const iso = (ms: number) => new Date(ms).toISOString();

describe('time zone conversion', () => {
  it('converts wall-clock time to the right instant', () => {
    expect(iso(zonedToUtc('2026-12-10', '09:00', 'Asia/Kolkata'))).toBe('2026-12-10T03:30:00.000Z');
    expect(iso(zonedToUtc('2026-12-10', '09:00', 'America/New_York'))).toBe('2026-12-10T14:00:00.000Z');
  });
  it('keeps the same wall-clock hour across daylight saving, moving the instant', () => {
    expect(iso(zonedToUtc('2026-03-01', '09:00', 'America/New_York'))).toBe('2026-03-01T14:00:00.000Z');
    expect(iso(zonedToUtc('2026-03-30', '09:00', 'America/New_York'))).toBe('2026-03-30T13:00:00.000Z');
  });
  it('round-trips through wallClock', () => {
    const ms = zonedToUtc('2026-07-04', '18:45', 'Europe/London');
    expect(wallClock(ms, 'Europe/London')).toEqual({ date: '2026-07-04', time: '18:45' });
  });
  it('flags a skipped and a repeated clock time', () => {
    expect(localTimeIssue('2026-03-08', '02:30', 'America/New_York')).toBe('GAP');
    expect(localTimeIssue('2026-11-01', '01:30', 'America/New_York')).toBe('AMBIGUOUS');
    expect(localTimeIssue('2026-06-01', '10:00', 'America/New_York')).toBeNull();
  });
});

describe('calendar ranges', () => {
  it('builds whole weeks for a month, starting Sunday', () => {
    const r = viewRange('month', '2026-12-12');
    expect(r.days[0]).toBe('2026-11-29');
    expect(r.days.length % 7).toBe(0);
    expect(r.days).toContain('2026-12-31');
  });
  it('week and day', () => {
    expect(viewRange('week', '2026-12-12')).toMatchObject({ from: '2026-12-06', to: '2026-12-12' });
    expect(viewRange('day', '2026-12-12').days).toEqual(['2026-12-12']);
  });
  it('navigates', () => {
    expect(shiftAnchor('month', '2026-12-31', 1)).toBe('2027-01-01');
    expect(shiftAnchor('week', '2026-12-12', -1)).toBe('2026-12-05');
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01');
  });
  it('places entries on days of the display zone', () => {
    const entries = buildEntries([{ startAtUtc: '2026-12-10T22:00:00Z', endAtUtc: '2026-12-10T23:00:00Z', tutorTimezone: 'UTC', source: 'RECURRING_RULE', courseId: null }], [], []);
    expect(entriesOnDay(entries, '2026-12-10', 'UTC')).toHaveLength(1);
    expect(entriesOnDay(entries, '2026-12-11', 'Asia/Kolkata')).toHaveLength(1);
    expect(entriesOnDay(entries, '2026-12-10', 'Asia/Kolkata')).toHaveLength(0);
  });
  it('shows leave by date and ignores cancelled leave', () => {
    const e = buildEntries([], [], [
      { id: 'a', startDate: '2026-12-10', endDate: '2026-12-11', leaveReason: 'x', leaveStatus: 'APPROVED', reviewNotes: null },
      { id: 'b', startDate: '2026-12-10', endDate: '2026-12-11', leaveReason: 'x', leaveStatus: 'CANCELLED', reviewNotes: null },
    ]);
    expect(e).toHaveLength(1);
    expect(entriesOnDay(e, '2026-12-11', 'Asia/Kolkata')).toHaveLength(1);
    expect(entriesOnDay(e, '2026-12-12', 'UTC')).toHaveLength(0);
  });
});

describe('validation', () => {
  it('rejects invalid ranges and overlaps in a window list', () => {
    const v = validateWindows([{ weekday: 1, startTime: '10:00', endTime: '09:00' }, { weekday: 2, startTime: '09:00', endTime: '10:00' }, { weekday: 2, startTime: '09:30', endTime: '11:00' }], 480);
    expect(v.rows[0]).toMatch(/after the start/);
    expect(v.rows[1]).toBe('');
    expect(v.rows[2]).toMatch(/Overlaps another Tuesday/);
    const w = validateWindows([{ weekday: 2, startTime: '09:00', endTime: '10:00' }, { weekday: 2, startTime: '09:30', endTime: '11:00' }], 480);
    expect(w.rows[1]).toMatch(/Overlaps/);
  });
  it('allows back-to-back windows and different days', () => {
    const v = validateWindows([{ weekday: 2, startTime: '09:00', endTime: '10:00' }, { weekday: 2, startTime: '10:00', endTime: '11:00' }, { weekday: 3, startTime: '09:00', endTime: '10:00' }], 480);
    expect(v.rows.every((m) => !m)).toBe(true);
    expect(v.general).toBe('');
  });
  it('enforces the daily limit and needs a window', () => {
    expect(validateWindows([{ weekday: 1, startTime: '06:00', endTime: '15:00' }], 480).general).toMatch(/limit is 480/);
    expect(validateWindows([], 480).general).toMatch(/at least one/);
  });
  const draft: RuleDraft = { name: 'Mornings', timezone: 'Asia/Kolkata', from: '2026-12-01', until: '', windows: [{ weekday: 1, startTime: '09:00', endTime: '12:00' }] };
  it('validates a rule', () => {
    expect(validateRule(draft, 480, true).ok).toBe(true);
    expect(validateRule({ ...draft, name: ' ' }, 480, true).name).toMatch(/name/);
    expect(validateRule({ ...draft, timezone: 'Mars/Base' }, 480, true).timezone).toMatch(/time zone/);
    expect(validateRule({ ...draft, until: '2026-11-01' }, 480, true).until).toMatch(/on or after/);
  });
  it('sends the first day only when creating', () => {
    expect(ruleBody(draft, true)).toMatchObject({ effectiveFrom: '2026-12-01', recurrenceType: 'WEEKLY' });
    expect(ruleBody(draft, false)).not.toHaveProperty('effectiveFrom');
  });
  it('validates exceptions', () => {
    const base = { type: 'BLOCKED_TIME' as const, timezone: 'UTC', startDate: '2026-12-10', startTime: '09:00', endDate: '2026-12-10', endTime: '08:00', reason: '' };
    expect(validateException(base).time).toMatch(/after the start/);
    expect(validateException({ ...base, endTime: '10:00' }).ok).toBe(true);
    expect(validateException({ ...base, startDate: '' }).startDate).toMatch(/start date/);
    expect(validateException({ ...base, timezone: 'UTC', startDate: '2026-03-08', endDate: '2026-03-08', endTime: '10:00' }).ok).toBe(true);
    expect(validateException({ ...base, timezone: 'America/New_York', startDate: '2026-03-08', startTime: '02:30', endDate: '2026-03-08', endTime: '04:00' }).time).toMatch(/does not exist/);
  });
  it('sends exceptions as UTC instants', () => {
    const i = exceptionInstants({ type: 'BLOCKED_TIME', timezone: 'Asia/Kolkata', startDate: '2026-12-10', startTime: '09:00', endDate: '2026-12-10', endTime: '10:00', reason: '' });
    expect(i).toEqual({ startAt: '2026-12-10T03:30:00.000Z', endAt: '2026-12-10T04:30:00.000Z' });
  });
  it('validates leave and preferences', () => {
    expect(validateLeave('2026-12-10', '2026-12-09', 'x').to).toMatch(/on or after/);
    expect(validateLeave('2026-12-10', '2026-12-10', ' ').reason).toMatch(/why/);
    expect(validateLeave('2026-12-10', '2026-12-10', 'trip').ok).toBe(true);
    const vals = Object.fromEntries(Object.entries(DEFAULT_PREFERENCES).filter(([k]) => k !== 'timezone').map(([k, v]) => [k, String(v)]));
    expect(validatePreferences(vals, 'UTC').ok).toBe(true);
    expect(validatePreferences({ ...vals, bufferMinutes: '500' }, 'UTC').errors.bufferMinutes).toMatch(/0 to 120/);
    expect(validatePreferences({ ...vals, bufferMinutes: 'abc' }, 'UTC').ok).toBe(false);
  });
  it('sends only changed preferences', () => {
    const vals = Object.fromEntries(Object.entries(DEFAULT_PREFERENCES).filter(([k]) => k !== 'timezone').map(([k, v]) => [k, String(v)]));
    expect(preferenceBody(DEFAULT_PREFERENCES, { ...vals, bufferMinutes: '15' }, 'UTC', [], [])).toEqual({ bufferMinutes: 15 });
  });
});

describe('conflicts', () => {
  const rule: AvailabilityRule = { id: 'r1', ruleName: 'Existing', recurrenceType: 'WEEKLY', effectiveFrom: '2026-12-01', effectiveUntil: null, timezone: 'Asia/Kolkata', ruleStatus: 'ACTIVE', windows: [{ weekday: 1, startTime: '09:00:00', endTime: '12:00:00' }] };
  const mk = (over: Partial<RuleDraft>): RuleDraft => ({ name: 'n', timezone: 'Asia/Kolkata', from: '2026-12-01', until: '', windows: [{ weekday: 1, startTime: '11:00', endTime: '13:00' }], ...over });
  it('finds a cross-schedule overlap', () => {
    expect(ruleOverlap(mk({}), [rule])?.rule).toBe('Existing');
  });
  it('compares real instants across zones', () => {
    // 09:00-12:00 IST is 03:30-06:30 UTC, which is 22:30-01:30 the day before in New York
    expect(ruleOverlap(mk({ timezone: 'UTC', windows: [{ weekday: 1, startTime: '04:00', endTime: '05:00' }] }), [rule])).not.toBeNull();
    expect(ruleOverlap(mk({ timezone: 'UTC', windows: [{ weekday: 1, startTime: '09:00', endTime: '10:00' }] }), [rule])).toBeNull();
  });
  it('ignores inactive schedules, itself, other days and other dates', () => {
    expect(ruleOverlap(mk({}), [{ ...rule, ruleStatus: 'INACTIVE' }])).toBeNull();
    expect(ruleOverlap(mk({}), [rule], 'r1')).toBeNull();
    expect(ruleOverlap(mk({ windows: [{ weekday: 2, startTime: '11:00', endTime: '13:00' }] }), [rule])).toBeNull();
    expect(ruleOverlap(mk({ from: '2025-01-01', until: '2025-06-01' }), [rule])).toBeNull();
  });
  it('warns about overlapping exceptions and approved leave', () => {
    const d = { type: 'BLOCKED_TIME' as const, timezone: 'UTC', startDate: '2026-12-10', startTime: '09:00', endDate: '2026-12-10', endTime: '11:00', reason: '' };
    const ex = [{ id: 'e1', exceptionType: 'HOLIDAY' as const, startAt: '2026-12-10T10:00:00Z', endAt: '2026-12-10T12:00:00Z', timezone: 'UTC', reason: null }];
    expect(exceptionOverlaps(d, ex, [])).toHaveLength(1);
    expect(exceptionOverlaps(d, ex, [], 'e1')).toHaveLength(0);
    expect(exceptionOverlaps({ ...d, type: 'EXTRA_AVAILABILITY' }, ex, [])).toHaveLength(0);
    expect(exceptionOverlaps(d, [], [{ id: 'l', startDate: '2026-12-10', endDate: '2026-12-10', leaveReason: 'x', leaveStatus: 'APPROVED', reviewNotes: null }])).toHaveLength(1);
  });
  it('only approved tutors may configure', () => {
    expect(canConfigure({ verificationStatus: 'APPROVED' })).toBe(true);
    expect(canConfigure({ verificationStatus: 'DRAFT' })).toBe(false);
    expect(canConfigure(undefined)).toBe(false);
  });
});
