// Response shapes of the student endpoints, and the rules that turn them into what is shown.

export interface LearningCourse {
  courseId: string;
  courseName: string;
  shortDescription: string | null;
  totalRequiredLessons: number;
  completedLessons: number;
  progressPercentage: number;
  courseStatus: string;
  lastAccessedAt?: string | null;
}
export interface CourseEnrolment { id: string; courseId: string; status: string; createdAt: string }
export interface Evaluation {
  publishedAt: string | null;
  marksObtained?: number;
  maximumMarks?: number;
  percentage?: number;
  feedback?: string | null;
}
export interface Submission {
  submissionStatus: string;
  submittedAt: string | null;
  isLate: boolean;
  attemptNumber?: number;
  updatedAt?: string;
  evaluations?: Evaluation[];
}
export interface Assignment {
  id: string;
  courseId: string;
  title: string;
  dueAt: string;
  startAt?: string;
  updatedAt?: string;
  maximumMarks?: number;
  latestSubmission: Submission | null;
}
export interface Examination {
  id: string;
  courseId: string | null;
  title: string;
  durationMinutes: number;
  startAt: string;
  endAt: string;
  status: string;
  subjectId?: string | null;
  description?: string | null;
  totalMarks?: number;
  passingMarks?: number;
  examinationPolicy?: { attemptLimit?: number; questions?: { marks: number; negativeMarks: number }[] } | null;
}
export interface LearningEvent { id: string; courseId: string; eventType: string; occurredAt: string }
export interface PlannerEvent { id: string; eventTitle: string; occurredAt: string }

export type Tone = 'neutral' | 'info' | 'good' | 'bad';

/** Maps the API's submission_status values to labels. Unknown values are shown as they are. */
const SUBMISSION_LABEL: Record<string, { label: string; tone: Tone }> = {
  IN_PROGRESS: { label: 'Draft', tone: 'info' },
  SUBMITTED: { label: 'Submitted', tone: 'good' },
  LATE_SUBMITTED: { label: 'Submitted late', tone: 'good' },
  RESUBMITTED: { label: 'Submitted', tone: 'good' },
  UNDER_REVIEW: { label: 'Under Review', tone: 'good' },
  EVALUATED: { label: 'Evaluated', tone: 'good' },
  RETURNED_FOR_REVISION: { label: 'Revision Required', tone: 'bad' },
};
const OPEN = new Set(['IN_PROGRESS', 'RETURNED_FOR_REVISION']);

/** Still needs work from the student. */
export const isPending = (a: Assignment) => !a.latestSubmission || OPEN.has(a.latestSubmission.submissionStatus);

export const submissionLabel = (status: string): { label: string; tone: Tone } => SUBMISSION_LABEL[status] ?? { label: status, tone: 'neutral' };

export function assignmentStatus(a: Assignment, now = new Date()): { label: string; tone: Tone } {
  const latest = a.latestSubmission;
  // Overdue means nothing was ever handed in: a later draft or a returned attempt has been.
  const neverSubmitted = !latest || (latest.submissionStatus === 'IN_PROGRESS' && (latest.attemptNumber ?? 1) === 1);
  if (neverSubmitted && new Date(a.dueAt) < now) return { label: 'Overdue', tone: 'bad' };
  return latest ? submissionLabel(latest.submissionStatus) : { label: 'Not Submitted', tone: 'neutral' };
}

export const pendingAssignments = (list: Assignment[]) =>
  list.filter(isPending).sort((a, b) => a.dueAt.localeCompare(b.dueAt));

const SCHEDULED_EXAM = new Set(['PUBLISHED', 'SCHEDULED', 'LIVE']);

export const upcomingExams = (list: Examination[], now = new Date()) =>
  list
    .filter((e) => SCHEDULED_EXAM.has(e.status) && new Date(e.endAt) > now)
    .sort((a, b) => a.startAt.localeCompare(b.startAt));

export function examStatus(e: Examination, now = new Date()): { label: string; tone: Tone } {
  if (e.status === 'RESULTS_PUBLISHED') return { label: 'Results published', tone: 'good' };
  if (new Date(e.endAt) <= now) return { label: 'Closed', tone: 'neutral' };
  if (new Date(e.startAt) <= now) return { label: 'Open now', tone: 'info' };
  return { label: 'Scheduled', tone: 'neutral' };
}

const ACTIVE_ENROLMENT = new Set(['ACTIVE', 'IN_PROGRESS', 'ENROLLED']);

export const activeEnrolments = (list: CourseEnrolment[]) => list.filter((e) => ACTIVE_ENROLMENT.has(e.status));

/**
 * Progress over every required lesson, so a long course counts for more than a short one.
 * Null when no course has required lessons: there is nothing to take a percentage of.
 */
export function lessonProgress(courses: LearningCourse[]) {
  const total = courses.reduce((sum, c) => sum + c.totalRequiredLessons, 0);
  if (!total) return null;
  const completed = courses.reduce((sum, c) => sum + Math.min(c.completedLessons, c.totalRequiredLessons), 0);
  return { completed, total, percentage: Math.round((completed / total) * 100) };
}

export interface Activity { id: string; title: string; occurredAt: string }

const LESSON_EVENT: Record<string, string> = { LESSON_STARTED: 'Started a lesson', LESSON_COMPLETED: 'Completed a lesson' };

/** Merges the timestamped records the API holds, newest first. */
export function recentActivity(
  source: {
    lessons?: LearningEvent[];
    planner?: PlannerEvent[];
    assignments?: Assignment[];
    enrolments?: CourseEnrolment[];
  },
  courseName: (courseId: string) => string,
  limit = 8,
): Activity[] {
  const items: Activity[] = [];
  for (const e of source.lessons ?? []) {
    const title = LESSON_EVENT[e.eventType];
    if (title) items.push({ id: `lesson-${e.id}`, title: `${title} in ${courseName(e.courseId)}`, occurredAt: e.occurredAt });
  }
  for (const e of source.planner ?? []) items.push({ id: `planner-${e.id}`, title: e.eventTitle, occurredAt: e.occurredAt });
  for (const a of source.assignments ?? []) {
    const s = a.latestSubmission;
    if (s?.submittedAt) items.push({ id: `submitted-${a.id}`, title: `Submitted “${a.title}”`, occurredAt: s.submittedAt });
    const evaluated = s?.evaluations?.find((v) => v.publishedAt)?.publishedAt;
    if (evaluated) items.push({ id: `evaluated-${a.id}`, title: `“${a.title}” was evaluated`, occurredAt: evaluated });
  }
  for (const e of source.enrolments ?? []) {
    items.push({ id: `enrolled-${e.id}`, title: `Enrolled in ${courseName(e.courseId)}`, occurredAt: e.createdAt });
  }
  return items.sort((a, b) => b.occurredAt.localeCompare(a.occurredAt)).slice(0, limit);
}

export const formatWhen = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

export interface SubjectProgress { subject: string; completed: number; total: number }

/** Lesson counts added up per subject. Courses without a subject or required lessons are left out. */
export function subjectProgress(courses: LearningCourse[], subjectOf: (courseId: string) => string | null | undefined) {
  const bySubject = new Map<string, SubjectProgress>();
  for (const c of courses) {
    const subject = subjectOf(c.courseId);
    if (!subject || !c.totalRequiredLessons) continue;
    const row = bySubject.get(subject) ?? { subject, completed: 0, total: 0 };
    row.completed += Math.min(c.completedLessons, c.totalRequiredLessons);
    row.total += c.totalRequiredLessons;
    bySubject.set(subject, row);
  }
  return [...bySubject.values()].sort((a, b) => a.subject.localeCompare(b.subject));
}
