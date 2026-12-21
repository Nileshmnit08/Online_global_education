import { describe, expect, it } from 'vitest';
import type { Assignment, Examination, LearningCourse } from '@/lib/student';
import { attendancePercent, daysUntil, ringDash, RING_LENGTH, subjectHref, subjectRows, urgency, workItems } from '@/lib/studentDashboard';

const NOW = new Date(2026, 11, 21, 10, 0, 0); // local 21 Dec 2026, 10:00
const at = (days: number, hour = 12) => new Date(2026, 11, 21 + days, hour).toISOString();

const course = (id: string, completed: number, total: number): LearningCourse => ({
  courseId: id, courseName: id, shortDescription: null, totalRequiredLessons: total, completedLessons: completed, progressPercentage: 0, courseStatus: 'ACTIVE',
});
const assignment = (id: string, dueAt: string, status?: string): Assignment => ({
  id, courseId: 'c1', title: id, dueAt, latestSubmission: status ? { submissionStatus: status, submittedAt: dueAt, isLate: false, attemptNumber: 1 } : null,
});
const exam = (id: string, startAt: string, endAt: string, status = 'PUBLISHED'): Examination => ({ id, courseId: 'c1', title: id, durationMinutes: 30, startAt, endAt, status });

describe('subjectRows', () => {
  const subjectOf = (id: string) => ({ a: 'Mathematics', b: 'Mathematics', c: 'Science', d: null })[id as 'a'];
  it('adds lessons per subject and never invents a percentage', () => {
    const rows = subjectRows([course('a', 2, 4), course('b', 4, 4), course('c', 1, 10), course('d', 3, 3), course('e', 0, 0)], subjectOf);
    expect(rows.map((r) => [r.subject, r.completed, r.total, r.percentage])).toEqual([['Mathematics', 6, 8, 75], ['Science', 1, 10, 10]]);
  });
  it('caps completed lessons at the required total', () => {
    expect(subjectRows([course('c', 9, 4)], subjectOf)[0].percentage).toBe(100);
  });
  it('opens the course when a subject has one, the list otherwise', () => {
    const [maths, science] = subjectRows([course('a', 1, 2), course('b', 1, 2), course('c', 1, 2)], subjectOf);
    expect(subjectHref(maths)).toBe('/student/courses');
    expect(subjectHref(science)).toBe('/student/courses/c');
  });
  it('is empty with no courses', () => expect(subjectRows([], subjectOf)).toEqual([]));
});

describe('urgency', () => {
  it('counts calendar days, not 24 hour blocks', () => {
    expect(daysUntil(at(0, 23), NOW)).toBe(0);
    expect(daysUntil(at(1, 0), NOW)).toBe(1);
    expect(daysUntil(at(-1, 23), NOW)).toBe(-1);
  });
  it('says so in words', () => {
    expect(urgency(at(-1), NOW)).toEqual({ label: 'Overdue', urgent: true, overdue: true });
    expect(urgency(at(0), NOW).label).toBe('Due today');
    expect(urgency(at(1), NOW)).toMatchObject({ label: 'Due tomorrow', urgent: true });
    expect(urgency(at(3), NOW)).toEqual({ label: 'Due in 3 days', urgent: false, overdue: false });
    expect(urgency(at(1), NOW, 'Starts').label).toBe('Starts tomorrow');
  });
});

describe('workItems', () => {
  it('lists pending assignments and upcoming exams, soonest first, and leaves out finished work', () => {
    const items = workItems(
      [assignment('sent', at(1), 'SUBMITTED'), assignment('later', at(5)), assignment('late', at(-2))],
      [exam('soon', at(2), at(3)), exam('over', at(-3), at(-2)), exam('draft', at(1), at(2), 'DRAFT')],
      NOW,
    );
    expect(items.map((i) => i.title)).toEqual(['late', 'soon', 'later']);
    expect(items[0]).toMatchObject({ kind: 'Assignment', href: '/student/assignments/late', status: { label: 'Overdue' } });
    expect(items[1]).toMatchObject({ kind: 'Exam', href: '/student/examinations/soon' });
  });
  it('is empty when nothing is pending', () => expect(workItems([], [], NOW)).toEqual([]));
});

describe('attendance ring', () => {
  const tally = (over: object) => ({ present: 0, late: 0, excused: 0, absent: 0, totalSessions: 0, attendanceRate: null, ...over });
  it('has no percentage when nothing is marked, and never divides by zero', () => {
    expect(attendancePercent(tally({}))).toBeNull();
    expect(attendancePercent(tally({ totalSessions: 0, attendanceRate: 0 }))).toBeNull();
  });
  it('uses the attendance module\'s own rate', () => {
    expect(attendancePercent(tally({ totalSessions: 50, present: 46, absent: 4, attendanceRate: 92 }))).toBe(92);
    expect(attendancePercent(tally({ totalSessions: 4, absent: 4, attendanceRate: 0 }))).toBe(0);
  });
  it('draws a full ring at 100 and an empty arc at 0', () => {
    expect(ringDash(100)).toBe(`${RING_LENGTH.toFixed(2)} ${RING_LENGTH.toFixed(2)}`);
    expect(ringDash(0).startsWith('0.00')).toBe(true);
  });
});
