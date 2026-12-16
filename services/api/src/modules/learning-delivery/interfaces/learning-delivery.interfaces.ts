export type ProgressStatus = 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED';

export type LearningEventType =
  | 'COURSE_STARTED'
  | 'MODULE_STARTED'
  | 'LESSON_STARTED'
  | 'LESSON_HEARTBEAT'
  | 'VIDEO_POSITION'
  | 'DOCUMENT_PAGE'
  | 'RESOURCE_ACCESSED'
  | 'LESSON_COMPLETED'
  | 'COURSE_COMPLETED';

export interface StudentCourseProgressRecord {
  id: string;
  studentId: string;
  courseId: string;
  courseVersionId: string | null;
  totalRequiredLessons: number;
  completedLessons: number;
  progressPercentage: number;
  courseStatus: ProgressStatus;
  lastAccessedLessonId: string | null;
  startedAt: Date | null;
  lastAccessedAt: Date | null;
  completedAt: Date | null;
  updatedAt: Date;
}

export interface StudentModuleProgressRecord {
  id: string;
  studentId: string;
  moduleId: string;
  totalRequiredLessons: number;
  completedLessons: number;
  progressPercentage: number;
  moduleStatus: ProgressStatus;
  startedAt: Date | null;
  completedAt: Date | null;
  updatedAt: Date;
}

export interface StudentLessonProgressRecord {
  id: string;
  studentId: string;
  lessonId: string;
  courseVersionId: string | null;
  lessonStatus: ProgressStatus;
  progressPercentage: number;
  lastContentBlockId: string | null;
  lastVideoPositionSeconds: number;
  watchedSeconds: number;
  lastDocumentPage: number;
  lastClientOccurredAt: Date | null;
  firstAccessedAt: Date | null;
  lastAccessedAt: Date | null;
  completedAt: Date | null;
  updatedAt: Date;
}

export interface StudentLearningEventRecord {
  id: string;
  studentId: string;
  courseId: string;
  moduleId: string | null;
  lessonId: string | null;
  eventType: string;
  eventId: string;
  deviceId: string | null;
  eventPayload: Record<string, unknown>;
  occurredAt: Date;
  receivedAt: Date;
}

export interface StudentResourceAccessLogRecord {
  id: string;
  studentId: string;
  resourceId: string;
  lessonId: string | null;
  accessType: 'PREVIEW' | 'DOWNLOAD' | 'STREAM';
  deviceId: string | null;
  accessedAt: Date;
}

export interface LearningCourseDashboardItem {
  courseId: string;
  courseCode: string;
  courseName: string;
  shortDescription: string | null;
  languageCode: string;
  difficultyLevel: string;
  subjectName: string | null;
  educationLevelName: string | null;
  estimatedHours: number;
  totalModules: number;
  totalRequiredLessons: number;
  completedLessons: number;
  progressPercentage: number;
  courseStatus: ProgressStatus;
  lastAccessedLessonId: string | null;
  lastAccessedAt: Date | null;
}

export interface LearningDeliveryRepository {
  // Enrolled courses for student
  listEnrolledCourseIds(studentId: string): Promise<string[]>;
  /** Whether the parent has an active link to the student and holds VIEW_PROGRESS for them. */
  isParentAuthorizedForStudent(parentUserId: string, studentUserId: string): Promise<boolean>;
  /** Permission codes currently GRANTED on an active link, or null when there is no active link. */
  getParentGrantedPermissions(parentUserId: string, studentUserId: string): Promise<Set<string> | null>;

  // Course progress
  getCourseProgress(
    studentId: string,
    courseId: string,
    courseVersionId: string | null,
  ): Promise<StudentCourseProgressRecord | null>;
  listCourseProgressByStudent(studentId: string): Promise<StudentCourseProgressRecord[]>;
  listCourseProgressByCourse(courseId: string): Promise<StudentCourseProgressRecord[]>;
  upsertCourseProgress(input: {
    studentId: string;
    courseId: string;
    courseVersionId: string | null;
    totalRequiredLessons: number;
    completedLessons: number;
    progressPercentage: number;
    courseStatus: ProgressStatus;
    lastAccessedLessonId?: string | null;
    startedAt?: Date | null;
    lastAccessedAt?: Date | null;
    completedAt?: Date | null;
  }): Promise<StudentCourseProgressRecord>;

  // Module progress
  getModuleProgress(studentId: string, moduleId: string): Promise<StudentModuleProgressRecord | null>;
  listModuleProgressByModules(
    studentId: string,
    moduleIds: string[],
  ): Promise<StudentModuleProgressRecord[]>;
  upsertModuleProgress(input: {
    studentId: string;
    moduleId: string;
    totalRequiredLessons: number;
    completedLessons: number;
    progressPercentage: number;
    moduleStatus: ProgressStatus;
    startedAt?: Date | null;
    completedAt?: Date | null;
  }): Promise<StudentModuleProgressRecord>;

  // Lesson progress
  getLessonProgress(studentId: string, lessonId: string): Promise<StudentLessonProgressRecord | null>;
  listLessonProgressByLessons(
    studentId: string,
    lessonIds: string[],
  ): Promise<StudentLessonProgressRecord[]>;
  listRecentLessonProgress(studentId: string, limit: number): Promise<StudentLessonProgressRecord[]>;
  upsertLessonProgress(input: {
    studentId: string;
    lessonId: string;
    courseVersionId: string | null;
    lessonStatus: ProgressStatus;
    progressPercentage: number;
    lastContentBlockId?: string | null;
    lastVideoPositionSeconds?: number;
    watchedSeconds?: number;
    lastDocumentPage?: number;
    lastClientOccurredAt?: Date | null;
    firstAccessedAt?: Date | null;
    lastAccessedAt?: Date | null;
    completedAt?: Date | null;
  }): Promise<StudentLessonProgressRecord>;

  // Idempotent events & resource access logs
  findLearningEventByEventId(
    studentId: string,
    eventId: string,
  ): Promise<StudentLearningEventRecord | null>;
  createLearningEvent(input: {
    studentId: string;
    courseId: string;
    moduleId?: string | null;
    lessonId?: string | null;
    eventType: LearningEventType;
    eventId: string;
    deviceId?: string | null;
    eventPayload: Record<string, unknown>;
    occurredAt: Date;
  }): Promise<StudentLearningEventRecord>;
  listLearningEvents(studentId: string, limit: number): Promise<StudentLearningEventRecord[]>;

  createResourceAccessLog(input: {
    studentId: string;
    resourceId: string;
    lessonId?: string | null;
    accessType: 'PREVIEW' | 'DOWNLOAD' | 'STREAM';
    deviceId?: string | null;
  }): Promise<StudentResourceAccessLogRecord>;
}
