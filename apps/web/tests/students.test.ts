import { describe, expect, it } from 'vitest';
import {
  attentionFor, evaluationStatus, filterRoster, progressBand, publishedEvaluation, ROSTER_PAGE_SIZE, rosterPath, rosterRows, timeline, TUTOR_ROSTER, workOf, type RosterFilter,
} from '@/lib/students';
import type { Learner, SubmissionRow, TutorAssignment, TutorSubmission } from '@/lib/tutor';

const NOW = Date.parse('2026-06-10T12:00:00Z');
const learner = (id: string, completion: number | null): Learner => ({ studentId: id, hasSufficientData: true, overallPerformanceScore: 50, overallCategory: 'ON_TRACK', courseCompletionPercentage: completion, totalCoursesEnrolled: 1 });
const asg = (id: string, dueAt: string | null, title = id): TutorAssignment => ({ id, courseId: 'c1', title, status: 'PUBLISHED', dueAt, maximumMarks: 10 });
const sub = (id: string, studentId: string, status: string, over: Partial<TutorSubmission> = {}): TutorSubmission => ({
  id, assignmentId: 'a', studentId, attemptNumber: 1, submissionStatus: status, submittedAt: status === 'IN_PROGRESS' ? null : '2026-06-02T10:00:00Z', isLate: false, evaluations: [], ...over,
});
const row = (a: TutorAssignment, s: TutorSubmission): SubmissionRow => ({ assignment: a, submission: s });
const noFilter: RosterFilter = { q: '', courseId: '', band: '', attention: '', sort: 'id' };

describe('roster', () => {
  const byCourse = new Map([['c1', ['s1', 's2', 's3']], ['c2', ['s1']]]);
  const learners = [learner('s2', 0), learner('s1', 55), learner('s3', null)];
  const rows = rosterRows(learners, byCourse, null, NOW);
  const name = (id: string) => (id === 'c1' ? 'Algebra' : 'Biology');
  it('maps courses and progress bands, and never turns missing data into zero', () => {
    expect(rows.find((r) => r.studentId === 's1')!.courseIds).toEqual(['c1', 'c2']);
    expect(progressBand(null)).toBe('UNKNOWN');
    expect(progressBand(0)).toBe('NOT_STARTED');
    expect(progressBand(55)).toBe('IN_PROGRESS');
    expect(progressBand(100)).toBe('COMPLETE');
    expect(rows.find((r) => r.studentId === 's3')!.completion).toBeNull();
  });
  it('leaves attention unjudged until submissions are loaded', () => {
    expect(rows.every((r) => r.attention === null)).toBe(true);
    expect(filterRoster(rows, { ...noFilter, attention: 'FLAGGED' }, name)).toHaveLength(0);
    expect(filterRoster(rows, { ...noFilter, attention: 'CLEAR' }, name)).toHaveLength(0);
  });
  it('searches by id and by course, and filters by course and progress', () => {
    expect(filterRoster(rows, { ...noFilter, q: 's1' }, name).map((r) => r.studentId)).toEqual(['s1']);
    expect(filterRoster(rows, { ...noFilter, q: 'biol' }, name).map((r) => r.studentId)).toEqual(['s1']);
    expect(filterRoster(rows, { ...noFilter, courseId: 'c2' }, name)).toHaveLength(1);
    expect(filterRoster(rows, { ...noFilter, band: 'NOT_STARTED' }, name).map((r) => r.studentId)).toEqual(['s2']);
  });
  it('sorts by id, by progress (unknown last) and by indicators', () => {
    expect(filterRoster(rows, noFilter, name).map((r) => r.studentId)).toEqual(['s1', 's2', 's3']);
    expect(filterRoster(rows, { ...noFilter, sort: 'progress' }, name).map((r) => r.studentId)).toEqual(['s1', 's2', 's3']);
    const a = asg('a1', '2026-06-01T00:00:00Z'); const b = asg('a2', '2026-06-02T00:00:00Z');
    const work = [row(a, sub('p1', 's3', 'IN_PROGRESS')), row(b, sub('p2', 's3', 'IN_PROGRESS'))];
    const judged = rosterRows(learners, byCourse, work, NOW);
    expect(filterRoster(judged, { ...noFilter, sort: 'attention' }, name)[0].studentId).toBe('s3');
    expect(filterRoster(judged, { ...noFilter, attention: 'FLAGGED' }, name).map((r) => r.studentId)).toEqual(['s3']);
    expect(filterRoster(judged, { ...noFilter, attention: 'CLEAR' }, name)).toHaveLength(2);
  });
});

describe('a student’s own work', () => {
  it('keeps only that student’s submissions', () => {
    const rows = [row(asg('a1', null), sub('p1', 's1', 'SUBMITTED')), row(asg('a1', null), sub('p2', 's2', 'SUBMITTED'))];
    expect(workOf(rows, 's1').map((r) => r.submission.id)).toEqual(['p1']);
  });
  it('shows only published evaluations, never drafts', () => {
    const draft = { id: 'e1', evaluationStatus: 'DRAFT', marksObtained: 3, feedback: 'secret draft' };
    const pub = { id: 'e2', evaluationStatus: 'PUBLISHED', marksObtained: 8, feedback: 'good', publishedAt: '2026-06-05T00:00:00Z' };
    expect(publishedEvaluation(sub('p', 's', 'EVALUATED', { evaluations: [draft] }))).toBeNull();
    expect(evaluationStatus(sub('p', 's', 'SUBMITTED', { evaluations: [draft] }))).toBe('Draft, not released');
    expect(publishedEvaluation(sub('p', 's', 'EVALUATED', { evaluations: [draft, pub] }))?.id).toBe('e2');
    expect(evaluationStatus(sub('p', 's', 'IN_PROGRESS'))).toBe('Not applicable');
    expect(evaluationStatus(sub('p', 's', 'SUBMITTED'))).toBe('Awaiting evaluation');
  });
});

describe('attention indicators', () => {
  const past = (id: string) => asg(id, '2026-06-01T00:00:00Z');
  it('needs two overdue assignments, not one', () => {
    expect(attentionFor([row(past('a1'), sub('p1', 's', 'IN_PROGRESS'))], NOW)).toEqual([]);
    const two = attentionFor([row(past('a1'), sub('p1', 's', 'IN_PROGRESS')), row(past('a2'), sub('p2', 's', 'IN_PROGRESS'))], NOW);
    expect(two).toHaveLength(1);
    expect(two[0].id).toBe('OVERDUE');
    expect(two[0].evidence).toHaveLength(2);
    expect(two[0].evidence[0].href).toBe('/tutor/submissions/p1?assignmentId=a1');
  });
  it('ignores work that is not yet due, has no due date, or is handed in', () => {
    const future = asg('f', '2026-07-01T00:00:00Z'); const open = asg('o', null);
    const rows = [row(future, sub('p1', 's', 'IN_PROGRESS')), row(open, sub('p2', 's', 'IN_PROGRESS')), row(past('a3'), sub('p3', 's', 'SUBMITTED')), row(past('a4'), sub('p4', 's', 'EVALUATED'))];
    expect(attentionFor(rows, NOW)).toEqual([]);
  });
  it('flags repeated late submissions and unresolved revisions with their evidence', () => {
    const rows = [
      row(past('a1'), sub('p1', 's', 'LATE_SUBMITTED', { isLate: true })), row(past('a2'), sub('p2', 's', 'SUBMITTED', { isLate: true })),
      row(past('a3'), sub('p3', 's', 'RETURNED_FOR_REVISION')),
    ];
    const out = attentionFor(rows, NOW);
    expect(out.map((i) => i.id)).toEqual(['LATE', 'REVISION']);
    expect(out[0].evidence).toHaveLength(2);
    expect(attentionFor([row(past('a1'), sub('p1', 's', 'LATE_SUBMITTED', { isLate: true }))], NOW)).toEqual([]);
  });
  it('never labels a student', () => {
    const out = attentionFor([row(past('a3'), sub('p3', 's', 'RETURNED_FOR_REVISION'))], NOW);
    expect(JSON.stringify(out)).not.toMatch(/weak|fail|poor|at risk/i);
  });
});

describe('activity timeline', () => {
  it('lists only real timestamps, newest first, with released evaluations only', () => {
    const a = asg('a1', null, 'Essay');
    const s = sub('p1', 's', 'EVALUATED', {
      submittedAt: '2026-06-02T10:00:00Z', isLate: true, attemptNumber: 2,
      evaluations: [{ evaluationStatus: 'DRAFT', evaluatedAt: '2026-06-03T10:00:00Z' }, { evaluationStatus: 'PUBLISHED', publishedAt: '2026-06-05T10:00:00Z' }],
      revisionRequests: [{ id: 'r1', submissionId: 'p1', evaluatorId: 'x', revisionInstructions: 'x', requestedAt: '2026-06-03T09:00:00Z', resolvedAt: '2026-06-04T09:00:00Z', status: 'RESOLVED' }],
    });
    const t = timeline([row(a, s), row(a, sub('p2', 's', 'IN_PROGRESS'))]);
    expect(t.map((e) => e.kind)).toEqual(['EVALUATED', 'REVISION', 'SUBMITTED']);
    expect(t[2].text).toBe('Submitted late: Essay (attempt 2)');
    expect(t[1].text).toContain('(resubmitted)');
  });
});

describe('roster request (EDU-PERF-006)', () => {
  it('asks for one bounded page, with nothing in the path that was not chosen', () => {
    expect(ROSTER_PAGE_SIZE).toBeLessThanOrEqual(100);
    expect(rosterPath(noFilter, 1)).toBe(`${TUTOR_ROSTER}?page=1&pageSize=${ROSTER_PAGE_SIZE}`);
    expect(rosterPath({ q: '  Ann  ', courseId: 'c1', band: 'COMPLETE', attention: 'FLAGGED', sort: 'progress' }, 3))
      .toBe(`${TUTOR_ROSTER}?page=3&pageSize=${ROSTER_PAGE_SIZE}&q=Ann&courseId=c1&band=COMPLETE&attention=FLAGGED&sort=progress`);
  });
  it('is the same path for the same view, so it is one cache entry and one request', () => {
    expect(rosterPath({ ...noFilter, q: 'ann ' }, 2)).toBe(rosterPath({ ...noFilter, q: ' ann' }, 2));
    expect(rosterPath({ ...noFilter, q: '   ' }, 1)).toBe(rosterPath(noFilter, 1));
    expect(rosterPath(noFilter, 1)).not.toBe(rosterPath(noFilter, 2));
  });
  it('encodes what a person types, so it cannot add parameters of its own', () => {
    const path = rosterPath({ ...noFilter, q: 'a&courseId=other#x%' }, 1);
    expect(new URL(`http://x${path}`).searchParams.get('q')).toBe('a&courseId=other#x%');
    expect(new URL(`http://x${path}`).searchParams.get('courseId')).toBeNull();
  });
});
