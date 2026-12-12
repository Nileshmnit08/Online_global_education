import { describe, expect, it } from 'vitest';
import {
  activityEvents, categoryName, distinct, evaluatedRows, filterCourses, filterStudents, isVerified, pendingRows,
  studentLabel, studentRows, submissionRows, verificationLabel, type CourseRow, type Learner, type TutorAssignment, type TutorSubmission,
} from '../src/lib/tutor';

const A = (id: string, title = id): TutorAssignment => ({ id, courseId: 'c1', title, status: 'PUBLISHED', dueAt: null, maximumMarks: 10 });
const S = (id: string, status: string, over: Partial<TutorSubmission> = {}): TutorSubmission => ({ id, assignmentId: 'a1', studentId: 'abcdef12-0000', attemptNumber: 1, submissionStatus: status, submittedAt: '2026-06-01T10:00:00Z', isLate: false, evaluations: [], ...over });
const rows = () => submissionRows([A('a1', 'Linear'), A('a2', 'Quadratics')], new Map([
  ['a1', [S('s1', 'SUBMITTED'), S('s2', 'IN_PROGRESS', { submittedAt: null }), S('s3', 'EVALUATED', { evaluations: [{ evaluatedAt: '2026-06-05T10:00:00Z' }] })]],
  ['a2', [S('s4', 'LATE_SUBMITTED', { submittedAt: '2026-05-30T10:00:00Z', isLate: true }), S('s5', 'RESUBMITTED', { submittedAt: '2026-06-03T10:00:00Z' })]],
]));

describe('submissions', () => {
  it('counts only states the backend can evaluate as pending, oldest first, never drafts or evaluated', () => {
    expect(pendingRows(rows()).map((r) => r.submission.id)).toEqual(['s4', 's1', 's5']);
  });
  it('lists evaluated ones separately', () => expect(evaluatedRows(rows()).map((r) => r.submission.id)).toEqual(['s3']));
  it('a missing submissions list for an assignment gives no rows, not an error', () => {
    expect(submissionRows([A('a9')], new Map())).toEqual([]);
  });
  it('builds activity only from real records: submissions with a date and evaluations', () => {
    const e = activityEvents(rows());
    expect(e.map((x) => x.key)).toEqual(['s3-e0', 's5-s', 's1-s', 's3-s', 's4-s']);
    expect(e.some((x) => x.key.startsWith('s2'))).toBe(false); // drafts are not activity
    expect(e[0]).toMatchObject({ kind: 'EVALUATED', at: '2026-06-05T10:00:00Z' });
    expect(e.filter((x) => x.kind === 'SUBMITTED')).toHaveLength(4);
  });
  it('respects the limit', () => expect(activityEvents(rows(), 2)).toHaveLength(2));
});

describe('courses', () => {
  const c = (id: string, name: string | null, subject: string, status: string, n: number | null): CourseRow => ({ courseId: id, detail: name ? { id, courseName: name, shortDescription: null, subjectName: subject, educationLevelName: null, difficultyLevel: null, status } : null, learnerCount: n });
  const list = [c('1', 'Algebra', 'Maths', 'PUBLISHED', 3), c('2', 'Biology', 'Science', 'DRAFT', 9), c('3', null, '', '', null)];
  const base = { q: '', subject: '', status: '', sort: 'name' as const };
  it('searches by title, filters by subject and status', () => {
    expect(filterCourses(list, { ...base, q: 'alg' }).map((r) => r.courseId)).toEqual(['1']);
    expect(filterCourses(list, { ...base, subject: 'Science' }).map((r) => r.courseId)).toEqual(['2']);
    expect(filterCourses(list, { ...base, status: 'PUBLISHED' }).map((r) => r.courseId)).toEqual(['1']);
  });
  it('sorts by name or by student count, unknown counts last', () => {
    expect(filterCourses(list, base).map((r) => r.courseId)).toEqual(['3', '1', '2']);
    expect(filterCourses(list, { ...base, sort: 'students' }).map((r) => r.courseId)).toEqual(['2', '1', '3']);
  });
  it('distinct drops blanks and sorts', () => expect(distinct(['b', null, 'a', '', 'b'])).toEqual(['a', 'b']));
});

describe('students', () => {
  const l = (id: string, sufficient = true): Learner => ({ studentId: id, hasSufficientData: sufficient, overallPerformanceScore: 55, overallCategory: 'ON_TRACK', courseCompletionPercentage: 10, totalCoursesEnrolled: 1 });
  const r = studentRows([l('aaaa1111-x'), l('bbbb2222-y', false)], new Map([['c1', ['aaaa1111-x']], ['c2', ['aaaa1111-x', 'bbbb2222-y']]]));
  it('joins courses and hides performance without enough data', () => {
    expect(r[0].courseIds).toEqual(['c1', 'c2']);
    expect(r[1]).toMatchObject({ courseIds: ['c2'], performance: null, category: null });
  });
  it('filters by id prefix or label and by course', () => {
    expect(filterStudents(r, 'bbbb', '').map((x) => x.studentId)).toEqual(['bbbb2222-y']);
    expect(filterStudents(r, '', 'c1').map((x) => x.studentId)).toEqual(['aaaa1111-x']);
    expect(filterStudents(r, 'student aaaa', '')).toHaveLength(1);
  });
  it('labels a student by short id only', () => expect(studentLabel('12345678-abcd')).toBe('Student 12345678'));
});

describe('profile labels', () => {
  it('reads category names from either shape', () => {
    expect(categoryName({ categoryName: 'Maths' })).toBe('Maths');
    expect(categoryName({ category: { categoryName: 'Science' } })).toBe('Science');
    expect(categoryName({ id: 'x' })).toBeNull();
  });
  it('maps verification states without inventing one', () => {
    expect(verificationLabel('DRAFT')).toBe('Not submitted for verification');
    expect(isVerified('VERIFIED')).toBe(true);
    expect(isVerified('DRAFT')).toBe(false);
    expect(verificationLabel(null)).toBe('Not available');
    expect(verificationLabel('SOMETHING_NEW')).toBe('Something new');
  });
});
