import { examState, progressByPair, progressView, rate, submissionState, type ProgressRow } from '../academic-oversight.rules';

const row = (over: Partial<ProgressRow>): ProgressRow => ({
  studentId: 's',
  courseId: 'c',
  courseStatus: 'IN_PROGRESS',
  progressPercentage: 50,
  completedLessons: 1,
  totalRequiredLessons: 2,
  completedAt: null,
  updatedAt: new Date('2026-01-01'),
  ...over,
});

describe('academic oversight rules', () => {
  it('keeps a completion when a later course version has a new, unfinished progress row', () => {
    const done = row({ courseStatus: 'COMPLETED', progressPercentage: 100, updatedAt: new Date('2026-01-01') });
    const later = row({ progressPercentage: 10, updatedAt: new Date('2026-03-01') });
    for (const rows of [[done, later], [later, done]]) {
      expect(progressView(progressByPair(rows).get('s:c')).completionStatus).toBe('COMPLETED');
    }
    expect(progressView(undefined).completionStatus).toBe('NOT_STARTED');
  });

  it('calls a result released only when it is both published and dated', () => {
    const attempt = (resultStatus: string, publishedAt: Date | null, attemptStatus = 'SUBMITTED') =>
      examState({ attemptStatus, resultStatus, result: { publishedAt } });
    expect(attempt('PUBLISHED', new Date())).toBe('RELEASED');
    expect(attempt('PUBLISHED', null)).toBe('EVALUATED_NOT_RELEASED');
    expect(attempt('HELD', new Date())).toBe('EVALUATED_NOT_RELEASED');
    expect(attempt('EVALUATED', null)).toBe('EVALUATED_NOT_RELEASED');
    expect(examState({ attemptStatus: 'SUBMITTED', resultStatus: 'PENDING', result: null })).toBe('AWAITING_EVALUATION');
    expect(attempt('PENDING', null, 'IN_PROGRESS')).toBe('IN_PROGRESS');
  });

  it('keeps a draft evaluation apart from a released one', () => {
    const state = (submissionStatus: string, ...evaluations: string[]) =>
      submissionState({ submissionStatus, evaluations: evaluations.map((evaluationStatus) => ({ evaluationStatus })) });
    expect(state('SUBMITTED')).toBe('AWAITING_EVALUATION');
    expect(state('UNDER_REVIEW', 'DRAFT')).toBe('EVALUATED_NOT_RELEASED');
    expect(state('EVALUATED', 'DRAFT', 'PUBLISHED')).toBe('RELEASED');
    expect(state('IN_PROGRESS')).toBe('NOT_SUBMITTED');
    expect(state('RETURNED_FOR_REVISION', 'DRAFT')).toBe('RETURNED_FOR_REVISION');
  });

  it('gives no rate rather than zero when there is nothing to measure', () => {
    expect(rate(0, 0)).toBeNull();
    expect(rate(1, 3)).toBe(33.3);
  });
});
