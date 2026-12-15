import { describe, expect, it } from 'vitest';
import {
  countAssignments,
  gradeText,
  recentlyGraded,
  recentlySubmitted,
  selectParentAssignments,
  upcomingDeadlines,
  type ParentAssignment,
  type ParentAssignmentStatus,
} from '../src/lib/parentAssignments';

const NOW = new Date('2026-06-15T12:00:00Z');

const item = (title: string, status: ParentAssignmentStatus, dueAt: string, extra: Partial<ParentAssignment> = {}): ParentAssignment => ({
  studentId: 's1', studentName: 'Asha', assignmentId: title, title, courseId: 'c1', courseName: 'Physics',
  moduleTitle: null, lessonTitle: null, assignedAt: '2026-06-01T00:00:00Z', dueAt, status, isLate: false,
  submittedAt: null, grade: null, feedback: null, ...extra,
});

const list = [
  item('soon', 'NOT_STARTED', '2026-06-17T00:00:00Z'),
  item('later', 'IN_PROGRESS', '2026-07-30T00:00:00Z'),
  item('missed', 'OVERDUE', '2026-06-10T00:00:00Z'),
  item('redo', 'REVISION_REQUIRED', '2026-06-20T00:00:00Z', { submittedAt: '2026-06-05T00:00:00Z' }),
  item('handed', 'SUBMITTED', '2026-06-18T00:00:00Z', { submittedAt: '2026-06-12T00:00:00Z' }),
  item('marking', 'UNDER_REVIEW', '2026-06-09T00:00:00Z', { submittedAt: '2026-06-08T00:00:00Z' }),
  item('done', 'GRADED', '2026-06-05T00:00:00Z', {
    courseName: 'Biology', submittedAt: '2026-06-04T00:00:00Z',
    grade: { marksObtained: 17, maximumMarks: 20, percentage: 85, releasedAt: '2026-06-06T00:00:00Z' },
  }),
];
const titles = (items: ParentAssignment[]) => items.map((a) => a.title);
const all = { search: '', status: 'ANY' as const, due: 'ANY' as const };

describe('parent assignment figures', () => {
  it('splits every assignment into pending, submitted or graded, with overdue inside pending', () => {
    const n = countAssignments(list);
    expect(n).toEqual({ total: 7, pending: 4, submitted: 2, graded: 1, overdue: 1 });
    expect(n.pending + n.submitted + n.graded).toBe(n.total);
    expect(countAssignments([])).toEqual({ total: 0, pending: 0, submitted: 0, graded: 0, overdue: 0 });
  });

  it('searches title and course, and filters by status and due date', () => {
    expect(titles(selectParentAssignments(list, { ...all, search: 'bio' }, NOW))).toEqual(['done']);
    expect(titles(selectParentAssignments(list, { ...all, status: 'OVERDUE' }, NOW))).toEqual(['missed']);
    expect(titles(selectParentAssignments(list, { ...all, due: 'NEXT_7_DAYS' }, NOW))).toEqual(['soon', 'redo', 'handed']);
    expect(titles(selectParentAssignments(list, { ...all, due: 'PAST' }, NOW))).toEqual(['missed', 'marking', 'done']);
  });

  it('shows a grade only when one was released', () => {
    expect(gradeText(list[6])).toBe('17/20 (85%)');
    expect(gradeText(list[4])).toBeNull();
  });

  it('picks the dashboard lists from the same records', () => {
    expect(titles(upcomingDeadlines(list, NOW))).toEqual(['soon', 'redo', 'later']);
    expect(titles(recentlySubmitted(list, 2))).toEqual(['handed', 'marking']);
    expect(titles(recentlyGraded(list))).toEqual(['done']);
  });
});
