// Pure rules for the tutor's student pages (EDU-WEB-012, EDU-WEB-021). The platform tells a tutor little about a
// student: their name and academic id and, for each of the tutor's courses, the enrolment date and lesson progress;
// attendance comes from the tutor's own class registers. No email, phone, guardian details, photo or grade level, no
// per-exam results and no activity feed. Everything else here is built from the
// analytics overview and the submissions of the tutor's own assignments. A value the API does not supply stays null
// and the screens say it is unavailable.
import { studentLabel, type Learner, type SubmissionEvaluation, type SubmissionRow, type TutorStudentRecord, type TutorSubmission } from '@/lib/tutor';

export interface StudentOverview extends Learner {
  lessonsCompleted: number; assignmentSubmissionRate: number | null; assignmentAveragePercentage: number | null; examinationAveragePercentage: number | null;
  activeLearningDays: number; totalLearningMinutes: number; dataFreshnessAt: string;
}
export interface AssignmentStats { assignedCount: number; submittedCount: number; pendingCount: number; lateCount: number; evaluatedCount: number; submissionRate: number | null; averageMarksPercentage: number | null }
export interface ExamStats { attemptedCount: number; averageScorePercentage: number | null; highestScorePercentage: number | null; lowestScorePercentage: number | null; passPercentage: number | null }
export interface SubjectProgress { subjectId: string; subjectName: string; assessmentAverage: number | null; completedLessons: number; totalRequiredLessons: number; learningMinutes: number; performanceCategory?: string }
/** Name and academic id only: tutors are never sent a student's email, phone or guardian details (EDU-TUTOR-E2E-004). */
export interface StudentIdentity { name: string | null; academicId: string | null }
export interface StudentDetail { overview: StudentOverview; subjects?: SubjectProgress[]; assignments?: AssignmentStats; examinations?: ExamStats; student?: StudentIdentity }

export const pct = (v: number | null | undefined) => (v === null || v === undefined ? 'Not available' : `${Number(v.toFixed(1))}%`);
export const dateTime = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : 'Not recorded');
export const dateOnly = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleDateString(undefined, { dateStyle: 'medium' }) : 'No due date');
const ts = (iso: string | null | undefined) => (iso ? Date.parse(iso) : 0);

// ------------------------------------------------------------------ roster

export type ProgressBand = 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETE' | 'UNKNOWN';
export const BAND_LABEL: Record<ProgressBand, string> = { NOT_STARTED: 'Not started', IN_PROGRESS: 'In progress', COMPLETE: 'Complete', UNKNOWN: 'Not available' };
export const progressBand = (completion: number | null): ProgressBand => (completion === null ? 'UNKNOWN' : completion <= 0 ? 'NOT_STARTED' : completion >= 100 ? 'COMPLETE' : 'IN_PROGRESS');

export interface RosterRow {
  studentId: string; label: string; courseIds: string[]; completion: number | null; lessonsCompleted: number | null; band: ProgressBand;
  records: TutorStudentRecord[]; // one per course of this tutor's that the student is on
  attention: Indicator[] | null; // null: the submissions needed to judge could not be loaded
}
export function rosterRows(learners: Learner[], byCourse: Map<string, string[]>, work: SubmissionRow[] | null, now: number, records: TutorStudentRecord[] = []): RosterRow[] {
  return learners.map((l) => {
    const o = l as Partial<StudentOverview>;
    const own = records.filter((r) => r.studentId === l.studentId);
    return {
      studentId: l.studentId, label: own.find((r) => r.name)?.name ?? studentLabel(l.studentId), records: own,
      courseIds: [...byCourse].filter(([, ids]) => ids.includes(l.studentId)).map(([id]) => id),
      completion: l.courseCompletionPercentage, lessonsCompleted: o.lessonsCompleted ?? null, band: progressBand(l.courseCompletionPercentage),
      attention: work ? attentionFor(workOf(work, l.studentId), now) : null,
    };
  });
}

export type StudentSort = 'id' | 'progress' | 'attention';
export interface RosterFilter { q: string; courseId: string; band: '' | ProgressBand; attention: '' | 'FLAGGED' | 'CLEAR'; sort: StudentSort }

// EDU-PERF-006: the student list is one page of the API's roster (search, filters and order are the API's).
export const TUTOR_ROSTER = '/tutors/me/students/roster';
/** Students shown per page. The browser never holds or renders more than this many rows. */
export const ROSTER_PAGE_SIZE = 25;
/**
 * The request for one page. Parameters appear in a fixed order and empty ones are left out, so the same view always
 * has the same path (and so the same cache entry), and typing then deleting a letter does not make a new request.
 */
export function rosterPath(f: RosterFilter, page: number, pageSize = ROSTER_PAGE_SIZE) {
  const p = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
  const q = f.q.trim();
  if (q) p.set('q', q);
  if (f.courseId) p.set('courseId', f.courseId);
  if (f.band) p.set('band', f.band);
  if (f.attention) p.set('attention', f.attention);
  if (f.sort !== 'id') p.set('sort', f.sort);
  return `${TUTOR_ROSTER}?${p.toString()}`;
}
export function filterRoster(rows: RosterRow[], f: RosterFilter, courseName: (id: string) => string): RosterRow[] {
  const q = f.q.trim().toLowerCase();
  const list = rows.filter((r) => {
    if (q && !(r.label.toLowerCase().includes(q) || r.studentId.toLowerCase().startsWith(q) || r.courseIds.some((c) => courseName(c).toLowerCase().includes(q)))) return false;
    if (f.courseId && !r.courseIds.includes(f.courseId)) return false;
    if (f.band && r.band !== f.band) return false;
    if (f.attention === 'FLAGGED' && !(r.attention && r.attention.length)) return false;
    if (f.attention === 'CLEAR' && !(r.attention && !r.attention.length)) return false;
    return true;
  });
  const flagged = (r: RosterRow) => r.attention?.length ?? 0;
  return list.sort((a, b) => {
    if (f.sort === 'progress') return (b.completion ?? -1) - (a.completion ?? -1) || a.studentId.localeCompare(b.studentId);
    if (f.sort === 'attention') return flagged(b) - flagged(a) || a.studentId.localeCompare(b.studentId);
    return a.label.localeCompare(b.label) || a.studentId.localeCompare(b.studentId);
  });
}

// ------------------------------------------------------------------ one student's work (tutor's own assignments only)

export const workOf = (rows: SubmissionRow[], studentId: string) => rows.filter((r) => r.submission.studentId === studentId);
export const isSubmitted = (s: TutorSubmission) => s.submissionStatus !== 'IN_PROGRESS' && !!s.submittedAt;

/** Published evaluations only: a draft, and the tutor's private notes, are never shown outside the evaluation screens. */
export const publishedEvaluation = (s: TutorSubmission): SubmissionEvaluation | null => {
  const list = (s.evaluations ?? []).filter((e) => e.evaluationStatus === 'PUBLISHED').sort((a, b) => ts(b.publishedAt ?? b.evaluatedAt) - ts(a.publishedAt ?? a.evaluatedAt));
  return list[0] ?? null;
};
export const evaluationStatus = (s: TutorSubmission) => (publishedEvaluation(s) ? 'Published' : (s.evaluations ?? []).length ? 'Draft, not released' : s.submissionStatus === 'RETURNED_FOR_REVISION' ? 'Returned for revision' : isSubmitted(s) ? 'Awaiting evaluation' : 'Not applicable');

export const SUBMISSION_LABEL: Record<string, string> = {
  IN_PROGRESS: 'Not submitted', SUBMITTED: 'Submitted', LATE_SUBMITTED: 'Submitted late', RESUBMITTED: 'Resubmitted', UNDER_REVIEW: 'Under review', EVALUATED: 'Evaluated', RETURNED_FOR_REVISION: 'Returned for revision',
};
export const submissionLabel = (s: string) => SUBMISSION_LABEL[s] ?? s.replace(/_/g, ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase());

// ------------------------------------------------------------------ attention indicators

/**
 * Rules, stated plainly so a tutor can check them. They use only records the tutor can already read, flag nothing
 * about ability, and say what they cannot see. There is no configured academic rule in the platform to use instead.
 */
export const OVERDUE_MIN = 2;
export const LATE_MIN = 2;
export const RULES: { id: IndicatorId; text: string }[] = [
  { id: 'OVERDUE', text: `${OVERDUE_MIN} or more assignments started, not handed in, and past their due date.` },
  { id: 'LATE', text: `${LATE_MIN} or more submissions handed in after the due date.` },
  { id: 'REVISION', text: 'Work you returned for revision that the student has not resubmitted.' },
];
export const NOT_ASSESSABLE = [
  'Attendance: the platform records none.',
  'Recent learning activity: the platform does not show a student’s last activity to tutors.',
  'Examination trend: tutors get only summary figures, not each result.',
  'Assignments a student has not opened: no record exists until work is started.',
];
export type IndicatorId = 'OVERDUE' | 'LATE' | 'REVISION';
export interface Evidence { text: string; href?: string }
export interface Indicator { id: IndicatorId; title: string; evidence: Evidence[] }

export function attentionFor(work: SubmissionRow[], now: number): Indicator[] {
  const link = (r: SubmissionRow) => `/tutor/submissions/${r.submission.id}?assignmentId=${r.assignment.id}`;
  const overdue = work.filter((r) => !isSubmitted(r.submission) && r.submission.submissionStatus === 'IN_PROGRESS' && r.assignment.dueAt && Date.parse(r.assignment.dueAt) < now);
  const late = work.filter((r) => isSubmitted(r.submission) && r.submission.isLate);
  const revision = work.filter((r) => r.submission.submissionStatus === 'RETURNED_FOR_REVISION');
  const out: Indicator[] = [];
  if (overdue.length >= OVERDUE_MIN) out.push({ id: 'OVERDUE', title: `${overdue.length} assignments past their due date and not handed in`, evidence: overdue.map((r) => ({ text: `${r.assignment.title}, due ${dateOnly(r.assignment.dueAt)}`, href: link(r) })) });
  if (late.length >= LATE_MIN) out.push({ id: 'LATE', title: `${late.length} submissions handed in late`, evidence: late.map((r) => ({ text: `${r.assignment.title}, submitted ${dateTime(r.submission.submittedAt)}`, href: link(r) })) });
  if (revision.length) out.push({ id: 'REVISION', title: `${revision.length} ${revision.length === 1 ? 'assignment' : 'assignments'} returned for revision`, evidence: revision.map((r) => ({ text: `${r.assignment.title}, attempt ${r.submission.attemptNumber}`, href: link(r) })) });
  return out;
}

// ------------------------------------------------------------------ activity

export interface TimelineEvent { key: string; at: string; kind: 'SUBMITTED' | 'EVALUATED' | 'REVISION'; text: string; href: string }
/** Events with a real timestamp from the student's submissions, newest first. Nothing is inferred. */
export function timeline(work: SubmissionRow[]): TimelineEvent[] {
  const out: TimelineEvent[] = [];
  for (const r of work) {
    const href = `/tutor/submissions/${r.submission.id}?assignmentId=${r.assignment.id}`;
    const s = r.submission;
    if (isSubmitted(s) && s.submittedAt) out.push({ key: `${s.id}-s`, at: s.submittedAt, kind: 'SUBMITTED', text: `${s.isLate ? 'Submitted late' : 'Submitted'}: ${r.assignment.title} (attempt ${s.attemptNumber})`, href });
    for (const [i, e] of (s.evaluations ?? []).entries()) {
      const at = e.publishedAt;
      if (e.evaluationStatus === 'PUBLISHED' && at) out.push({ key: `${s.id}-e${i}`, at, kind: 'EVALUATED', text: `Evaluation released: ${r.assignment.title}`, href });
    }
    for (const v of s.revisionRequests ?? []) out.push({ key: `${s.id}-r${v.id}`, at: v.requestedAt, kind: 'REVISION', text: `Revision requested: ${r.assignment.title}${v.resolvedAt ? ' (resubmitted)' : ''}`, href });
  }
  return out.sort((a, b) => ts(b.at) - ts(a.at));
}
