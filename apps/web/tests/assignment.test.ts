import { describe, expect, it } from 'vitest';
import {
  checkFile, eligibility, formatDeadline, matchesFilter, releasedEvaluation, selectAssignments, submittedAttempts,
  type AssignmentDetail, type Attempt,
} from '@/lib/assignment';
import { assignmentStatus, type Assignment } from '@/lib/student';

const now = new Date('2026-06-15T12:00:00Z');
const past = '2026-06-01T00:00:00Z';
const future = '2026-07-01T00:00:00Z';

const attempt = (attemptNumber: number, submissionStatus: string, extra: Partial<Attempt> = {}): Attempt => ({
  id: `s${attemptNumber}`, assignmentId: 'a', attemptNumber, submissionStatus, submittedAt: null, isLate: false,
  writtenAnswer: null, submissionComments: null, ...extra,
});
const detail = (extra: Partial<AssignmentDetail> = {}): AssignmentDetail => ({
  id: 'a', courseId: 'c', title: 'Work', startAt: past, dueAt: future, maximumMarks: 10, description: null, instructions: null,
  allowLateSubmission: false, allowResubmission: false, maximumAttempts: 1, resources: [], attempts: [], ...extra,
});
const item = (id: string, dueAt: string, status?: string, extra: Partial<Assignment> = {}): Assignment => ({
  id, courseId: 'c1', title: id, dueAt,
  latestSubmission: status ? { submissionStatus: status, submittedAt: null, isLate: false, attemptNumber: 1 } : null,
  ...extra,
});

describe('filters, search and sorting', () => {
  const list = [
    item('open', future), item('late', past), item('draft', future, 'IN_PROGRESS'), item('sent', past, 'LATE_SUBMITTED'),
    item('review', past, 'UNDER_REVIEW'), item('graded', past, 'EVALUATED'), item('returned', past, 'RETURNED_FOR_REVISION'),
  ];
  const ids = (filter: Parameters<typeof matchesFilter>[1]) => list.filter((a) => matchesFilter(a, filter, now)).map((a) => a.id);
  it('maps backend statuses onto the five filters', () => {
    expect(ids('ALL')).toHaveLength(7);
    expect(ids('PENDING')).toEqual(['open', 'late', 'draft', 'returned']);
    expect(ids('SUBMITTED')).toEqual(['sent', 'review']);
    expect(ids('EVALUATED')).toEqual(['graded']);
    expect(ids('OVERDUE')).toEqual(['late']);
  });
  it('keeps a returned or later-draft attempt out of Overdue', () => {
    const later = item('x', past, undefined, { latestSubmission: { submissionStatus: 'IN_PROGRESS', submittedAt: null, isLate: false, attemptNumber: 2 } });
    expect(assignmentStatus(later, now).label).toBe('Draft');
    expect(assignmentStatus(item('r', past, 'RETURNED_FOR_REVISION'), now).label).toBe('Revision Required');
  });
  const select = (options: Partial<Parameters<typeof selectAssignments>[1]>, input = list) =>
    selectAssignments(input, { search: '', filter: 'ALL', sort: 'deadline', courseText: () => '', ...options }, now).map((a) => a.id);
  it('searches title, course and subject', () => {
    expect(select({ search: 'GRAD' })).toEqual(['graded']);
    const two = [item('one', future), item('two', future, undefined, { courseId: 'c2' })];
    const courseText = (id: string) => (id === 'c2' ? 'Mechanics Physics' : 'Cells Biology');
    expect(select({ search: 'physics', courseText }, two)).toEqual(['two']);
    expect(select({ search: 'cells', courseText }, two)).toEqual(['one']);
  });
  it('sorts by nearest deadline, recently assigned and recently updated', () => {
    const input = [
      item('old', '2026-05-01T00:00:00Z', undefined, { startAt: '2026-04-01T00:00:00Z', updatedAt: '2026-06-10T00:00:00Z' }),
      item('recent', past, undefined, { startAt: '2026-05-01T00:00:00Z', updatedAt: past }),
      item('far', '2026-08-01T00:00:00Z', undefined, { startAt: '2026-06-01T00:00:00Z', updatedAt: past }),
      item('soon', future, undefined, { startAt: '2026-03-01T00:00:00Z', updatedAt: past }),
    ];
    expect(select({ sort: 'deadline' }, input)).toEqual(['soon', 'far', 'recent', 'old']);
    expect(select({ sort: 'assigned' }, input)).toEqual(['far', 'recent', 'old', 'soon']);
    expect(select({ sort: 'updated' }, input)[0]).toBe('old');
  });
});

describe('eligibility', () => {
  it('offers a first attempt and reports what is left', () => {
    expect(eligibility(detail(), now)).toMatchObject({ allowed: true, late: false, remaining: 1, attempt: 1 });
  });
  it('does not count a draft as a used attempt', () => {
    const state = eligibility(detail({ attempts: [attempt(1, 'IN_PROGRESS')] }), now);
    expect(state).toMatchObject({ allowed: true, remaining: 1 });
    expect(state.draft?.id).toBe('s1');
  });
  it.each([
    ['not open', { startAt: future }, 'not opened'],
    ['attempts used', { attempts: [attempt(1, 'SUBMITTED')] }, 'all your submission attempts'],
    ['resubmission off', { maximumAttempts: 3, attempts: [attempt(1, 'SUBMITTED')] }, 'Resubmission is not allowed'],
    // The API accepts this through a new draft; the page must not offer it.
    ['resubmission off with a stray draft', { maximumAttempts: 3, attempts: [attempt(1, 'SUBMITTED'), attempt(2, 'IN_PROGRESS')] }, 'Resubmission is not allowed'],
    ['closed', { dueAt: past, startAt: past }, 'late submissions are not accepted'],
  ])('refuses when %s', (_, extra, reason) => {
    expect(eligibility(detail(extra), now).reason).toContain(reason);
  });
  it('allows a late submission only when configured', () => {
    expect(eligibility(detail({ dueAt: past, allowLateSubmission: true }), now)).toMatchObject({ allowed: true, late: true });
  });
  it('allows another attempt after a revision request, or when resubmission is on', () => {
    const returned = detail({ maximumAttempts: 2, attempts: [attempt(1, 'RETURNED_FOR_REVISION')] });
    expect(eligibility(returned, now)).toMatchObject({ allowed: true, attempt: 2, resubmitting: true });
    const again = detail({ maximumAttempts: 2, allowResubmission: true, attempts: [attempt(1, 'SUBMITTED')] });
    expect(eligibility(again, now).allowed).toBe(true);
  });
});

describe('history and released results', () => {
  it('leaves drafts out and lists newest first', () => {
    expect(submittedAttempts([attempt(1, 'EVALUATED'), attempt(3, 'IN_PROGRESS'), attempt(2, 'SUBMITTED')]).map((a) => a.attemptNumber)).toEqual([2, 1]);
  });
  it('never shows an unreleased evaluation', () => {
    expect(releasedEvaluation(attempt(1, 'SUBMITTED', { evaluations: [{ publishedAt: null, marksObtained: 9 }] }))).toBeNull();
    const two = [{ publishedAt: past, marksObtained: 4 }, { publishedAt: future, marksObtained: 8 }];
    expect(releasedEvaluation(attempt(1, 'EVALUATED', { evaluations: two }))?.marksObtained).toBe(8);
  });
});

describe('file validation', () => {
  const file = (name: string, type: string, size = 100) => ({ name, type, size });
  const MB = 1024 * 1024;
  it.each([
    ['essay.pdf', 'application/pdf', 'PDF', 'DOCUMENT'],
    ['essay.DOC', 'application/msword', 'WORKSHEET', 'DOCUMENT'],
    ['essay.docx', '', 'WORKSHEET', 'DOCUMENT'],
    ['scan.jpg', 'image/jpeg', 'IMAGE', 'IMAGE'],
    ['scan.png', 'image/png', 'IMAGE', 'IMAGE'],
  ])('accepts %s', (name, type, resourceType, fileCategory) => {
    expect(checkFile(file(name, type))).toMatchObject({ error: null, resourceType, fileCategory });
  });
  it.each([
    ['run.exe', 'application/x-msdownload', 100],
    ['page.html', 'text/html', 100],
    ['pdf', 'application/pdf', 100],
    ['archive.zip', 'application/pdf', 100],
    ['fake.pdf', 'text/html', 100],
    ['empty.pdf', 'application/pdf', 0],
    ['big.pdf', 'application/pdf', 50 * MB + 1],
    ['big.png', 'image/png', 15 * MB + 1],
  ])('refuses %s', (name, type, size) => {
    expect(checkFile(file(name, type, size)).error).toBeTruthy();
  });
});

describe('deadlines', () => {
  it('uses the profile time zone and names it, without moving the stored moment', () => {
    expect(formatDeadline('2026-06-30T20:00:00Z', 'Asia/Kolkata')).toMatch(/1.*1:30/);
    expect(formatDeadline('2026-06-30T20:00:00Z', 'UTC')).toMatch(/30.*8:00|30.*20:00/);
    expect(formatDeadline('2026-06-30T20:00:00Z', 'UTC')).toContain('UTC');
  });
  it('falls back to the browser zone for an invalid one', () => {
    expect(formatDeadline('2026-06-30T20:00:00Z', 'Not/AZone')).toMatch(/2026/);
  });
});
