import { describe, expect, it } from 'vitest';
import {
  activityByDay, assignmentFact, assignmentStats, courseRows, courseSummary, insights, mean, NO_FILTERS, ratio,
  releasedPercentage, resolvePeriod, subjectRows, type Filters, type SubjectRow,
} from '@/lib/analytics';
import type { Assignment, CourseEnrolment, LearningCourse, LearningEvent } from '@/lib/student';

// Controlled fixtures. Every expected value below was worked out by hand from these records.
const NOW = new Date('2026-06-15T12:00:00Z');
const course = (courseId: string, total: number, done: number, status: string): LearningCourse => ({
  courseId, courseName: `Course ${courseId}`, shortDescription: null, totalRequiredLessons: total, completedLessons: done, progressPercentage: 0, courseStatus: status,
});
const COURSES = [course('A', 10, 4, 'IN_PROGRESS'), course('B', 5, 5, 'COMPLETED'), course('C', 0, 0, 'NOT_STARTED'), course('D', 4, 6, 'IN_PROGRESS')];
const enrol = (courseId: string, status: string): CourseEnrolment => ({ id: `e-${courseId}`, courseId, status, createdAt: '2026-01-01T12:00:00Z' });
const ENROLMENTS = [enrol('A', 'ACTIVE'), enrol('B', 'COMPLETED'), enrol('C', 'IN_PROGRESS'), enrol('D', 'COMPLETED')];
const SUBJECT: Record<string, string> = { A: 'Maths', B: 'Maths', C: 'Biology', D: 'Chemistry' };
const subjectOf = (id: string) => SUBJECT[id];

const asg = (id: string, courseId: string, dueAt: string, latest: Assignment['latestSubmission']): Assignment => ({ id, courseId, title: `Task ${id}`, dueAt, latestSubmission: latest });
const sub = (submittedAt: string | null, status: string, isLate: boolean, evaluations?: NonNullable<Assignment['latestSubmission']>['evaluations']) => ({ submissionStatus: status, submittedAt, isLate, evaluations });
const ASSIGNMENTS: Assignment[] = [
  asg('a1', 'A', '2026-06-01T12:00:00Z', sub('2026-05-30T12:00:00Z', 'EVALUATED', false, [{ publishedAt: '2026-06-02T12:00:00Z', percentage: 80 }])),
  asg('a2', 'A', '2026-06-05T12:00:00Z', sub('2026-06-07T12:00:00Z', 'EVALUATED', true, [{ publishedAt: '2026-06-09T12:00:00Z', marksObtained: 15, maximumMarks: 20 }])),
  asg('a3', 'B', '2026-06-10T12:00:00Z', sub(null, 'IN_PROGRESS', false)), // draft
  asg('a4', 'B', '2026-06-30T12:00:00Z', null),
  asg('a5', 'A', '2026-05-20T12:00:00Z', sub('2026-05-19T12:00:00Z', 'UNDER_REVIEW', false, [{ publishedAt: null, percentage: 10 }])), // mark not released
  asg('a6', 'A', '2026-05-25T12:00:00Z', sub('2026-05-24T12:00:00Z', 'EVALUATED', false, [{ publishedAt: '2026-05-26T12:00:00Z' }])), // released without marks
];
const stats = (f: Partial<Filters> = {}) => {
  const filters = { ...NO_FILTERS, ...f };
  return assignmentStats(ASSIGNMENTS, filters, resolvePeriod(filters, NOW), subjectOf, NOW);
};

describe('division and averages', () => {
  it('returns null rather than dividing by zero, and rounds to one decimal', () => {
    expect(ratio(1, 0)).toBeNull();
    expect(ratio(0, 5)).toBe(0);
    expect(ratio(1, 3)).toBe(33.3);
    expect(mean([])).toBeNull();
    expect(mean([80, 75])).toBe(77.5);
  });
});

describe('course progress', () => {
  it('weights overall progress by required lessons and caps a course at its total', () => {
    // A 4 + B 5 + C 0 + D min(6,4)=4 → 13 of 19 → 68.4% → 68
    expect(courseSummary(COURSES, ENROLMENTS).overall).toEqual({ completed: 13, total: 19, percentage: 68 });
  });
  it('counts active enrolments and distinct completed courses', () => {
    const s = courseSummary(COURSES, ENROLMENTS);
    expect(s.active).toBe(2); // A ACTIVE, C IN_PROGRESS
    expect(s.completedCourses).toBe(2); // B (enrolment and progress, counted once) and D
    expect(s.enrolled).toBe(4);
  });
  it('has no overall figure when no course has required lessons', () => {
    expect(courseSummary([course('C', 0, 0, 'NOT_STARTED')], []).overall).toBeNull();
  });
  it('builds course rows with pending lessons and no percentage for an empty course', () => {
    const rows = courseRows(COURSES);
    expect(rows.map((r) => [r.completed, r.pending, r.percentage])).toEqual([[4, 6, 40], [5, 0, 100], [0, 0, null], [4, 0, 100]]);
  });
});

describe('assignment statistics', () => {
  it('counts submissions, drafts, pending, overdue and evaluated correctly', () => {
    const s = stats();
    expect(s.total).toBe(6);
    expect(s.submitted).toBe(4); // a1 a2 a5 a6; the draft a3 is not a submission
    expect(s.pending).toBe(2);
    expect(s.overdue).toBe(1); // a3: no submission, due 10 June; a4 is due later
    expect(s.evaluated).toBe(3); // a1 a2 a6; a5's mark is not released
  });
  it('averages released marks only and never treats a missing mark as zero', () => {
    expect(stats().averagePercentage).toBe(77.5); // (80 + 75) / 2, not (80+75+0+0)/4
    expect(releasedPercentage(ASSIGNMENTS[4])).toBeNull(); // unreleased
    expect(releasedPercentage(ASSIGNMENTS[5])).toBeNull(); // released, no marks
    expect(releasedPercentage(ASSIGNMENTS[1])).toBe(75); // from 15 / 20
  });
  it('splits on-time from late by the platform’s own late flag', () => {
    const s = stats();
    expect([s.onTime, s.late]).toEqual([3, 1]);
  });
  it('builds the marks distribution and the monthly submission trend', () => {
    const s = stats();
    expect(s.distribution.map((d) => d.count)).toEqual([0, 0, 1, 1]); // 75 in 60–79, 80 in 80–100
    expect(s.trend.map((t) => t.count)).toEqual([3, 1]); // May: a1 a5 a6; June: a2
  });
  it('treats a draft as neither submitted nor evaluated', () => {
    const f = assignmentFact(ASSIGNMENTS[2], NOW);
    expect([f.submitted, f.evaluated, f.overdue, f.percentage]).toEqual([false, false, true, null]);
  });
  it('counts a resubmitted assignment once, by its latest submission', () => {
    const one = asg('r', 'A', '2026-06-01T12:00:00Z', { submissionStatus: 'RESUBMITTED', submittedAt: '2026-06-02T12:00:00Z', isLate: true, attemptNumber: 2, evaluations: [] });
    const s = assignmentStats([one], NO_FILTERS, resolvePeriod(NO_FILTERS), subjectOf, NOW);
    expect([s.total, s.submitted, s.late]).toEqual([1, 1, 1]);
  });
  it('handles an empty list', () => {
    const s = assignmentStats([], NO_FILTERS, resolvePeriod(NO_FILTERS), subjectOf, NOW);
    expect([s.total, s.averagePercentage, s.trend.length]).toEqual([0, null, 0]);
  });
});

describe('filters', () => {
  it('filters by course', () => {
    const s = stats({ courseId: 'A' });
    expect([s.total, s.submitted, s.averagePercentage]).toEqual([4, 4, 77.5]);
  });
  it('filters by subject through the course’s subject', () => {
    expect(stats({ subject: 'Maths' }).total).toBe(6);
    expect(stats({ subject: 'Biology' }).total).toBe(0);
  });
  it('filters by a date range on the due date', () => {
    const s = stats({ range: 'custom', from: '2026-06-01', to: '2026-06-30' }); // a1 a2 a3 a4
    expect([s.total, s.submitted, s.pending, s.averagePercentage]).toEqual([4, 2, 2, 77.5]);
    expect(s.trend.map((t) => t.count)).toEqual([1]); // only a2 was handed in inside the window (7 June)
  });
  it('resolves presets relative to today and rejects invalid ranges', () => {
    const p = resolvePeriod({ ...NO_FILTERS, range: '30' }, NOW);
    expect(p.from?.getDate()).toBe(17); // 30 days ending 15 June start on 17 May
    expect(resolvePeriod({ ...NO_FILTERS, range: 'custom', from: '2026-06-30', to: '2026-06-01' }, NOW).error).toMatch(/after/);
    expect(resolvePeriod({ ...NO_FILTERS, range: 'custom', from: '2026-02-31', to: '' }, NOW).error).toMatch(/valid/);
    expect(resolvePeriod({ ...NO_FILTERS, range: 'custom', from: '', to: '' }, NOW).error).toBeTruthy();
    expect(resolvePeriod(NO_FILTERS, NOW)).toEqual({ from: null, to: null, error: null });
  });
});

describe('subject aggregation', () => {
  const rows = subjectRows(COURSES, ASSIGNMENTS, subjectOf, NO_FILTERS, resolvePeriod(NO_FILTERS));
  const by = (s: string) => rows.find((r) => r.subject === s)!;
  it('adds lessons per subject and keeps marks separate', () => {
    expect([by('Maths').courses, by('Maths').lessonsCompleted, by('Maths').lessonsTotal, by('Maths').progress]).toEqual([2, 9, 15, 60]);
    expect([by('Maths').assignmentAverage, by('Maths').assignmentsMarked]).toEqual([77.5, 2]);
  });
  it('shows no progress or average where there is nothing to calculate', () => {
    expect([by('Biology').progress, by('Biology').assignmentAverage]).toEqual([null, null]);
    expect(by('Chemistry').progress).toBe(100);
  });
});

describe('learning activity', () => {
  const ev = (id: string, type: string, at: string, courseId = 'A'): LearningEvent => ({ id, courseId, eventType: type, occurredAt: at });
  const events = [ev('1', 'LESSON_COMPLETED', '2026-06-10T12:00:00Z'), ev('2', 'LESSON_COMPLETED', '2026-06-10T12:30:00Z'), ev('3', 'LESSON_STARTED', '2026-06-11T12:00:00Z'), ev('4', 'LESSON_COMPLETED', '2026-06-12T12:00:00Z', 'B')];
  it('counts completed lessons and submissions by day, ignoring starts', () => {
    const days = activityByDay(events, ASSIGNMENTS, NO_FILTERS, resolvePeriod(NO_FILTERS), subjectOf);
    expect(days.reduce((s, d) => s + d.lessonsCompleted, 0)).toBe(3);
    expect(days.reduce((s, d) => s + d.assignmentsSubmitted, 0)).toBe(4);
    expect(days.length).toBe(6); // 10 and 12 June, 30 May, 7 June, 19 and 24 May
  });
  it('applies the course filter and the period', () => {
    const f = { ...NO_FILTERS, courseId: 'B' };
    expect(activityByDay(events, ASSIGNMENTS, f, resolvePeriod(f), subjectOf).reduce((s, d) => s + d.lessonsCompleted, 0)).toBe(1);
    const g = { ...NO_FILTERS, range: 'custom' as const, from: '2026-06-11', to: '2026-06-13' };
    expect(activityByDay(events, ASSIGNMENTS, g, resolvePeriod(g), subjectOf).length).toBe(1);
  });
});

describe('insights', () => {
  const none = { total: 0, submitted: 0, pending: 0, evaluated: 0, overdue: 0, averagePercentage: null, onTime: 0, late: 0, distribution: [], trend: [] };
  const sRow = (subject: string, avg: number | null, marked: number): SubjectRow => ({ subject, courses: 1, lessonsCompleted: 0, lessonsTotal: 0, progress: null, assignmentAverage: avg, assignmentsMarked: marked });
  it('explains lessons left and overdue work with the figures behind them', () => {
    const out = insights({ courses: courseRows(COURSES), assignments: stats(), subjects: [] });
    expect(out.map((i) => i.id)).toEqual(['lessons', 'overdue']);
    expect(out[0].text).toContain('Course A has 6 required lessons left');
    expect(out[0].basis).toContain('4 of 10');
  });
  it('compares subjects only with enough marked work and a real gap', () => {
    const gap = insights({ courses: [], assignments: none, subjects: [sRow('Physics', 55, 3), sRow('Maths', 80, 2)] });
    expect(gap.find((i) => i.id === 'subjects')?.text).toBe('Your released assignment marks in Physics are lower than in Maths.');
    // one marked assignment is not enough to compare Physics (no subject insight), though Maths is strong on its own
    expect(insights({ courses: [], assignments: none, subjects: [sRow('Physics', 55, 1), sRow('Maths', 80, 2)] }).map((i) => i.id)).toEqual(['strong']);
    expect(insights({ courses: [], assignments: none, subjects: [sRow('Physics', 70, 3), sRow('Maths', 75, 3)] }).some((i) => i.id === 'subjects')).toBe(false);
  });
  it('says nothing without data', () => {
    expect(insights({ courses: [], assignments: none, subjects: [] })).toEqual([]);
  });
});
