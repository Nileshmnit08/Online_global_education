import { describe, expect, it } from 'vitest';
import { enrolmentLabel, openEnrolment, type CourseEnrolment } from '../src/lib/student';

const record = (id: string, status: string, courseId = 'c1'): CourseEnrolment => ({ id, courseId, status, createdAt: '2026-01-01T00:00:00Z' });

describe('course enrolment records', () => {
  it('labels every lifecycle status and passes unknown ones through', () => {
    expect(['PENDING', 'ACTIVE', 'COMPLETED', 'DROPPED'].map((s) => enrolmentLabel(s).label)).toEqual(['Pending approval', 'Active', 'Completed', 'Cancelled']);
    expect(enrolmentLabel('ARCHIVED')).toEqual({ label: 'ARCHIVED', tone: 'neutral' });
  });

  it('finds the record holding the place, ignoring cancelled ones and other courses', () => {
    const list = [record('a', 'DROPPED'), record('b', 'ACTIVE', 'c2'), record('c', 'COMPLETED')];
    expect(openEnrolment(list, 'c1')?.id).toBe('c');
    expect(openEnrolment([record('a', 'DROPPED')], 'c1')).toBeUndefined();
  });
});
