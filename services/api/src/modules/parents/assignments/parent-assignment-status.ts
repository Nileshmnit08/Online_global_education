import {
  AssignmentEvaluationRecord,
  AssignmentRecord,
  AssignmentSubmissionRecord,
} from '../../assignments/interfaces/assignments.interfaces';

export const PARENT_ASSIGNMENT_STATUSES = [
  'NOT_STARTED',
  'IN_PROGRESS',
  'OVERDUE',
  'REVISION_REQUIRED',
  'SUBMITTED',
  'UNDER_REVIEW',
  'GRADED',
] as const;
export type ParentAssignmentStatus = (typeof PARENT_ASSIGNMENT_STATUSES)[number];

export const PARENT_ASSIGNMENT_GROUPS = ['PENDING', 'SUBMITTED', 'GRADED', 'OVERDUE'] as const;
export type ParentAssignmentGroup = (typeof PARENT_ASSIGNMENT_GROUPS)[number];

/** Overdue work is still pending, as on the student pages. */
export function inGroup(status: ParentAssignmentStatus, group: ParentAssignmentGroup): boolean {
  if (group === 'GRADED') return status === 'GRADED';
  if (group === 'SUBMITTED') return status === 'SUBMITTED' || status === 'UNDER_REVIEW';
  if (group === 'OVERDUE') return status === 'OVERDUE';
  return ['NOT_STARTED', 'IN_PROGRESS', 'OVERDUE', 'REVISION_REQUIRED'].includes(status);
}

export interface AssignmentCounts {
  total: number;
  pending: number;
  submitted: number;
  graded: number;
  overdue: number;
}

/** total = pending + submitted + graded; overdue is the part of pending that is past due. */
export function countByStatus(items: { status: ParentAssignmentStatus }[]): AssignmentCounts {
  const of = (group: ParentAssignmentGroup) => items.filter((i) => inGroup(i.status, group)).length;
  return {
    total: items.length,
    pending: of('PENDING'),
    submitted: of('SUBMITTED'),
    graded: of('GRADED'),
    overdue: of('OVERDUE'),
  };
}

/**
 * What a parent is told about one assignment. `attempts` are newest first.
 * The newest attempt that was handed in decides; a draft started afterwards does not undo it.
 * An evaluation counts only once it is published, so "submitted" and "graded" stay apart.
 */
export function deriveProgress(
  assignment: Pick<AssignmentRecord, 'dueAt'>,
  attempts: AssignmentSubmissionRecord[],
  now = new Date(),
): {
  status: ParentAssignmentStatus;
  handedIn: AssignmentSubmissionRecord | null;
  released: AssignmentEvaluationRecord | null;
} {
  const live = attempts.filter((a) => a.submissionStatus !== 'CANCELLED');
  const handedIn =
    live.find(
      (a) => a.submittedAt && a.submissionStatus !== 'IN_PROGRESS' && a.submissionStatus !== 'NOT_STARTED',
    ) ?? null;

  if (!handedIn) {
    const status =
      assignment.dueAt < now
        ? 'OVERDUE'
        : live[0]?.submissionStatus === 'IN_PROGRESS'
          ? 'IN_PROGRESS'
          : 'NOT_STARTED';
    return { status, handedIn: null, released: null };
  }

  if (handedIn.submissionStatus === 'RETURNED_FOR_REVISION') {
    return { status: 'REVISION_REQUIRED', handedIn, released: null };
  }

  const released =
    (handedIn.evaluations ?? [])
      .filter((e) => e.evaluationStatus === 'PUBLISHED' && e.publishedAt)
      .sort((a, b) => b.publishedAt!.getTime() - a.publishedAt!.getTime())[0] ?? null;
  if (released) return { status: 'GRADED', handedIn, released };

  const reviewing = ['UNDER_REVIEW', 'EVALUATED'].includes(handedIn.submissionStatus);
  return { status: reviewing ? 'UNDER_REVIEW' : 'SUBMITTED', handedIn, released: null };
}
