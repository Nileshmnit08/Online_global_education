// Pure rules for tutor assignment evaluation. Everything here mirrors what the API enforces
// (assignments.service: evaluateSubmission / returnSubmissionForRevision) or says plainly when the API
// does not. Nothing invents a state, a field or a permission.

import {
  EVALUABLE, studentLabel, type SubmissionEvaluation, type SubmissionRow, type TutorAssignment, type TutorSubmission,
} from '@/lib/tutor';

export const FEEDBACK_MAX = 4000;
export const NOTES_MAX = 4000;
export const REVISION_MAX = 4000;

// ------------------------------------------------------------------ states

export const SUBMISSION_STATE: Record<string, string> = {
  IN_PROGRESS: 'Student is working on it', SUBMITTED: 'Awaiting evaluation', LATE_SUBMITTED: 'Awaiting evaluation (late)',
  RESUBMITTED: 'Resubmitted, awaiting evaluation', UNDER_REVIEW: 'Under review', EVALUATED: 'Evaluated', RETURNED_FOR_REVISION: 'Revision requested',
};
export const stateLabel = (s: string) => SUBMISSION_STATE[s] ?? s.replace(/_/g, ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase());

export const isDraft = (e: SubmissionEvaluation) => e.evaluationStatus === 'DRAFT';
export const isPublished = (e: SubmissionEvaluation) => e.evaluationStatus === 'PUBLISHED';
export const publishedEvaluation = (s: TutorSubmission) => s.evaluations.find(isPublished) ?? null;
export const draftEvaluation = (s: TutorSubmission) => s.evaluations.find(isDraft) ?? null;

export type Evaluability = { ok: true } | { ok: false; reason: string };
/**
 * Whether the tutor may start an evaluation. The API accepts SUBMITTED, LATE_SUBMITTED, RESUBMITTED and
 * UNDER_REVIEW. The database also allows one evaluation row per submission, so a submission that already
 * carries one (draft or published) can never be evaluated again.
 */
export function evaluability(s: TutorSubmission): Evaluability {
  if (s.submissionStatus === 'EVALUATED' || publishedEvaluation(s)) return { ok: false, reason: 'This submission has already been evaluated. Published evaluations cannot be changed.' };
  if (draftEvaluation(s)) return { ok: false, reason: 'A draft evaluation was saved earlier. The system cannot edit or publish a saved draft, so this submission cannot be evaluated here. Ask the platform team to resolve it.' };
  if (s.submissionStatus === 'RETURNED_FOR_REVISION') return { ok: false, reason: 'Revision was requested. Wait for the student to resubmit; the new attempt can then be evaluated.' };
  if (s.submissionStatus === 'IN_PROGRESS') return { ok: false, reason: 'The student has not submitted this attempt yet.' };
  if (!EVALUABLE.includes(s.submissionStatus)) return { ok: false, reason: 'This submission is not in a state that can be evaluated.' };
  return { ok: true };
}

/**
 * Revision is offered only where the assignment allows resubmission and the student still has attempts.
 * The API does not check any of this itself (it will return an evaluated or in-progress attempt), so the
 * screen is the only guard and says so in the report.
 */
export function revisionEligibility(assignment: TutorAssignment, s: TutorSubmission, attemptsOfStudent: TutorSubmission[]): Evaluability {
  if (!EVALUABLE.includes(s.submissionStatus)) {
    return { ok: false, reason: s.submissionStatus === 'EVALUATED' ? 'A published evaluation cannot be reopened.' : 'Revision can only be requested on a submitted attempt that is awaiting evaluation.' };
  }
  if (assignment.allowResubmission === false) return { ok: false, reason: 'This assignment does not allow resubmission.' };
  const max = assignment.maximumAttempts;
  if (typeof max === 'number' && attemptsOfStudent.length >= max) return { ok: false, reason: `The student has used all ${max} allowed attempts.` };
  if ((s.revisionRequests ?? []).some((r) => r.status === 'OPEN')) return { ok: false, reason: 'A revision has already been requested on this attempt.' };
  return { ok: true };
}

// ------------------------------------------------------------------ marks and feedback

/** Strict decimal: digits with at most two decimals. No exponent, sign, separator or text. */
const MARKS = /^\d+(\.\d{1,2})?$/;
export function parseMarks(raw: string): number | null {
  const t = raw.trim();
  return MARKS.test(t) ? Number(t) : null;
}
/** The message for an invalid mark, or '' when it can be sent. The server enforces the same limits. */
export function validateMarks(raw: string, max: number): string {
  const t = raw.trim();
  if (!t) return 'Enter the marks awarded.';
  if (t.startsWith('-')) return 'Marks cannot be negative.';
  const n = parseMarks(t);
  if (n === null) return 'Marks must be a number with at most two decimal places.';
  if (n > max) return `Marks cannot be more than the maximum of ${max}.`;
  return '';
}
export const percentageOf = (marks: number, max: number) => (max > 0 ? Number(((marks / max) * 100).toFixed(2)) : 0);

export function validateText(text: string, limit: number, label: string): string {
  return text.trim().length > limit ? `${label} must be at most ${limit} characters (now ${text.trim().length}).` : '';
}
export function validateRevision(text: string): string {
  const t = text.trim();
  if (!t) return 'Tell the student what to change.';
  return t.length > REVISION_MAX ? `Instructions must be at most ${REVISION_MAX} characters.` : '';
}

/** Always sends `publish` explicitly: the API's default is to publish, so omitting it would publish by accident. */
export function evaluationBody(marks: number, feedback: string, privateNotes: string) {
  const f = feedback.trim();
  const n = privateNotes.trim();
  return { marksObtained: marks, publish: true as const, ...(f ? { feedback: f } : {}), ...(n ? { privateNotes: n } : {}) };
}

// ------------------------------------------------------------------ files

export type FileKind = 'pdf' | 'image' | 'office' | 'other';
const EXT = (name: string) => name.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] ?? '';
export const FILE_TYPE_NOTE = 'PDF, Word, PowerPoint, JPG and PNG files are supported.';
export function fileKind(name: string, mime?: string | null): FileKind {
  const ext = EXT(name);
  const m = (mime ?? '').toLowerCase();
  if (ext === 'pdf' || m === 'application/pdf') return 'pdf';
  if (['jpg', 'jpeg', 'png'].includes(ext) || m === 'image/jpeg' || m === 'image/png') return 'image';
  if (['doc', 'docx', 'ppt', 'pptx'].includes(ext) || /(msword|wordprocessingml|powerpoint|presentationml)/.test(m)) return 'office';
  return 'other';
}
/** PDFs and images open in the browser's own viewer. Office files are download-only: no preview service exists. */
export const browserPreviewable = (k: FileKind) => k === 'pdf' || k === 'image';
export function kindMessage(k: FileKind): string {
  if (k === 'office') return 'Word and PowerPoint files cannot be previewed in the browser. Download the file to review it.';
  if (k === 'other') return `This file type cannot be previewed. ${FILE_TYPE_NOTE} You can still download it.`;
  return '';
}
/** Message for a refused file request. The raw API text mentions internals, so the common causes are rewritten. */
export function fileError(status: number, message: string): string {
  if (/scanStatus/i.test(message)) return 'This file cannot be opened yet: its security scan has not finished or did not pass.';
  if (status === 404) return 'This file no longer exists.';
  if (status === 403) return 'You are not allowed to open this file.';
  if (status === 0) return message;
  return message || 'The file could not be opened. Try again.';
}

// ------------------------------------------------------------------ assignment overview

export type AssignmentFilter = 'all' | 'pending' | 'working' | 'evaluated' | 'revision';
export const FILTERS: [AssignmentFilter, string][] = [['all', 'All assignments'], ['pending', 'Pending review'], ['working', 'In progress'], ['evaluated', 'Evaluated'], ['revision', 'Revision requested']];

export interface AssignmentSummary {
  assignment: TutorAssignment; submitted: number; pending: number; working: number; evaluated: number; revision: number;
}
/** "Total submissions" counts attempts a student has handed in; attempts still in progress are counted separately. */
export function summarise(assignments: TutorAssignment[], rows: SubmissionRow[]): AssignmentSummary[] {
  return assignments.map((assignment) => {
    const subs = rows.filter((r) => r.assignment.id === assignment.id).map((r) => r.submission);
    return {
      assignment,
      submitted: subs.filter((s) => s.submissionStatus !== 'IN_PROGRESS').length,
      pending: subs.filter((s) => EVALUABLE.includes(s.submissionStatus)).length,
      working: subs.filter((s) => s.submissionStatus === 'IN_PROGRESS').length,
      evaluated: subs.filter((s) => s.submissionStatus === 'EVALUATED').length,
      revision: subs.filter((s) => s.submissionStatus === 'RETURNED_FOR_REVISION').length,
    };
  });
}
export function filterSummaries(list: AssignmentSummary[], filter: AssignmentFilter, q: string): AssignmentSummary[] {
  const needle = q.trim().toLowerCase();
  return list
    .filter((x) => !needle || x.assignment.title.toLowerCase().includes(needle))
    .filter((x) => filter === 'all' || (filter === 'pending' && x.pending > 0) || (filter === 'working' && x.working > 0)
      || (filter === 'evaluated' && x.evaluated > 0) || (filter === 'revision' && x.revision > 0));
}
export const totals = (list: AssignmentSummary[]) => ({
  pending: list.reduce((n, x) => n + x.pending, 0), evaluated: list.reduce((n, x) => n + x.evaluated, 0), revision: list.reduce((n, x) => n + x.revision, 0),
});

/** All attempts one student has made on one assignment, oldest first. */
export const attemptsOf = (rows: TutorSubmission[], studentId: string) => rows.filter((s) => s.studentId === studentId).sort((a, b) => a.attemptNumber - b.attemptNumber);

// ------------------------------------------------------------------ evaluation history

export interface EvaluationRow { evaluation: SubmissionEvaluation & { id: string }; submission: TutorSubmission; assignment: TutorAssignment }
const at = (e: SubmissionEvaluation) => e.evaluatedAt ?? e.publishedAt ?? e.createdAt ?? '';
export const evaluationDate = at;

/** Only evaluations written by this tutor. Other evaluators' work on the same assignment is not listed. */
export function evaluationRows(rows: SubmissionRow[], evaluatorId: string | undefined): EvaluationRow[] {
  if (!evaluatorId) return [];
  return rows
    .flatMap(({ submission, assignment }) => submission.evaluations
      .filter((e): e is SubmissionEvaluation & { id: string } => !!e.id && e.evaluatorId === evaluatorId)
      .map((evaluation) => ({ evaluation, submission, assignment })))
    .sort((a, b) => Date.parse(at(b.evaluation)) - Date.parse(at(a.evaluation)));
}
export interface EvaluationFilter { q: string; courseId: string; status: string; from: string; to: string }
export const NO_FILTER: EvaluationFilter = { q: '', courseId: '', status: '', from: '', to: '' };
export function filterEvaluations(rows: EvaluationRow[], f: EvaluationFilter): EvaluationRow[] {
  const q = f.q.trim().toLowerCase();
  const from = f.from ? new Date(`${f.from}T00:00:00`).getTime() : null;
  const to = f.to ? new Date(`${f.to}T23:59:59.999`).getTime() : null;
  return rows.filter(({ evaluation: e, submission, assignment }) => {
    const t = Date.parse(at(e));
    return (!q || assignment.title.toLowerCase().includes(q) || studentLabel(submission.studentId).toLowerCase().includes(q) || submission.studentId.toLowerCase().startsWith(q))
      && (!f.courseId || assignment.courseId === f.courseId)
      && (!f.status || e.evaluationStatus === f.status)
      && (from === null || t >= from) && (to === null || t <= to);
  });
}
export const evaluationState = (e: SubmissionEvaluation) => (isPublished(e) ? 'Published' : isDraft(e) ? 'Draft' : (e.evaluationStatus ?? 'Unknown'));
