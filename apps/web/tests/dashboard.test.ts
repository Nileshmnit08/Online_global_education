import { describe, expect, it } from 'vitest';
import { enrolledCourseCount, lastCompletedLesson, recentlyOpened, type LearningCourse, type LearningEvent } from '../src/lib/student';

const course = (courseId: string, lastAccessedAt: string | null): LearningCourse => ({
  courseId, courseName: courseId, shortDescription: null, totalRequiredLessons: 2, completedLessons: 0, progressPercentage: 0, courseStatus: 'NOT_STARTED', lastAccessedAt,
});
const event = (id: string, courseId: string, eventType: string, occurredAt: string): LearningEvent => ({ id, courseId, lessonId: `lesson-${id}`, eventType, occurredAt });
const record = (courseId: string, status: string) => ({ id: `${courseId}-${status}`, courseId, status, createdAt: '2026-01-01' });

describe('dashboard figures', () => {
  it('counts each course held once, without cancelled or pending ones', () => {
    expect(enrolledCourseCount([record('a', 'ACTIVE'), record('a', 'DROPPED'), record('b', 'COMPLETED'), record('c', 'DROPPED'), record('d', 'PENDING')])).toBe(2);
  });

  it('lists the most recently opened courses and leaves unopened ones out', () => {
    const list = [course('old', '2026-01-01'), course('never', null), course('new', '2026-03-01'), course('mid', '2026-02-01')];
    expect(recentlyOpened(list).map((c) => c.courseId)).toEqual(['new', 'mid']);
  });

  it('takes the latest completion from courses still open to the student', () => {
    const events = [
      event('1', 'a', 'LESSON_COMPLETED', '2026-01-01'),
      event('2', 'gone', 'LESSON_COMPLETED', '2026-04-01'),
      event('3', 'a', 'LESSON_STARTED', '2026-03-01'),
      event('4', 'a', 'LESSON_COMPLETED', '2026-02-01'),
    ];
    expect(lastCompletedLesson(events, [course('a', null)])?.id).toBe('4');
    expect(lastCompletedLesson(events, [])).toBeUndefined();
  });
});
