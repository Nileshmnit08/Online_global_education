import type { ParentAssignmentStatus } from '../assignments/parent-assignment-status';

export const ATTENDANCE_SUMMARY_PROVIDER = Symbol('ATTENDANCE_SUMMARY_PROVIDER');
export const ASSIGNMENT_SUMMARY_PROVIDER = Symbol('ASSIGNMENT_SUMMARY_PROVIDER');
export const ASSESSMENT_SUMMARY_PROVIDER = Symbol('ASSESSMENT_SUMMARY_PROVIDER');
export const LEARNING_PROGRESS_PROVIDER = Symbol('LEARNING_PROGRESS_PROVIDER');
export const ACADEMIC_CALENDAR_PROVIDER = Symbol('ACADEMIC_CALENDAR_PROVIDER');
export const CLASS_SCHEDULE_PROVIDER = Symbol('CLASS_SCHEDULE_PROVIDER');

export type ProviderIntegrationStatus = 'AVAILABLE' | 'NOT_INTEGRATED';

export interface MonitoringQueryFilter {
  enrolmentId?: string;
  fromDate?: string;
  toDate?: string;
  page?: number;
  limit?: number;
}

export interface AttendanceRecordItem {
  sessionId: string;
  subjectName: string;
  sessionDate: string;
  status: 'PRESENT' | 'ABSENT' | 'LATE' | 'CANCELLED' | 'UNRECORDED';
  correctionApproved?: boolean;
}

export interface AttendanceSummaryResponse {
  integrationStatus: ProviderIntegrationStatus;
  reportingPeriod: { fromDate: string | null; toDate: string | null };
  totalScheduledSessions: number | null;
  attendedSessions: number | null;
  absentSessions: number | null;
  cancelledSessionsExcluded: number | null;
  unrecordedSessions: number | null;
  attendancePercentage: number | null;
  subjectWise: Array<{
    subjectName: string;
    attended: number;
    eligible: number;
    percentage: number | null;
  }>;
  recentHistory: AttendanceRecordItem[];
  total: number;
  page: number;
  limit: number;
  lastUpdatedAt: string | null;
}

export interface AttendanceSummaryProvider {
  getAttendanceSummary(
    studentId: string,
    filter: MonitoringQueryFilter,
  ): Promise<AttendanceSummaryResponse>;
}

export interface AssignmentItem {
  id: string;
  title: string;
  subjectOrCourse: string;
  assignedDate: string;
  dueDate: string;
  submissionStatus: ParentAssignmentStatus;
  marks: number | null;
  maxMarks: number | null;
  feedback: string | null;
}

export interface AssignmentSummaryResponse {
  integrationStatus: ProviderIntegrationStatus;
  totalAssigned: number | null;
  pendingCount: number | null;
  submittedCount: number | null;
  evaluatedCount: number | null;
  overdueCount: number | null;
  items: AssignmentItem[];
  total: number;
  page: number;
  limit: number;
  lastUpdatedAt: string | null;
}

export interface AssignmentSummaryProvider {
  getAssignmentSummary(
    studentId: string,
    filter: MonitoringQueryFilter,
  ): Promise<AssignmentSummaryResponse>;
}

export interface AssessmentResultItem {
  id: string;
  examinationName: string;
  subjectOrCourse: string;
  examinationDate: string;
  maxMarks: number;
  obtainedMarks: number;
  percentage: number | null;
  grade: string | null;
  tutorFeedback: string | null;
  isPublished: boolean;
}

export interface AssessmentSummaryResponse {
  integrationStatus: ProviderIntegrationStatus;
  items: AssessmentResultItem[];
  total: number;
  page: number;
  limit: number;
  lastUpdatedAt: string | null;
}

export interface AssessmentSummaryProvider {
  getPublishedResults(
    studentId: string,
    filter: MonitoringQueryFilter,
  ): Promise<AssessmentSummaryResponse>;
}

export interface CourseProgressItem {
  courseId: string;
  courseName: string;
  pathwayName: string;
  courseCompletionPercentage: number | null;
  chaptersCompleted: number;
  totalChapters: number;
  learningObjectivesCompleted: number;
  totalLearningObjectives: number;
  attentionAreas: string[];
}

export interface LearningProgressResponse {
  integrationStatus: ProviderIntegrationStatus;
  courses: CourseProgressItem[];
  total: number;
  page: number;
  limit: number;
  lastUpdatedAt: string | null;
}

export interface LearningProgressProvider {
  getLearningProgress(
    studentId: string,
    filter: MonitoringQueryFilter,
  ): Promise<LearningProgressResponse>;
}

export interface CalendarActivityItem {
  id: string;
  title: string;
  eventType: string;
  startDatetime: string;
  endDatetime: string;
  timezone: string;
  academicContextId: string | null;
}

export interface AcademicCalendarResponse {
  integrationStatus: ProviderIntegrationStatus;
  events: CalendarActivityItem[];
  total: number;
  page: number;
  limit: number;
  lastUpdatedAt: string | null;
}

export interface AcademicCalendarProvider {
  getUpcomingActivities(
    studentId: string,
    timezone: string,
    filter: MonitoringQueryFilter,
  ): Promise<AcademicCalendarResponse>;
}

export interface ScheduledClassItem {
  id: string;
  title: string;
  subjectOrCourse: string;
  startDatetime: string;
  endDatetime: string;
  timezone: string;
}

export interface ClassScheduleResponse {
  integrationStatus: ProviderIntegrationStatus;
  classes: ScheduledClassItem[];
  lastUpdatedAt: string | null;
}

export interface ClassScheduleProvider {
  getUpcomingClasses(
    studentId: string,
    timezone: string,
    filter: MonitoringQueryFilter,
  ): Promise<ClassScheduleResponse>;
}
