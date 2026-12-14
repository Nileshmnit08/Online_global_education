// Assignment and submission shapes, and the rules the assignment pages apply to them.
// Everything here only decides what to offer; the API stays the authority on what is accepted.
import { assignmentStatus, isPending, type Assignment, type Submission } from './student';

export interface SubmissionFile { resourceId: string; displayName: string; fileCategory: string; sequenceNumber: number }
export interface RevisionRequest { id: string; revisionInstructions: string; requestedAt: string }
export interface Attempt extends Submission {
  id: string;
  assignmentId: string;
  attemptNumber: number;
  writtenAnswer: string | null;
  submissionComments: string | null;
  files?: SubmissionFile[];
  revisionRequests?: RevisionRequest[];
}
export interface AssignmentDetail extends Omit<Assignment, 'latestSubmission'> {
  startAt: string;
  maximumMarks: number;
  description: string | null;
  instructions: string | null;
  allowLateSubmission: boolean;
  allowResubmission: boolean;
  maximumAttempts: number;
  resources: { id: string; resourceId: string; displayTitle: string | null }[];
  attempts: Attempt[];
}

export const isDraft = (s: Submission) => s.submissionStatus === 'IN_PROGRESS';
/** Newest first. Drafts have not been handed in, so they are not part of the history. */
export const submittedAttempts = (attempts: Attempt[]) => attempts.filter((a) => !isDraft(a)).sort((a, b) => b.attemptNumber - a.attemptNumber);
export const latestOf = (detail: AssignmentDetail) => [...detail.attempts].sort((a, b) => b.attemptNumber - a.attemptNumber)[0] ?? null;

/** The API only sends released evaluations; one without a release time is still never shown. */
export const releasedEvaluation = (s: Submission | null | undefined) =>
  [...(s?.evaluations ?? [])].filter((e) => e.publishedAt).sort((a, b) => b.publishedAt!.localeCompare(a.publishedAt!))[0] ?? null;

// ---------------------------------------------------------------------------
// List
// ---------------------------------------------------------------------------

export type AssignmentFilter = 'ALL' | 'PENDING' | 'SUBMITTED' | 'UNDER_REVIEW' | 'EVALUATED' | 'OVERDUE';
export type AssignmentSort = 'deadline' | 'assigned' | 'updated';

/** Pending includes overdue work, matching the dashboard figure. */
export function matchesFilter(a: Assignment, filter: AssignmentFilter, now = new Date()) {
  const status = a.latestSubmission?.submissionStatus;
  if (filter === 'ALL') return true;
  if (filter === 'PENDING') return isPending(a);
  if (filter === 'UNDER_REVIEW') return status === 'UNDER_REVIEW';
  if (filter === 'EVALUATED') return status === 'EVALUATED';
  if (filter === 'OVERDUE') return assignmentStatus(a, now).label === 'Overdue';
  return !isPending(a) && status !== 'EVALUATED';
}

const lastChange = (a: Assignment) => [a.updatedAt, a.latestSubmission?.updatedAt].filter(Boolean).sort().at(-1) ?? '';

export function selectAssignments(
  list: Assignment[],
  { search, filter, sort, courseText }: { search: string; filter: AssignmentFilter; sort: AssignmentSort; courseText: (courseId: string) => string },
  now = new Date(),
) {
  const term = search.trim().toLowerCase();
  const compare: Record<AssignmentSort, (a: Assignment, b: Assignment) => number> = {
    // Upcoming deadlines first, soonest at the top; then past ones, most recent first.
    deadline: (a, b) => {
      const [pastA, pastB] = [new Date(a.dueAt) < now, new Date(b.dueAt) < now];
      if (pastA !== pastB) return pastA ? 1 : -1;
      return pastA ? b.dueAt.localeCompare(a.dueAt) : a.dueAt.localeCompare(b.dueAt);
    },
    assigned: (a, b) => (b.startAt ?? '').localeCompare(a.startAt ?? ''),
    updated: (a, b) => lastChange(b).localeCompare(lastChange(a)),
  };
  return list
    .filter((a) => matchesFilter(a, filter, now) && (!term || `${a.title} ${courseText(a.courseId)}`.toLowerCase().includes(term)))
    .sort(compare[sort]);
}

// ---------------------------------------------------------------------------
// Whether to offer a submission
// ---------------------------------------------------------------------------

export function eligibility(detail: AssignmentDetail, now = new Date()) {
  const submitted = submittedAttempts(detail.attempts);
  const draft = detail.attempts.find(isDraft) ?? null;
  const remaining = Math.max(0, detail.maximumAttempts - submitted.length);
  const late = now > new Date(detail.dueAt);
  const returned = submitted[0]?.submissionStatus === 'RETURNED_FOR_REVISION';
  const reason =
    now < new Date(detail.startAt) ? 'Submissions have not opened yet.'
    : !remaining ? 'You have used all your submission attempts.'
    : submitted.length && !detail.allowResubmission && !returned ? 'Resubmission is not allowed for this assignment.'
    : late && !detail.allowLateSubmission ? 'The deadline has passed and late submissions are not accepted.'
    : null;
  return { allowed: reason === null, reason, draft, late, remaining, attempt: submitted.length + 1, resubmitting: submitted.length > 0 };
}

// ---------------------------------------------------------------------------
// Files
// ---------------------------------------------------------------------------

const MB = 1024 * 1024;
// Types and limits mirror the API's own checks for each resource type.
const FILE_TYPES: Record<string, { mimeType: string; resourceType: 'PDF' | 'WORKSHEET' | 'IMAGE'; maxBytes: number }> = {
  pdf: { mimeType: 'application/pdf', resourceType: 'PDF', maxBytes: 50 * MB },
  doc: { mimeType: 'application/msword', resourceType: 'WORKSHEET', maxBytes: 50 * MB },
  docx: { mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', resourceType: 'WORKSHEET', maxBytes: 50 * MB },
  jpg: { mimeType: 'image/jpeg', resourceType: 'IMAGE', maxBytes: 15 * MB },
  jpeg: { mimeType: 'image/jpeg', resourceType: 'IMAGE', maxBytes: 15 * MB },
  png: { mimeType: 'image/png', resourceType: 'IMAGE', maxBytes: 15 * MB },
};
export const ACCEPT = Object.keys(FILE_TYPES).map((ext) => `.${ext}`).join(',');
export const FORMATS_TEXT = 'PDF, DOC and DOCX up to 50 MB; JPG and PNG up to 15 MB';
export const MAX_FILES = 50;

export function checkFile(file: { name: string; type: string; size: number }) {
  const rule = FILE_TYPES[file.name.split('.').pop()?.toLowerCase() ?? ''];
  if (!rule || !file.name.includes('.')) return { error: 'This file type is not accepted.' };
  // Some systems report no type; a type that contradicts the extension is refused.
  if (file.type && file.type !== rule.mimeType) return { error: 'The file’s contents do not match its extension.' };
  if (!file.size) return { error: 'This file is empty.' };
  if (file.size > rule.maxBytes) return { error: `This file is larger than ${rule.maxBytes / MB} MB.` };
  return { error: null, ...rule, fileCategory: rule.resourceType === 'IMAGE' ? 'IMAGE' : 'DOCUMENT' };
}

// ---------------------------------------------------------------------------
// Dates
// ---------------------------------------------------------------------------

/** In the time zone from the student's profile, always naming the zone. */
export function formatDeadline(iso: string, timeZone?: string | null) {
  const options: Intl.DateTimeFormatOptions = { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' };
  try {
    return new Date(iso).toLocaleString(undefined, { ...options, timeZone: timeZone || undefined });
  } catch {
    return new Date(iso).toLocaleString(undefined, options);
  }
}
