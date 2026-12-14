import { addDays, breaksDayLimits, freeStarts, localDate, MINUTE, SlotLimits, startOfDay } from '../slots';

const at = (iso: string) => Date.parse(iso);
const span = (from: string, to: string) => ({ start: at(from), end: at(to) });
const LIMITS: SlotLimits = { bufferMinutes: 10, maximumSessionsPerDay: 8, maximumDailyTeachingMinutes: 480, maximumConsecutiveSessions: 3 };
const times = (starts: number[]) => starts.map((s) => new Date(s).toISOString().slice(11, 16));

const find = (extra: Partial<Parameters<typeof freeStarts>[0]> = {}) =>
  freeStarts({
    windows: [span('2026-06-15T09:00:00Z', '2026-06-15T12:00:00Z')], tutorBusy: [], studentBusy: [], durationMinutes: 60,
    earliest: 0, latest: at('2027-01-01T00:00:00Z'), timeZone: 'UTC', limits: LIMITS, ...extra,
  });

describe('time zones', () => {
  it('finds the calendar date and its first instant in a zone ahead of UTC', () => {
    expect(localDate(at('2026-06-14T19:00:00Z'), 'Asia/Kolkata')).toBe('2026-06-15');
    expect(new Date(startOfDay('2026-06-15', 'Asia/Kolkata')).toISOString()).toBe('2026-06-14T18:30:00.000Z');
  });

  it('follows the offset across a clock change', () => {
    expect(new Date(startOfDay('2026-03-08', 'America/New_York')).toISOString()).toBe('2026-03-08T05:00:00.000Z');
    expect(new Date(startOfDay('2026-03-09', 'America/New_York')).toISOString()).toBe('2026-03-09T04:00:00.000Z');
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01');
  });
});

describe('free start times', () => {
  it('steps through a window and never runs past its end', () => {
    expect(times(find())).toEqual(['09:00', '09:30', '10:00', '10:30', '11:00']);
  });

  it('keeps the buffer around the tutor’s classes, and excludes the student’s without one', () => {
    const busy = [span('2026-06-15T10:00:00Z', '2026-06-15T10:30:00Z')];
    expect(times(find({ tutorBusy: busy, durationMinutes: 30 }))).toEqual(['09:00', '11:00', '11:30']);
    expect(times(find({ studentBusy: busy, durationMinutes: 30 }))).toEqual(['09:00', '09:30', '10:30', '11:00', '11:30']);
  });

  it('respects the earliest and latest permitted times', () => {
    expect(times(find({ earliest: at('2026-06-15T10:00:00Z'), latest: at('2026-06-15T10:30:00Z') }))).toEqual(['10:00', '10:30']);
  });
});

describe('daily limits', () => {
  const candidate = span('2026-06-15T13:00:00Z', '2026-06-15T14:00:00Z');
  const earlier = [span('2026-06-15T09:00:00Z', '2026-06-15T10:00:00Z')];

  it('limits sessions and minutes per day', () => {
    expect(breaksDayLimits(candidate, earlier, 'UTC', { ...LIMITS, maximumSessionsPerDay: 1 })).toBe(true);
    expect(breaksDayLimits(candidate, earlier, 'UTC', { ...LIMITS, maximumDailyTeachingMinutes: 90 })).toBe(true);
    expect(breaksDayLimits(candidate, earlier, 'UTC', LIMITS)).toBe(false);
  });

  it('limits an unbroken run that includes the new session', () => {
    const run = [span('2026-06-15T10:50:00Z', '2026-06-15T11:50:00Z'), span('2026-06-15T12:00:00Z', '2026-06-15T12:50:00Z')];
    expect(breaksDayLimits(candidate, run, 'UTC', { ...LIMITS, maximumConsecutiveSessions: 2 })).toBe(true);
    expect(breaksDayLimits(span('2026-06-15T15:00:00Z', '2026-06-15T16:00:00Z'), run, 'UTC', { ...LIMITS, maximumConsecutiveSessions: 2 })).toBe(false);
  });

  it('counts the day in the tutor’s zone', () => {
    const lateEvening = [{ start: at('2026-06-14T19:00:00Z'), end: at('2026-06-14T19:00:00Z') + 60 * MINUTE }];
    expect(breaksDayLimits(candidate, lateEvening, 'Asia/Kolkata', { ...LIMITS, maximumSessionsPerDay: 1 })).toBe(true);
    expect(breaksDayLimits(candidate, lateEvening, 'UTC', { ...LIMITS, maximumSessionsPerDay: 1 })).toBe(false);
  });
});
