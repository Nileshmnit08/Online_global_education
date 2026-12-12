import { describe, expect, it } from 'vitest';
import {
  NO_FILTER, attemptsOf, browserPreviewable, evaluability, evaluationBody, evaluationRows, fileError, fileKind, filterEvaluations, filterSummaries, parseMarks,
  percentageOf, revisionEligibility, stateLabel, summarise, totals, validateMarks, validateRevision, validateText,
} from '../src/lib/evaluation';
import { submissionRows, type SubmissionEvaluation, type TutorAssignment, type TutorSubmission } from '../src/lib/tutor';

const A = (id: string, over: Partial<TutorAssignment> = {}): TutorAssignment => ({ id, courseId: 'c1', title: `Title ${id}`, status: 'PUBLISHED', dueAt: null, maximumMarks: 20, allowResubmission: true, maximumAttempts: 3, ...over });
const S = (id: string, status: string, over: Partial<TutorSubmission> = {}): TutorSubmission => ({ id, assignmentId: 'a1', studentId: 'abcdef12-0000', attemptNumber: 1, submissionStatus: status, submittedAt: '2026-06-01T10:00:00Z', isLate: false, evaluations: [], ...over });
const E = (id: string, over: Partial<SubmissionEvaluation> = {}): SubmissionEvaluation => ({ id, evaluatorId: 'me', marksObtained: 15, maximumMarks: 20, percentage: 75, evaluationStatus: 'PUBLISHED', evaluatedAt: '2026-06-05T10:00:00Z', ...over });

describe('marks validation (mirrors the server limits)', () => {
  it('accepts whole numbers, decimals up to two places and the exact maximum', () => {
    for (const v of ['0', '7', '7.5', '7.25', ' 20 ', '20.00']) expect(validateMarks(v, 20)).toBe('');
  });
  it('rejects negative marks with a specific message', () => {
    expect(validateMarks('-1', 20)).toBe('Marks cannot be negative.');
    expect(validateMarks('-0.5', 20)).toBe('Marks cannot be negative.');
  });
  it('rejects marks above the assignment maximum', () => {
    expect(validateMarks('20.01', 20)).toMatch(/more than the maximum of 20/);
    expect(validateMarks('21', 20)).toMatch(/maximum of 20/);
  });
  it('rejects empty, text, exponent, comma and three-decimal values', () => {
    expect(validateMarks('', 20)).toMatch(/Enter the marks/);
    expect(validateMarks('   ', 20)).toMatch(/Enter the marks/);
    for (const v of ['abc', '1e1', '1,5', '7.255', 'Infinity', 'NaN', '+5', '5 6']) expect(validateMarks(v, 20)).toMatch(/must be a number/);
  });
  it('parses only what validates', () => {
    expect(parseMarks('7.5')).toBe(7.5);
    expect(parseMarks('-1')).toBeNull();
    expect(parseMarks('x')).toBeNull();
  });
  it('computes the percentage with two decimals and never divides by zero', () => {
    expect(percentageOf(15, 20)).toBe(75);
    expect(percentageOf(1, 3)).toBe(33.33);
    expect(percentageOf(5, 0)).toBe(0);
  });
});

describe('feedback and the request body', () => {
  it('limits feedback, notes and revision text to the API limit', () => {
    expect(validateText('x'.repeat(4000), 4000, 'Feedback')).toBe('');
    expect(validateText('x'.repeat(4001), 4000, 'Feedback')).toMatch(/at most 4000/);
    expect(validateRevision('')).toMatch(/what to change/);
    expect(validateRevision('  ')).toMatch(/what to change/);
    expect(validateRevision('Add references')).toBe('');
    expect(validateRevision('x'.repeat(4001))).toMatch(/at most 4000/);
  });
  it('always publishes explicitly (the API publishes by default) and omits blank text', () => {
    expect(evaluationBody(12, '  ', '')).toEqual({ marksObtained: 12, publish: true });
    expect(evaluationBody(12, ' Good ', ' note ')).toEqual({ marksObtained: 12, publish: true, feedback: 'Good', privateNotes: 'note' });
  });
});

describe('who can be evaluated', () => {
  it('allows the four states the API accepts', () => {
    for (const s of ['SUBMITTED', 'LATE_SUBMITTED', 'RESUBMITTED', 'UNDER_REVIEW']) expect(evaluability(S('x', s)).ok).toBe(true);
  });
  it('refuses evaluated, in-progress and returned submissions with a reason', () => {
    expect(evaluability(S('x', 'EVALUATED'))).toMatchObject({ ok: false, reason: expect.stringMatching(/already been evaluated/) });
    expect(evaluability(S('x', 'IN_PROGRESS'))).toMatchObject({ ok: false, reason: expect.stringMatching(/not submitted/) });
    expect(evaluability(S('x', 'RETURNED_FOR_REVISION'))).toMatchObject({ ok: false, reason: expect.stringMatching(/Revision was requested/) });
  });
  it('refuses a submission that already holds any evaluation: the database keeps one per submission', () => {
    expect(evaluability(S('x', 'SUBMITTED', { evaluations: [E('e1')] })).ok).toBe(false);
    const draft = evaluability(S('x', 'SUBMITTED', { evaluations: [E('e1', { evaluationStatus: 'DRAFT' })] }));
    expect(draft).toMatchObject({ ok: false, reason: expect.stringMatching(/draft/) });
  });
});

describe('revision eligibility (the API checks none of this itself)', () => {
  const mine = (n: number) => Array.from({ length: n }, (_, i) => S(`s${i}`, 'SUBMITTED', { attemptNumber: i + 1 }));
  it('is allowed on a waiting attempt with attempts left', () => expect(revisionEligibility(A('a1'), S('s', 'SUBMITTED'), mine(1)).ok).toBe(true));
  it('is refused on evaluated or in-progress attempts', () => {
    expect(revisionEligibility(A('a1'), S('s', 'EVALUATED'), mine(1)).ok).toBe(false);
    expect(revisionEligibility(A('a1'), S('s', 'IN_PROGRESS'), mine(1)).ok).toBe(false);
  });
  it('respects the resubmission setting and the attempt limit', () => {
    expect(revisionEligibility(A('a1', { allowResubmission: false }), S('s', 'SUBMITTED'), mine(1))).toMatchObject({ ok: false, reason: expect.stringMatching(/does not allow resubmission/) });
    expect(revisionEligibility(A('a1', { maximumAttempts: 2 }), S('s', 'SUBMITTED'), mine(2))).toMatchObject({ ok: false, reason: expect.stringMatching(/all 2 allowed attempts/) });
  });
  it('does not stack a second open request', () => {
    const open = S('s', 'SUBMITTED', { revisionRequests: [{ id: 'r', submissionId: 's', evaluatorId: 'me', revisionInstructions: 'x', requestedAt: '2026-06-01T00:00:00Z', resolvedAt: null, status: 'OPEN' }] });
    expect(revisionEligibility(A('a1'), open, mine(1)).ok).toBe(false);
  });
  it('lists one student’s attempts in order', () => {
    const list = [S('b', 'SUBMITTED', { attemptNumber: 2 }), S('a', 'SUBMITTED', { attemptNumber: 1 }), S('c', 'SUBMITTED', { studentId: 'other' })];
    expect(attemptsOf(list, 'abcdef12-0000').map((x) => x.id)).toEqual(['a', 'b']);
  });
});

describe('files', () => {
  it('classifies the supported formats', () => {
    expect(fileKind('Essay.PDF')).toBe('pdf');
    expect(fileKind('scan.jpeg')).toBe('image');
    expect(fileKind('scan.png')).toBe('image');
    for (const n of ['a.doc', 'a.docx', 'a.ppt', 'a.pptx']) expect(fileKind(n)).toBe('office');
    expect(fileKind('noext', 'application/pdf')).toBe('pdf');
  });
  it('treats everything else as unsupported, and previews only PDF and images in the browser', () => {
    expect(fileKind('movie.mp4')).toBe('other');
    expect(fileKind('archive.zip')).toBe('other');
    expect(browserPreviewable('pdf')).toBe(true);
    expect(browserPreviewable('image')).toBe(true);
    expect(browserPreviewable('office')).toBe(false);
    expect(browserPreviewable('other')).toBe(false);
  });
  it('rewrites storage and scan errors into plain sentences', () => {
    expect(fileError(403, 'Resource is not available for download (scanStatus: PENDING).')).toMatch(/security scan/);
    expect(fileError(404, 'Resource x not found.')).toMatch(/no longer exists/);
    expect(fileError(403, 'nope')).toMatch(/not allowed/);
  });
});

describe('overview and filters', () => {
  const assignments = [A('a1'), A('a2')];
  const rows = submissionRows(assignments, new Map([
    ['a1', [S('s1', 'SUBMITTED'), S('s2', 'IN_PROGRESS', { submittedAt: null }), S('s3', 'EVALUATED')]],
    ['a2', [S('s4', 'RETURNED_FOR_REVISION'), S('s5', 'LATE_SUBMITTED')]],
  ]));
  it('counts submitted, pending, working, evaluated and revision per assignment', () => {
    const [x, y] = summarise(assignments, rows);
    expect(x).toMatchObject({ submitted: 2, pending: 1, working: 1, evaluated: 1, revision: 0 });
    expect(y).toMatchObject({ submitted: 2, pending: 1, working: 0, evaluated: 0, revision: 1 });
    expect(totals([x, y])).toEqual({ pending: 2, evaluated: 1, revision: 1 });
  });
  it('filters by real states and by title', () => {
    const list = summarise(assignments, rows);
    expect(filterSummaries(list, 'working', '').map((s) => s.assignment.id)).toEqual(['a1']);
    expect(filterSummaries(list, 'revision', '').map((s) => s.assignment.id)).toEqual(['a2']);
    expect(filterSummaries(list, 'evaluated', '').map((s) => s.assignment.id)).toEqual(['a1']);
    expect(filterSummaries(list, 'pending', '')).toHaveLength(2);
    expect(filterSummaries(list, 'all', 'title a2').map((s) => s.assignment.id)).toEqual(['a2']);
  });
  it('names states the way the backend does', () => {
    expect(stateLabel('RETURNED_FOR_REVISION')).toBe('Revision requested');
    expect(stateLabel('SOMETHING_NEW')).toBe('Something new');
  });
});

describe('evaluation history', () => {
  const assignments = [A('a1'), A('a2', { courseId: 'c2' })];
  const rows = submissionRows(assignments, new Map([
    ['a1', [S('s1', 'EVALUATED', { evaluations: [E('e1'), E('e-other', { evaluatorId: 'someone-else' })] })]],
    ['a2', [S('s2', 'SUBMITTED', { studentId: 'zzzzzzzz-1', evaluations: [E('e2', { evaluationStatus: 'DRAFT', evaluatedAt: '2026-06-09T10:00:00Z' })] })]],
  ]));
  it('lists only the signed-in tutor’s evaluations, newest first', () => {
    expect(evaluationRows(rows, 'me').map((r) => r.evaluation.id)).toEqual(['e2', 'e1']);
    expect(evaluationRows(rows, undefined)).toEqual([]);
    expect(evaluationRows(rows, 'stranger')).toEqual([]);
  });
  it('filters by search, course, status and date range', () => {
    const all = evaluationRows(rows, 'me');
    expect(filterEvaluations(all, { ...NO_FILTER, status: 'DRAFT' }).map((r) => r.evaluation.id)).toEqual(['e2']);
    expect(filterEvaluations(all, { ...NO_FILTER, courseId: 'c1' }).map((r) => r.evaluation.id)).toEqual(['e1']);
    expect(filterEvaluations(all, { ...NO_FILTER, q: 'title a2' }).map((r) => r.evaluation.id)).toEqual(['e2']);
    expect(filterEvaluations(all, { ...NO_FILTER, q: 'zzzzzzzz' }).map((r) => r.evaluation.id)).toEqual(['e2']);
    expect(filterEvaluations(all, { ...NO_FILTER, from: '2026-06-08' }).map((r) => r.evaluation.id)).toEqual(['e2']);
    expect(filterEvaluations(all, { ...NO_FILTER, to: '2026-06-06' }).map((r) => r.evaluation.id)).toEqual(['e1']);
    expect(filterEvaluations(all, { ...NO_FILTER, from: '2026-07-01' })).toEqual([]);
  });
});
