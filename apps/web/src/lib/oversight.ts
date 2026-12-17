// Shapes returned by /api/v1/admin/oversight (EDU-WEB-022).
import { words } from '@/lib/discovery';

export const OVERSIGHT = '/admin/oversight';
export const ENROLMENT_STATUSES = ['PENDING', 'ACTIVE', 'COMPLETED', 'DROPPED'];
export const ACCOUNT_STATUSES = ['PENDING', 'ACTIVE', 'SUSPENDED', 'LOCKED', 'CLOSURE_REQUESTED', 'CLOSED'];

export interface Page<T> { items: T[]; total: number; page: number; limit: number }
export type Completion = 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED';
export interface Progress { progressPercentage: number; completedLessons: number; totalLessons: number; completionStatus: Completion; completedAt: string | null }

export interface Summary {
  students: number; tutors: number; courses: { total: number; published: number; draft: number };
  activeEnrolments: number; completedCourses: number; pendingApprovals: number; pendingAssignmentReviews: number;
  recentRegistrations: { id: string; name: string | null; email: string | null; registeredAt: string }[];
  recentEnrolments: { id: string; studentId: string; studentName: string | null; courseId: string; courseTitle: string; status: string; enrolledAt: string }[];
  recentCourses: { id: string; title: string; status: string; updatedAt: string }[];
  activity: { id: string; action: string; entityType: string; actorName: string | null; at: string }[];
}
export interface EnrolmentSummary {
  totalEnrolments: number;
  activeEnrolments: number;
  pendingCourseEnrolments: number;
  completedEnrolments: number;
  withdrawnEnrolments: number;
  pendingAcademicEnrolments: number;
  transfersCount: number;
  enrolmentRequestsCount: number;
}
export interface EnrolmentTransferRow {
  id: string;
  studentEnrolmentId: string;
  studentId: string;
  studentName: string | null;
  enrolmentNumber: string;
  fromClassName: string;
  toClassName: string;
  transferDate: string;
  transferReason: string | null;
  approvedByName: string | null;
  createdAt: string;
}
export interface EnrolmentRequestRow {
  id: string;
  studentId: string;
  studentName: string | null;
  requestedCourseId: string | null;
  requestedCourseTitle: string | null;
  status: string;
  reviewedByName: string | null;
  reviewedAt: string | null;
  rejectionReason: string | null;
  createdAt: string;
}
export interface StudentRow { id: string; name: string | null; email: string | null; accountStatus: string; registeredAt: string; enrolledCourses: number; completedCourses: number }
export interface Enrolment extends Progress { id: string; courseId: string; courseTitle: string; status: string; source: string; enrolledAt: string; endedAt: string | null }
export interface EnrolmentRow extends Enrolment { studentId: string; studentName: string | null }
export interface StudentDetail {
  id: string; name: string | null; email: string | null; accountStatus: string; registeredAt: string;
  enrolments: Enrolment[];
  assignments: { id: string; title: string; courseTitle: string; attemptNumber: number; submittedAt: string | null; isLate: boolean; state: string; marks: number | null; maximumMarks: number | null }[];
  examinations: { id: string; title: string; courseTitle: string | null; attemptNumber: number; submittedAt: string | null; state: string; marks: number | null; maximumMarks: number | null; percentage: number | null; passStatus: string | null }[];
  certificates: { id: string; certificateNumber: string; courseTitle: string; status: string; issuedAt: string; revokedAt: string | null }[];
}
export interface TutorRow { id: string; name: string | null; email: string | null; accountStatus: string; verificationStatus: string | null; courses: number; students: number; registeredAt: string }
export interface TutorPerformance {
  classes: { conducted: number; upcoming: number; completed: number; cancelled: number; total: number };
  evaluationsCompleted: number;
  reviews: { averageRating: number | null; reviewCount: number };
  availabilityRulesCount: number;
}
export interface TutorVerification {
  qualifications: { id: string; qualificationName: string; institutionName: string; completionYear: number | null }[];
  experienceCount: number;
  expertiseCount: number;
  languages: { id: string; languageCode: string; proficiencyLevel: string | null }[];
  documents: {
    id: string; documentType: string; documentName: string; mimeType: string | null; fileSize: number | null;
    verificationStatus: string; rejectionReason: string | null; uploadedAt: string;
  }[];
  reviews: { id: string; reviewStatus: string; reviewNotes: string | null; additionalInformationRequested: string | null; reviewedAt: string }[];
}
/** The whole admin tutor page in one answer. `performance` and `verification` are null when there is no tutor profile. */
export interface TutorDetail {
  id: string; name: string | null; email: string | null; accountStatus: string; registeredAt: string;
  profile: { id: string; headline: string | null; bio: string | null; experienceYears: number; verificationStatus: string; profileStatus: string } | null;
  courses: { courseId: string; title: string; status: string; enrolled: number; assignedThrough: 'DIRECT' | 'GROUP' }[];
  performance: TutorPerformance | null;
  verification: TutorVerification | null;
}
export interface CourseTutors { tutors: { userId: string; name: string; assignedThrough: 'DIRECT' | 'GROUP' }[]; pendingReviews: number }
export interface History {
  enrolments: { id: string; status: string; source: string; enrolledAt: string; endedAt: string | null }[];
  events: { id: string; action: string; actorName: string | null; at: string }[];
}
export interface CoursePerformance {
  courseId: string; title: string; status: string; enrolled: number; completed: number; completionRate: number | null; averageProgress: number | null;
  assignments: { submitted: number; awaitingEvaluation: number; evaluatedNotReleased: number; released: number };
  examinations: { participants: number; awaitingEvaluation: number; evaluatedNotReleased: number; released: number; passRate: number | null };
}

const STATE: Record<string, string> = {
  IN_PROGRESS: 'In progress', NOT_SUBMITTED: 'Not submitted', AWAITING_EVALUATION: 'Awaiting evaluation',
  RETURNED_FOR_REVISION: 'Returned for revision', EVALUATED_NOT_RELEASED: 'Evaluated, not released', RELEASED: 'Released',
  DROPPED: 'Withdrawn',
};
export const stateLabel = (s: string) => STATE[s] ?? words(s);
export const day = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleDateString(undefined, { dateStyle: 'medium' }) : '—');
export const moment = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
export const percent = (v: number | null) => (v === null ? '—' : `${v}%`);
export const query = (path: string, params: Record<string, string | number>) => {
  const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '').map(([k, v]) => [k, String(v)])).toString();
  return q ? `${path}?${q}` : path;
};
