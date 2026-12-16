// Pure helpers for the tutor portal. The API has no tutor dashboard, course list, student list or
// class endpoint, so these join what it does expose. Nothing here invents data: a value the API
// does not supply stays null and the screens say it is unavailable.

export interface TutorProfile {
  id: string; professionalDisplayName: string | null; headline: string | null; professionalBio: string | null;
  experienceYears: number | null; verificationStatus: string; profileStatus: string; currentDesignation: string | null;
  organisationName: string | null; city: string | null; timezone: string | null; profilePhotoReference: string | null;
  profileCompletionPercentage: number; updatedAt?: string;
}
export interface Expertise { id: string; subjectId: string; courseId: string | null; educationLevelId: string | null; expertiseDescription: string | null; experienceYears: number | null }
export interface Qualification { id: string; qualificationName: string; institutionName: string; specialisation: string | null; completionYear: number | null; verificationStatus: string }
export interface Experience { id: string; organisationName: string; designation: string; startDate: string; endDate: string | null; currentlyWorking: boolean; description?: string | null }
export interface TeachingLanguage { languageCode: string; proficiencyLevel: string; isPrimary: boolean }
export interface TutorProfileData {
  profile: TutorProfile; categories: Record<string, unknown>[]; qualifications: Qualification[]; experiences: Experience[];
  expertise: Expertise[]; languages: TeachingLanguage[]; completion: { percentage: number; missingItems: string[] };
}
export interface CourseDetail { id: string; courseName: string; shortDescription: string | null; subjectName: string | null; educationLevelName: string | null; difficultyLevel: string | null; status: string }
export interface Learner { studentId: string; hasSufficientData: boolean; overallPerformanceScore: number | null; overallCategory: string | null; courseCompletionPercentage: number | null; totalCoursesEnrolled: number | null }
export interface CourseLearners { courseId: string; learnerCount: number; learners: Learner[] }
export interface TutorWorkspaceCourse { courseId: string; title: string; status: string; updatedAt: string; enrolledCount: number; lessonCount?: number; estimatedDurationHours?: number; subjectName?: string | null; educationLevelName?: string | null; difficultyLevel?: string | null; shortDescription?: string | null; moduleCount?: number; workingVersionStatus?: string | null; contentLessons?: number; lessonsWithContent?: number }
export interface TutorStudentRecord {
  studentId: string; name: string | null; courseId: string; courseTitle: string; enrolledAt: string;
  completedLessons: number; totalLessons: number; completionStatus: 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED';
}
export const COMPLETION_LABEL = { NOT_STARTED: 'Not started', IN_PROGRESS: 'In progress', COMPLETED: 'Completed' } as const;
export interface TutorAssignment {
  id: string; courseId: string; title: string; status: string; dueAt: string | null; maximumMarks: number | null;
  description?: string | null; instructions?: string | null; assignmentType?: string; passingMarks?: number | null; startAt?: string | null;
  allowResubmission?: boolean; maximumAttempts?: number; allowLateSubmission?: boolean; createdBy?: string;
}
/** Tutor view of an evaluation (privateNotes and drafts are included for the tutor, never for students). */
export interface SubmissionEvaluation {
  id?: string; submissionId?: string; evaluatorId?: string; marksObtained?: number; maximumMarks?: number; percentage?: number;
  feedback?: string | null; privateNotes?: string | null;
  evaluationStatus?: string; publishedAt?: string | null; evaluatedAt?: string | null; createdAt?: string;
}
export interface SubmissionFile { id: string; submissionId: string; resourceId: string; fileCategory: string; displayName: string; sequenceNumber: number }
export interface RevisionRequest { id: string; submissionId: string; evaluatorId: string; revisionInstructions: string; requestedAt: string; resolvedAt: string | null; status: string }
export interface TutorSubmission {
  id: string; assignmentId: string; studentId: string; attemptNumber: number; submissionStatus: string; submittedAt: string | null; isLate: boolean; evaluations: SubmissionEvaluation[];
  writtenAnswer?: string | null; submissionComments?: string | null; files?: SubmissionFile[]; revisionRequests?: RevisionRequest[];
}

/** What the dashboard needs from the tutor's assignments and students, totalled by the API (EDU-PERF-006). */
export interface DashboardSummary {
  students: { total: number };
  assignments: { total: number };
  submissions: { total: number; pendingEvaluation: number; byStatus: Record<string, number> };
  pendingEvaluations: { submissionId: string; assignmentId: string; assignmentTitle: string; studentId: string; submittedAt: string | null; isLate: boolean; submissionStatus: string }[];
  recentActivity: ActivityEvent[];
  recentEnrolments: { studentId: string; name: string | null; courseId: string; courseTitle: string; enrolledAt: string }[];
}
export type RosterBandCode = 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETE' | 'UNKNOWN';
export type AttentionCode = 'OVERDUE' | 'LATE' | 'REVISION';
export interface RosterItem {
  studentId: string; name: string | null; completion: number | null; lessonsCompleted: number; band: RosterBandCode; attention: AttentionCode[];
  courses: { courseId: string; courseTitle: string; enrolledAt: string; completedLessons: number; totalLessons: number; completionStatus: TutorStudentRecord['completionStatus'] }[];
}
/** One page of the tutor's students; `totals` are the whole roster, `total` is what matches the filters. */
export interface RosterPage {
  items: RosterItem[]; page: number; pageSize: number; total: number;
  totals: { students: number; needingAttention: number; pendingEvaluations: number };
  courses: { courseId: string; title: string }[];
}

// EDU-PERF-007: the progress page (/tutor/progress) is one page of the API's progress list, not every student's overview.
export const TUTOR_PROGRESS = '/analytics/tutors/me/progress';
/** Students shown per page. The browser never holds or renders more than this many rows. */
export const PROGRESS_PAGE_SIZE = 25;
export interface ProgressItem { studentId: string; overallCategory: string | null; overallPerformanceScore: number | null; courseCompletionPercentage: number | null }
export interface ProgressPage { items: ProgressItem[]; page: number; pageSize: number; total: number }
/** The request for one page; the same page always has the same path, so it has the same cache entry. */
export const progressPath = (page: number, pageSize = PROGRESS_PAGE_SIZE) => `${TUTOR_PROGRESS}?page=${page}&pageSize=${pageSize}`;
/** One table row, worded as the page has always worded it (a student is named by the first 8 characters of the ID by design). */
export const progressRow = (s: ProgressItem): [string, string, string | number, string] => [
  s.studentId.slice(0, 8), s.overallCategory ?? 'Not enough data', s.overallPerformanceScore ?? '—',
  s.courseCompletionPercentage === null ? '—' : `${s.courseCompletionPercentage}%`,
];

export const VERIFICATION: Record<string, string> = {
  DRAFT: 'Not submitted for verification', SUBMITTED: 'Awaiting review', UNDER_REVIEW: 'Under review', ADDITIONAL_INFORMATION_REQUIRED: 'Changes required', INFORMATION_REQUESTED: 'Changes required',
  VERIFIED: 'Verified', APPROVED: 'Verified', REJECTED: 'Not approved', SUSPENDED: 'Suspended',
};
export const verificationLabel = (s: string | null | undefined) => (s ? VERIFICATION[s] ?? s.replace(/_/g, ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase()) : 'Not available');
export const isVerified = (s: string | null | undefined) => s === 'VERIFIED' || s === 'APPROVED';

/** The API names no student to a tutor, so a short identifier is the authorised handle. */
export const studentLabel = (id: string) => `Student ${id.slice(0, 8)}`;

export function categoryName(c: Record<string, unknown>): string | null {
  const nested = (c.category ?? c.tutorCategory) as Record<string, unknown> | undefined;
  const v = c.categoryName ?? nested?.categoryName ?? c.categoryCode ?? nested?.categoryCode;
  return typeof v === 'string' ? v : null;
}

// ------------------------------------------------------------------ submissions

/** Submission states the backend accepts for evaluation (assignments.service evaluateSubmission). */
export const EVALUABLE = ['SUBMITTED', 'LATE_SUBMITTED', 'RESUBMITTED', 'UNDER_REVIEW'];
export const isPending = (s: TutorSubmission) => EVALUABLE.includes(s.submissionStatus);
export const isEvaluated = (s: TutorSubmission) => s.submissionStatus === 'EVALUATED';

export interface SubmissionRow { submission: TutorSubmission; assignment: TutorAssignment }
export function submissionRows(assignments: TutorAssignment[], bySubmission: Map<string, TutorSubmission[]>): SubmissionRow[] {
  return assignments.flatMap((assignment) => (bySubmission.get(assignment.id) ?? []).map((submission) => ({ submission, assignment })));
}
const ts = (iso: string | null | undefined) => (iso ? new Date(iso).getTime() : 0);
export const pendingRows = (rows: SubmissionRow[]) => rows.filter((r) => isPending(r.submission)).sort((a, b) => ts(a.submission.submittedAt) - ts(b.submission.submittedAt));
export const evaluatedRows = (rows: SubmissionRow[]) => rows.filter((r) => isEvaluated(r.submission)).sort((a, b) => ts(b.submission.submittedAt) - ts(a.submission.submittedAt));

export interface ActivityEvent { key: string; kind: 'SUBMITTED' | 'EVALUATED'; at: string; title: string; studentId: string }
/** Recent teaching activity, taken only from real submission and evaluation records. */
export function activityEvents(rows: SubmissionRow[], limit = 8): ActivityEvent[] {
  const events: ActivityEvent[] = [];
  for (const { submission: s, assignment: a } of rows) {
    if (s.submittedAt && s.submissionStatus !== 'IN_PROGRESS') events.push({ key: `${s.id}-s`, kind: 'SUBMITTED', at: s.submittedAt, title: a.title, studentId: s.studentId });
    for (const [i, e] of s.evaluations.entries()) {
      const at = e.evaluatedAt ?? e.publishedAt ?? e.createdAt;
      if (at) events.push({ key: `${s.id}-e${i}`, kind: 'EVALUATED', at, title: a.title, studentId: s.studentId });
    }
  }
  return events.sort((x, y) => ts(y.at) - ts(x.at)).slice(0, limit);
}

// ------------------------------------------------------------------ courses and students

export interface CourseRow { courseId: string; detail: CourseDetail | null; learnerCount: number | null; updatedAt?: string | null; lessonCount?: number; durationHours?: number; moduleCount?: number; workingVersionStatus?: string | null; contentLessons?: number; lessonsWithContent?: number }
export type CourseSort = 'name' | 'students';
export interface CourseFilter { q: string; subject: string; status: string; sort: CourseSort }

export function filterCourses(rows: CourseRow[], f: CourseFilter): CourseRow[] {
  const q = f.q.trim().toLowerCase();
  return rows
    .filter((r) => !q || (r.detail?.courseName ?? '').toLowerCase().includes(q))
    .filter((r) => !f.subject || r.detail?.subjectName === f.subject)
    .filter((r) => !f.status || r.detail?.status === f.status)
    .sort((a, b) => (f.sort === 'students'
      ? (b.learnerCount ?? -1) - (a.learnerCount ?? -1)
      : (a.detail?.courseName ?? '').localeCompare(b.detail?.courseName ?? '')));
}
export const distinct = (values: (string | null | undefined)[]) => [...new Set(values.filter((v): v is string => !!v))].sort();

export interface StudentRow { studentId: string; label: string; courseIds: string[]; performance: number | null; category: string | null; completion: number | null }
export function studentRows(students: Learner[], learnersByCourse: Map<string, string[]>): StudentRow[] {
  return students.map((s) => ({
    studentId: s.studentId, label: studentLabel(s.studentId),
    courseIds: [...learnersByCourse].filter(([, ids]) => ids.includes(s.studentId)).map(([id]) => id),
    performance: s.hasSufficientData ? s.overallPerformanceScore : null, category: s.hasSufficientData ? s.overallCategory : null,
    completion: s.courseCompletionPercentage,
  }));
}
export function filterStudents(rows: StudentRow[], q: string, courseId: string): StudentRow[] {
  const needle = q.trim().toLowerCase();
  return rows.filter((r) => (!needle || r.label.toLowerCase().includes(needle) || r.studentId.toLowerCase().startsWith(needle)) && (!courseId || r.courseIds.includes(courseId)));
}

export const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

