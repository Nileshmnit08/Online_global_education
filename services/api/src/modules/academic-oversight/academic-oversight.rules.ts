/** How records are read by the administrator's academic views. Pure rules, so they can be tested on their own. */

export const ENROLMENT_STATUSES = ['PENDING', 'ACTIVE', 'COMPLETED', 'DROPPED'] as const;
/** Enrolments that count as a student being on a course. */
export const ENROLLED_STATUSES = ['ACTIVE', 'IN_PROGRESS', 'ENROLLED', 'COMPLETED'];
export const AWAITING_REVIEW = ['SUBMITTED', 'LATE_SUBMITTED', 'RESUBMITTED', 'UNDER_REVIEW'];

export type CompletionStatus = 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED';

export interface ProgressRow {
  studentId: string;
  courseId: string;
  courseStatus: string;
  progressPercentage: unknown;
  completedLessons: number;
  totalRequiredLessons: number;
  completedAt: Date | null;
  updatedAt: Date;
}

export const pairKey = (studentId: string, courseId: string) => `${studentId}:${courseId}`;

/**
 * A republished course keeps one progress row per version. A completion is never undone by a later version,
 * so a completed row wins; otherwise the most recently touched one.
 */
export function progressByPair(rows: ProgressRow[]): Map<string, ProgressRow> {
  const out = new Map<string, ProgressRow>();
  for (const row of rows) {
    const key = pairKey(row.studentId, row.courseId);
    const held = out.get(key);
    const better =
      !held ||
      (row.courseStatus === 'COMPLETED' && held.courseStatus !== 'COMPLETED') ||
      ((row.courseStatus === 'COMPLETED') === (held.courseStatus === 'COMPLETED') && row.updatedAt > held.updatedAt);
    if (better) out.set(key, row);
  }
  return out;
}

export function progressView(row: ProgressRow | undefined, enrolmentStatus?: string) {
  const completed = row?.courseStatus === 'COMPLETED' || enrolmentStatus === 'COMPLETED';
  const percentage = row ? Number(row.progressPercentage) : 0;
  const status: CompletionStatus = completed ? 'COMPLETED' : percentage > 0 ? 'IN_PROGRESS' : 'NOT_STARTED';
  return {
    progressPercentage: percentage,
    completedLessons: row?.completedLessons ?? 0,
    totalLessons: row?.totalRequiredLessons ?? 0,
    completionStatus: status,
    completedAt: row?.completedAt ?? null,
  };
}

export type ResultState = 'IN_PROGRESS' | 'AWAITING_EVALUATION' | 'EVALUATED_NOT_RELEASED' | 'RELEASED';

/** Where an examination attempt stands. Marks may be shown only for RELEASED. */
export function examState(attempt: {
  attemptStatus: string;
  resultStatus: string;
  result?: { publishedAt: Date | null } | null;
}): ResultState {
  if (attempt.attemptStatus === 'IN_PROGRESS') return 'IN_PROGRESS';
  if (attempt.resultStatus === 'PUBLISHED' && attempt.result?.publishedAt) return 'RELEASED';
  if (attempt.result || attempt.resultStatus === 'EVALUATED' || attempt.resultStatus === 'HELD') return 'EVALUATED_NOT_RELEASED';
  return 'AWAITING_EVALUATION';
}

export type SubmissionState = 'NOT_SUBMITTED' | 'AWAITING_EVALUATION' | 'RETURNED_FOR_REVISION' | 'EVALUATED_NOT_RELEASED' | 'RELEASED';

export function submissionState(submission: {
  submissionStatus: string;
  evaluations: { evaluationStatus: string }[];
}): SubmissionState {
  if (submission.evaluations.some((e) => e.evaluationStatus === 'PUBLISHED')) return 'RELEASED';
  if (submission.submissionStatus === 'IN_PROGRESS') return 'NOT_SUBMITTED';
  if (submission.submissionStatus === 'RETURNED_FOR_REVISION') return 'RETURNED_FOR_REVISION';
  return submission.evaluations.length ? 'EVALUATED_NOT_RELEASED' : 'AWAITING_EVALUATION';
}

export const personName = (
  profile: { displayName: string | null; firstName: string; lastName: string | null } | null | undefined,
) => profile?.displayName || [profile?.firstName, profile?.lastName].filter(Boolean).join(' ') || null;

/** Share of `part` in `whole` as a percentage, or null when there is nothing to take a share of. */
export const rate = (part: number, whole: number) => (whole ? Math.round((part / whole) * 1000) / 10 : null);
