import { describe, expect, it } from 'vitest';
import type { ClassItem } from '@/lib/classes';
import {
  CARD_IDS, DEFAULT_OPEN, commsRecipientsPath, figureText, fillStudent, readCardPrefs, statesAmount, thisWeek, todoItems, writeCardPrefs,
} from '@/lib/tutorDashboard';

const store = (initial: Record<string, string> = {}) => {
  const m = new Map(Object.entries(initial));
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
};

describe('collapsible card preferences', () => {
  it('starts with every detail card collapsed', () => {
    expect(CARD_IDS).toHaveLength(7);
    expect(Object.values(DEFAULT_OPEN).every((v) => v === false)).toBe(true);
    expect(readCardPrefs('u1', store())).toEqual(DEFAULT_OPEN);
  });
  it('remembers each card on its own, per user', () => {
    const s = store();
    writeCardPrefs('u1', s, { ...DEFAULT_OPEN, courses: true, calendar: true });
    expect(readCardPrefs('u1', s)).toMatchObject({ courses: true, calendar: true, students: false });
    expect(readCardPrefs('u2', s)).toEqual(DEFAULT_OPEN);
  });
  it('ignores corrupt, unknown or mistyped stored values', () => {
    expect(readCardPrefs('u1', store({ 'tutor-dashboard:cards:u1': '{not json' }))).toEqual(DEFAULT_OPEN);
    expect(readCardPrefs('u1', store({ 'tutor-dashboard:cards:u1': '[1,2]' }))).toEqual(DEFAULT_OPEN);
    expect(readCardPrefs('u1', store({ 'tutor-dashboard:cards:u1': '{"courses":"yes","students":true,"bogus":true}' }))).toEqual({ ...DEFAULT_OPEN, students: true });
  });
  it('does not fail without storage, a user, or room to write', () => {
    expect(readCardPrefs(undefined, store())).toEqual(DEFAULT_OPEN);
    expect(readCardPrefs('u1', null)).toEqual(DEFAULT_OPEN);
    expect(() => writeCardPrefs('u1', null, DEFAULT_OPEN)).not.toThrow();
    expect(() => writeCardPrefs('u1', { setItem: () => { throw new Error('quota'); } }, DEFAULT_OPEN)).not.toThrow();
  });
});

const cls = (startIn: number, minutes = 60, status: ClassItem['status'] = 'SCHEDULED', now = 1_000_000_000_000) =>
  ({ id: `c${startIn}`, status, startAt: new Date(now + startIn * 3_600_000).toISOString(), endAt: new Date(now + startIn * 3_600_000 + minutes * 60_000).toISOString() }) as ClassItem;

describe('this week', () => {
  const now = 1_000_000_000_000;
  it('keeps classes from now to seven days ahead, soonest first, and drops finished and cancelled ones', () => {
    const items = [cls(48, 60, 'SCHEDULED', now), cls(-3, 60, 'SCHEDULED', now), cls(-0.5, 60, 'SCHEDULED', now), cls(24 * 8, 60, 'SCHEDULED', now), cls(2, 60, 'CANCELLED', now), cls(1, 60, 'SCHEDULED', now)];
    expect(thisWeek(items, now).map((c) => c.id)).toEqual(['c-0.5', 'c1', 'c48']);
  });
});

describe('to-do list', () => {
  it('lists only what needs doing and never shows zero or unknown counts', () => {
    expect(todoItems({ pendingEvaluations: 0, classesToReview: null, classesToday: 0, unread: null })).toEqual([]);
    const items = todoItems({ pendingEvaluations: 3, classesToReview: 1, classesToday: 2, unread: 4 });
    expect(items.map((i) => i.key)).toEqual(['evaluations', 'review', 'today', 'unread']);
    expect(items.every((i) => i.href.startsWith('/tutor/'))).toBe(true);
  });
});

describe('figures', () => {
  it('tells zero, loading and failure apart', () => {
    expect(figureText({ loading: false, failed: false }, 0)).toBe('0');
    expect(figureText({ loading: true, failed: false }, undefined)).toBe('…');
    expect(figureText({ loading: false, failed: true }, 0)).toBe('—');
  });
});

describe('communication helpers', () => {
  it('fills in the student name the way the server does, and never invents one', () => {
    expect(fillStudent('Hello {student}, {student}!', 'Asha Rao')).toBe('Hello Asha Rao, Asha Rao!');
    expect(fillStudent('About {student}', null)).toBe('About your child');
  });
  it('spots a stated fee amount', () => {
    for (const t of ['Pay ₹5000', 'Please pay $ 20', 'due 200 USD', 'owes 3000 rupees']) expect(statesAmount(t)).toBe(true);
    for (const t of ['A friendly fee reminder for Asha', 'Class 10 batch 2 fee', 'Room 204']) expect(statesAmount(t)).toBe(false);
  });
  it('builds a stable recipients path', () => {
    expect(commsRecipientsPath('  asha ', 2)).toBe('/tutors/me/communications/recipients?page=2&pageSize=10&q=asha');
    expect(commsRecipientsPath('', 1)).toBe('/tutors/me/communications/recipients?page=1&pageSize=10');
  });
});
