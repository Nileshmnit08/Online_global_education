import { describe, expect, it } from 'vitest';
import {
  activeEnrolments, assignmentStatus, examStatus, lessonProgress, pendingAssignments,
  recentActivity, subjectProgress, upcomingExams, type Assignment, type Examination, type LearningCourse,
} from '@/lib/student';

const now = new Date('2026-06-15T12:00:00Z');
const past = '2026-06-01T00:00:00Z';
const future = '2026-07-01T00:00:00Z';

const assignment = (id: string, dueAt: string, status?: string): Assignment => ({
  id, courseId: 'c1', title: id, dueAt,
  latestSubmission: status ? { submissionStatus: status, submittedAt: null, isLate: false } : null,
});
const exam = (id: string, startAt: string, endAt: string, status = 'PUBLISHED'): Examination => ({
  id, courseId: null, title: id, durationMinutes: 60, startAt, endAt, status,
});
const course = (completedLessons: number, totalRequiredLessons: number) =>
  ({ completedLessons, totalRequiredLessons }) as LearningCourse;

describe('assignment status', () => {
  it.each([
    [undefined, future, 'Not Submitted'],
    [undefined, past, 'Overdue'],
    ['IN_PROGRESS', future, 'Draft'],
    ['IN_PROGRESS', past, 'Overdue'],
    ['RETURNED_FOR_REVISION', future, 'Revision Required'],
    ['SUBMITTED', past, 'Submitted'],
    ['LATE_SUBMITTED', past, 'Submitted late'],
    ['UNDER_REVIEW', past, 'Under Review'],
    ['EVALUATED', past, 'Evaluated'],
    ['SOMETHING_NEW', past, 'SOMETHING_NEW'],
  ])('%s due %s is %s', (status, dueAt, label) => {
    expect(assignmentStatus(assignment('a', dueAt, status), now).label).toBe(label);
  });
  it('counts only unsubmitted work as pending, earliest first', () => {
    const list = [assignment('later', future), assignment('done', past, 'SUBMITTED'), assignment('late', past), assignment('graded', past, 'EVALUATED')];
    expect(pendingAssignments(list).map((a) => a.id)).toEqual(['late', 'later']);
  });
});

describe('examinations', () => {
  it('lists only scheduled examinations that have not ended', () => {
    const list = [
      exam('ended', past, past),
      exam('draft', future, future, 'DRAFT'),
      exam('cancelled', future, future, 'CANCELLED'),
      exam('later', future, future, 'SCHEDULED'),
      exam('open', past, future, 'LIVE'),
    ];
    expect(upcomingExams(list, now).map((e) => e.id)).toEqual(['open', 'later']);
  });
  it('labels by time window', () => {
    expect(examStatus(exam('a', future, future), now).label).toBe('Scheduled');
    expect(examStatus(exam('a', past, future), now).label).toBe('Open now');
    expect(examStatus(exam('a', past, past), now).label).toBe('Closed');
  });
});

describe('progress', () => {
  it('weights courses by their number of lessons', () => {
    // A plain average of the two percentages would say 50.
    expect(lessonProgress([course(2, 2), course(0, 18)])).toEqual({ completed: 2, total: 20, percentage: 10 });
  });
  it('is unknown when there is nothing to measure', () => {
    expect(lessonProgress([])).toBeNull();
    expect(lessonProgress([course(0, 0)])).toBeNull();
  });
  it('never counts more lessons than required', () => {
    expect(lessonProgress([course(5, 2)])?.percentage).toBe(100);
  });
  it('counts only active enrolments', () => {
    const list = ['ACTIVE', 'ENROLLED', 'COMPLETED', 'PENDING', 'CANCELLED'].map((status) => ({ id: status, courseId: 'c', status, createdAt: past }));
    expect(activeEnrolments(list).map((e) => e.status)).toEqual(['ACTIVE', 'ENROLLED']);
  });
});

describe('recent activity', () => {
  it('merges real timestamps newest first and drops heartbeats', () => {
    const items = recentActivity(
      {
        lessons: [
          { id: '1', courseId: 'c1', eventType: 'LESSON_COMPLETED', occurredAt: '2026-06-03T00:00:00Z' },
          { id: '2', courseId: 'c1', eventType: 'LESSON_HEARTBEAT', occurredAt: '2026-06-09T00:00:00Z' },
        ],
        planner: [{ id: '3', eventTitle: 'Studied', occurredAt: '2026-06-01T00:00:00Z' }],
        assignments: [{ ...assignment('Essay', past), latestSubmission: { submissionStatus: 'EVALUATED', submittedAt: '2026-06-02T00:00:00Z', isLate: false, evaluations: [{ publishedAt: '2026-06-05T00:00:00Z' }] } }],
        enrolments: [{ id: '4', courseId: 'c1', status: 'ACTIVE', createdAt: '2026-05-01T00:00:00Z' }],
      },
      () => 'Algebra',
    );
    expect(items.map((i) => i.title)).toEqual([
      '“Essay” was evaluated', 'Completed a lesson in Algebra', 'Submitted “Essay”', 'Studied', 'Enrolled in Algebra',
    ]);
  });
});

describe('subject progress', () => {
  it('adds lesson counts per subject and skips what cannot be measured', () => {
    const list = [
      { ...course(2, 2), courseId: 'a' },
      { ...course(0, 6), courseId: 'b' },
      { ...course(0, 0), courseId: 'c' },
      { ...course(1, 1), courseId: 'd' },
    ];
    const subjects: Record<string, string | null> = { a: 'Maths', b: 'Maths', c: 'Art', d: null };
    expect(subjectProgress(list, (id) => subjects[id])).toEqual([{ subject: 'Maths', completed: 2, total: 8 }]);
  });
});
