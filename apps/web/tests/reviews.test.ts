import { describe, expect, it } from 'vitest';
import {
  averageRating, courseActivity, distribution, EMPTY_FILTER, evaluationQuality, filterReviews, hasTrend, insights, monthlyEvaluations, monthlyReviews,
  ratingSummary, validateResponse, validRange, writtenCount, aspects, type Reputation, type TutorReview,
} from '@/lib/reviews';
import type { SubmissionRow, TutorAssignment, TutorSubmission } from '@/lib/tutor';

const rev = (id: string, rating: number, publishedAt: string | null, over: Partial<TutorReview> = {}): TutorReview => ({
  id, tutorId: 't', overallRating: rating, reviewTitle: null, reviewText: null, reviewLanguage: 'en', anonymousPublicDisplay: false, publishedAt, dimensions: [], response: null, ...over,
});
const responded = (): TutorReview['response'] => ({ responseText: 'Thanks', responseStatus: 'PUBLISHED', publishedAt: '2026-03-08T00:00:00Z' });

// Hand-computed fixture: ratings 5,4,3,5,1 -> sum 18, mean 3.6.
const R = [
  rev('r1', 5, '2026-01-10T10:00:00Z', { reviewText: 'Great' }),
  rev('r2', 4, '2026-01-20T10:00:00Z'),
  rev('r3', 3, '2026-03-05T10:00:00Z', { reviewTitle: 'Okay' }),
  rev('r4', 5, '2026-03-06T10:00:00Z', { response: responded() }),
  rev('r5', 1, '2026-03-07T10:00:00Z'),
];

describe('aggregation', () => {
  it('averages published ratings and returns null, never zero, when there are none', () => {
    expect(averageRating(R)).toBe(3.6);
    expect(averageRating([])).toBeNull();
    expect(averageRating([rev('x', 0, null), rev('y', 9, null)])).toBeNull();
  });
  it('builds the distribution 5 to 1 with percentages that match the counts', () => {
    const d = distribution(R);
    expect(d.map((r) => r.stars)).toEqual([5, 4, 3, 2, 1]);
    expect(d.map((r) => r.count)).toEqual([2, 1, 1, 0, 1]);
    expect(d.map((r) => r.percent)).toEqual([40, 20, 20, 0, 20]);
    expect(d.reduce((s, r) => s + r.count, 0)).toBe(R.length);
    expect(distribution([]).every((r) => r.percent === null)).toBe(true);
  });
  it('prefers the platform snapshot and flags a disagreement with the list', () => {
    const rep: Reputation = { averageRating: 4, totalPublishedReviews: 4, ratingDistribution: { '5': 2, '4': 2 }, dimensionSummary: {}, calculatedAt: '2026-03-08T00:00:00Z' };
    const s = ratingSummary(R, rep);
    expect(s.average).toBe(4);
    expect(s.count).toBe(4);
    expect(s.mismatch).toBe(true);
    expect(s.rows.map((r) => r.count)).toEqual([2, 2, 0, 0, 0]);
    const own = ratingSummary(R, undefined);
    expect(own.average).toBe(3.6);
    expect(own.mismatch).toBe(false);
    expect(ratingSummary([], { ...rep, averageRating: null, totalPublishedReviews: 0, ratingDistribution: {} }).average).toBeNull();
  });
  it('counts written feedback and averages aspects', () => {
    expect(writtenCount(R)).toBe(2);
    const a = aspects([rev('a', 5, null, { dimensions: [{ dimensionCode: 'CLARITY', ratingValue: 5 }] }), rev('b', 4, null, { dimensions: [{ dimensionCode: 'CLARITY', ratingValue: 4 }] })]);
    expect(a).toEqual([{ code: 'CLARITY', label: 'Clarity', average: 4.5, count: 2 }]);
  });
});

describe('listing, filtering and sorting', () => {
  const ids = (l: TutorReview[]) => l.map((r) => r.id);
  it('sorts newest, oldest, highest and lowest with a stable tie-break', () => {
    expect(ids(filterReviews(R, EMPTY_FILTER, 'UTC'))).toEqual(['r5', 'r4', 'r3', 'r2', 'r1']);
    expect(ids(filterReviews(R, { ...EMPTY_FILTER, sort: 'OLDEST' }, 'UTC'))).toEqual(['r1', 'r2', 'r3', 'r4', 'r5']);
    expect(ids(filterReviews(R, { ...EMPTY_FILTER, sort: 'HIGHEST' }, 'UTC'))).toEqual(['r4', 'r1', 'r2', 'r3', 'r5']);
    expect(ids(filterReviews(R, { ...EMPTY_FILTER, sort: 'LOWEST' }, 'UTC'))).toEqual(['r5', 'r3', 'r2', 'r4', 'r1']);
  });
  it('filters by rating, response and date range, inclusive of both end days', () => {
    expect(ids(filterReviews(R, { ...EMPTY_FILTER, rating: '5' }, 'UTC'))).toEqual(['r4', 'r1']);
    expect(ids(filterReviews(R, { ...EMPTY_FILTER, response: 'RESPONDED' }, 'UTC'))).toEqual(['r4']);
    expect(filterReviews(R, { ...EMPTY_FILTER, response: 'AWAITING' }, 'UTC')).toHaveLength(4);
    expect(ids(filterReviews(R, { ...EMPTY_FILTER, from: '2026-01-20', to: '2026-03-05' }, 'UTC'))).toEqual(['r3', 'r2']);
    expect(validRange('2026-02-01', '2026-01-01')).toBe(false);
    expect(validRange('', '2026-01-01')).toBe(true);
  });
  it('uses the stated time zone for day boundaries', () => {
    const late = [rev('z', 5, '2026-03-05T23:30:00Z')];
    expect(filterReviews(late, { ...EMPTY_FILTER, from: '2026-03-06' }, 'Asia/Kolkata')).toHaveLength(1);
    expect(filterReviews(late, { ...EMPTY_FILTER, from: '2026-03-06' }, 'UTC')).toHaveLength(0);
  });
  it('does not mutate the input and ignores hidden response states when matching "responded"', () => {
    const copy = [...R];
    filterReviews(R, { ...EMPTY_FILTER, sort: 'LOWEST' }, 'UTC');
    expect(R).toEqual(copy);
    const hidden = rev('h', 4, '2026-03-01T00:00:00Z', { response: { responseText: 'x', responseStatus: 'HIDDEN', publishedAt: null } });
    expect(filterReviews([hidden], { ...EMPTY_FILTER, response: 'RESPONDED' }, 'UTC')).toHaveLength(0);
  });
});

describe('response validation', () => {
  it('refuses blank and over-long text and accepts the limit exactly', () => {
    expect(validateResponse('')).not.toBe('');
    expect(validateResponse('   \n ')).not.toBe('');
    expect(validateResponse('a'.repeat(2000))).toBe('');
    expect(validateResponse('a'.repeat(2001))).toMatch(/2000/);
  });
});

describe('monthly trends', () => {
  it('groups by calendar month, keeps empty months as gaps and averages per month', () => {
    const m = monthlyReviews(R, 'UTC');
    expect(m).toEqual([
      { month: '2026-01', count: 2, average: 4.5 },
      { month: '2026-02', count: 0, average: null },
      { month: '2026-03', count: 3, average: 3 },
    ]);
  });
  it('needs two months with reviews before calling it a trend', () => {
    expect(hasTrend(monthlyReviews(R, 'UTC'))).toBe(true);
    expect(hasTrend(monthlyReviews([R[2], R[3]], 'UTC'))).toBe(false);
    expect(hasTrend(monthlyReviews([], 'UTC'))).toBe(false);
  });
  it('ignores reviews without a publication date', () => {
    expect(monthlyReviews([rev('n', 5, null)], 'UTC')).toEqual([]);
  });
  it('moves a review across the month boundary with the time zone', () => {
    const edge = [rev('e', 5, '2026-03-31T20:00:00Z'), rev('f', 4, '2026-02-10T00:00:00Z')];
    expect(monthlyReviews(edge, 'UTC').map((p) => p.month)).toEqual(['2026-02', '2026-03']);
    expect(monthlyReviews(edge, 'Asia/Kolkata').map((p) => p.month)).toEqual(['2026-02', '2026-03', '2026-04'].slice(0, 3));
  });
});

describe('evaluation quality and course activity', () => {
  const NOW = Date.parse('2026-06-10T00:00:00Z');
  const asg = (id: string, courseId: string): TutorAssignment => ({ id, courseId, title: id, status: 'PUBLISHED', dueAt: null, maximumMarks: 10 });
  const sub = (id: string, status: string, submittedAt: string | null, evaluatedAt: string | null): TutorSubmission => ({
    id, assignmentId: 'a', studentId: 's', attemptNumber: 1, submissionStatus: status, submittedAt, isLate: false,
    evaluations: evaluatedAt ? [{ evaluationStatus: 'PUBLISHED', evaluatedAt, publishedAt: evaluatedAt }] : [],
  });
  const rows: SubmissionRow[] = [
    { assignment: asg('a1', 'c1'), submission: sub('A', 'EVALUATED', '2026-06-01T00:00:00Z', '2026-06-01T10:00:00Z') },
    { assignment: asg('a1', 'c1'), submission: sub('B', 'EVALUATED', '2026-06-01T00:00:00Z', '2026-06-02T00:00:00Z') },
    { assignment: asg('a2', 'c2'), submission: sub('C', 'SUBMITTED', '2026-06-08T00:00:00Z', null) },
    { assignment: asg('a2', 'c2'), submission: sub('D', 'RETURNED_FOR_REVISION', '2026-06-03T00:00:00Z', null) },
    { assignment: asg('a2', 'c2'), submission: sub('E', 'IN_PROGRESS', null, null) },
  ];
  it('computes completion, median turnaround and the oldest wait from the fixture', () => {
    const q = evaluationQuality(rows, NOW);
    expect(q).toMatchObject({ submitted: 4, eligible: 3, completed: 2, pending: 1, completionRate: 66.67, turnaroundCount: 2, medianHours: 17, oldestPendingHours: 48 });
  });
  it('returns nulls, not zeros, when there is nothing to measure', () => {
    const q = evaluationQuality([], NOW);
    expect(q.completionRate).toBeNull();
    expect(q.medianHours).toBeNull();
    expect(q.oldestPendingHours).toBeNull();
  });
  it('separates courses so one course does not borrow another’s records', () => {
    expect(courseActivity('c1', 1, rows, NOW)).toMatchObject({ submitted: 2, completed: 2, pending: 0, medianHours: 17 });
    expect(courseActivity('c2', 1, rows, NOW)).toMatchObject({ submitted: 2, completed: 0, pending: 1, medianHours: null });
    expect(courseActivity('none', 0, rows, NOW).submitted).toBe(0);
  });
  it('counts evaluations by month of publication', () => {
    expect(monthlyEvaluations(rows, 'UTC')).toEqual([{ month: '2026-06', count: 2 }]);
  });
});

describe('insights', () => {
  const NOW = Date.parse('2026-06-10T00:00:00Z');
  const day = (n: number) => new Date(NOW - n * 86400000).toISOString();
  it('says nothing when there is nothing to flag, and never invents themes', () => {
    expect(insights([], null, NOW, 'UTC')).toEqual([]);
    const ok = [rev('a', 5, day(5), { response: responded() })];
    expect(insights(ok, null, NOW, 'UTC')).toEqual([]);
  });
  it('flags awaiting responses and low ratings with the reviews as evidence', () => {
    const list = insights([rev('a', 2, day(5)), rev('b', 5, day(6), { response: responded() })], null, NOW, 'UTC');
    expect(list.map((i) => i.id)).toEqual(['RESPONSES', 'LOW']);
    expect(list[0].evidence[0].href).toBe('/tutor/reviews/a');
    expect(list.every((i) => i.basis.length > 0)).toBe(true);
  });
  it('compares 90-day periods only with at least three reviews in each', () => {
    const recent = [5, 5, 5].map((n, i) => rev(`n${i}`, n, day(10 + i), { response: responded() }));
    const older = [3, 3, 3].map((n, i) => rev(`o${i}`, n, day(100 + i), { response: responded() }));
    const p = insights([...recent, ...older], null, NOW, 'UTC').find((i) => i.id === 'PERIOD')!;
    expect(p.text).toMatch(/higher than/);
    expect(insights([...recent, older[0]], null, NOW, 'UTC').some((i) => i.id === 'PERIOD')).toBe(false);
  });
  it('flags an evaluation backlog from the tutor’s own pending submissions', () => {
    const a: TutorAssignment = { id: 'a1', courseId: 'c1', title: 'HW', status: 'PUBLISHED', dueAt: null, maximumMarks: 10 };
    const s: TutorSubmission = { id: 's1', assignmentId: 'a1', studentId: 's', attemptNumber: 1, submissionStatus: 'SUBMITTED', submittedAt: day(6), isLate: false, evaluations: [] };
    expect(insights([], [{ assignment: a, submission: s }], NOW, 'UTC').some((i) => i.id === 'BACKLOG')).toBe(true);
  });
});
