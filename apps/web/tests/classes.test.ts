import { describe, expect, it } from 'vitest';
import { addDays, addMonths, dateTimeRange, dayKey, dayLabel, durationOf, monthGrid, statusLabel } from '../src/lib/classes';
import { calendarFile, historyError } from '../src/lib/classes';

describe('class dates', () => {
  it('puts an instant on the calendar day of the viewer’s time zone', () => {
    const instant = '2026-12-31T20:00:00.000Z';
    expect(dayKey(instant, 'UTC')).toBe('2026-12-31');
    expect(dayKey(instant, 'Asia/Kolkata')).toBe('2027-01-01');
    expect(dayKey(instant, 'America/New_York')).toBe('2026-12-31');
  });

  it('shows start and end in the viewer’s zone', () => {
    const text = dateTimeRange('2026-12-15T03:30:00.000Z', '2026-12-15T04:30:00.000Z', 'Asia/Kolkata');
    expect(text).toContain('15 Dec 2026');
    expect(text).toContain('9:00 AM');
    expect(text).toContain('10:00 AM');
  });

  it('moves across month and year ends without shifting a date', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28');
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2027-01', -1)).toBe('2026-12');
    expect(dayLabel('2026-12-15')).toContain('15 Dec');
  });

  it('lays a month out in whole weeks, Sunday first', () => {
    const cells = monthGrid('2026-12'); // 1 December 2026 is a Tuesday
    expect(cells.length % 7).toBe(0);
    expect(cells.slice(0, 3)).toEqual([null, null, '2026-12-01']);
    expect(cells.filter(Boolean)).toHaveLength(31);
  });

  it('measures the length of a class in minutes', () => {
    expect(durationOf({ startAt: '2026-12-15T03:30:00.000Z', endAt: '2026-12-15T04:15:00.000Z' })).toBe(45);
  });
});

describe('class status', () => {
  const base = { status: 'SCHEDULED' as const, inProgress: false, awaitingReview: false };

  it('never shows a cancelled or completed class as anything else', () => {
    expect(statusLabel({ ...base, status: 'CANCELLED', inProgress: true })).toBe('Cancelled');
    expect(statusLabel({ ...base, status: 'COMPLETED', awaitingReview: true })).toBe('Completed');
  });

  it('tells a running or unmarked class apart from a scheduled one', () => {
    expect(statusLabel(base)).toBe('Scheduled');
    expect(statusLabel({ ...base, inProgress: true })).toBe('In progress');
    expect(statusLabel({ ...base, awaitingReview: true })).toBe('Not yet marked');
  });
});

describe('calendar file and history errors', () => {
  it('escapes text, uses UTC and leaves the meeting link out', () => {
    const file = calendarFile({ id: 'c1', title: 'Algebra; part 1, intro', courseTitle: 'Maths', startAt: '2026-12-16T10:30:00.000Z', endAt: '2026-12-16T11:30:00.000Z', meetingUrl: 'https://meet.example.test/x' } as never, new Date('2026-12-14T00:00:00Z'));
    expect(file).toContain('DTSTART:20261216T103000Z\r\nDTEND:20261216T113000Z');
    expect(file).toContain('SUMMARY:Algebra\\; part 1\\, intro');
    expect(file).not.toContain('meet.example');
  });
  it('separates unavailable from other failures', () => {
    expect(historyError({ status: 503 })).toBe('Class history is temporarily unavailable.');
    expect(historyError({ status: 500 })).toBe('Unable to load class history. Please try again.');
  });
});
