export const STUDY_PLANNER_REPOSITORY = Symbol('STUDY_PLANNER_REPOSITORY');

export const STUDY_ACTIVITY_TYPES = [
  'SELF_STUDY',
  'REVISION',
  'PRACTICE',
  'ASSIGNMENT_PREPARATION',
  'EXAM_PREPARATION',
  'READING',
  'VIDEO_LEARNING',
  'OTHER',
] as const;

export type StudyActivityType = (typeof STUDY_ACTIVITY_TYPES)[number];

export const STUDY_ACTIVITY_STATUSES = [
  'PLANNED',
  'IN_PROGRESS',
  'COMPLETED',
  'SKIPPED',
  'CANCELLED',
] as const;

export type StudyActivityStatus = (typeof STUDY_ACTIVITY_STATUSES)[number];

export const STUDY_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH'] as const;
export type StudyPriority = (typeof STUDY_PRIORITIES)[number];

export const LEARNING_GOAL_TYPES = [
  'STUDY_DURATION',
  'COURSE_COMPLETION',
  'CHAPTER_COMPLETION',
  'TOPIC_COMPLETION',
  'PRACTICE_COUNT',
  'CUSTOM',
] as const;

export type LearningGoalType = (typeof LEARNING_GOAL_TYPES)[number];

export const LEARNING_GOAL_STATUSES = [
  'NOT_STARTED',
  'IN_PROGRESS',
  'COMPLETED',
  'PAUSED',
  'EXPIRED',
] as const;

export type LearningGoalStatus = (typeof LEARNING_GOAL_STATUSES)[number];

export const STUDY_REMINDER_TYPES = [
  'UPCOMING_ACTIVITY',
  'OVERDUE_ACTIVITY',
  'GOAL_DEADLINE',
  'WEEKLY_TARGET',
] as const;

export type StudyReminderType = (typeof STUDY_REMINDER_TYPES)[number];

export interface StudyActivityRecord {
  id: string;
  studentId: string;
  academicContextId: string | null;
  courseId: string | null;
  subjectId: string | null;
  academicUnitId: string | null;
  title: string;
  description: string | null;
  activityType: StudyActivityType;
  priority: StudyPriority;
  scheduledStartAt: Date;
  scheduledEndAt: Date;
  timezone: string;
  activityStatus: StudyActivityStatus;
  completedAt: Date | null;
  reminderEnabled: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface LearningGoalRecord {
  id: string;
  studentId: string;
  academicContextId: string | null;
  courseId: string | null;
  subjectId: string | null;
  goalType: LearningGoalType;
  title: string;
  description: string | null;
  targetValue: number;
  currentValue: number;
  measurementUnit: string;
  startDate: Date;
  targetDate: Date;
  goalStatus: LearningGoalStatus;
  completionSource: 'MANUAL' | 'TRUSTED_MODULE';
  createdAt: Date;
  updatedAt: Date;
}

export interface StudySessionRecord {
  id: string;
  studentId: string;
  academicContextId: string | null;
  studyActivityId: string | null;
  courseId: string | null;
  subjectId: string | null;
  startedAt: Date;
  endedAt: Date | null;
  durationSeconds: number;
  sessionSource: 'TIMER' | 'MANUAL';
  sessionStatus: 'ACTIVE' | 'PAUSED' | 'COMPLETED' | 'CANCELLED';
  notes: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface LearningActivityEventRecord {
  id: string;
  studentId: string;
  academicContextId: string | null;
  eventType: string;
  sourceModule: string;
  sourceRecordId: string | null;
  eventTitle: string;
  eventMetadata: Record<string, unknown>;
  occurredAt: Date;
  createdAt: Date;
}

export interface StudyReminderPreferenceRecord {
  id: string;
  studentId: string;
  reminderType: StudyReminderType;
  enabled: boolean;
  reminderOffsetMinutes: number;
  quietHoursStart: string | null;
  quietHoursEnd: string | null;
  timezone: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface IStudyPlannerRepository {
  listActivities(
    studentId: string,
    filter?: { fromDate?: Date; toDate?: Date; status?: StudyActivityStatus; academicContextId?: string },
  ): Promise<StudyActivityRecord[]>;
  findActivityById(id: string): Promise<StudyActivityRecord | null>;
  createActivity(
    data: Omit<StudyActivityRecord, 'id' | 'completedAt' | 'createdAt' | 'updatedAt'>,
  ): Promise<StudyActivityRecord>;
  updateActivity(
    id: string,
    data: Partial<Omit<StudyActivityRecord, 'id' | 'studentId' | 'createdAt' | 'updatedAt'>>,
  ): Promise<StudyActivityRecord>;

  listGoals(studentId: string): Promise<LearningGoalRecord[]>;
  findGoalById(id: string): Promise<LearningGoalRecord | null>;
  createGoal(
    data: Omit<LearningGoalRecord, 'id' | 'createdAt' | 'updatedAt'>,
  ): Promise<LearningGoalRecord>;
  updateGoal(
    id: string,
    data: Partial<Omit<LearningGoalRecord, 'id' | 'studentId' | 'createdAt' | 'updatedAt'>>,
  ): Promise<LearningGoalRecord>;

  listSessions(studentId: string): Promise<StudySessionRecord[]>;
  findSessionById(id: string): Promise<StudySessionRecord | null>;
  findActiveTimerSession(studentId: string): Promise<StudySessionRecord | null>;
  createSession(
    data: Omit<StudySessionRecord, 'id' | 'createdAt' | 'updatedAt'>,
  ): Promise<StudySessionRecord>;
  updateSession(
    id: string,
    data: Partial<Omit<StudySessionRecord, 'id' | 'studentId' | 'createdAt' | 'updatedAt'>>,
  ): Promise<StudySessionRecord>;

  listActivityEvents(
    studentId: string,
    filter?: { fromDate?: Date; toDate?: Date; academicContextId?: string; eventType?: string },
  ): Promise<LearningActivityEventRecord[]>;
  recordActivityEvent(
    data: Omit<LearningActivityEventRecord, 'id' | 'createdAt'>,
  ): Promise<LearningActivityEventRecord>;

  listReminderPreferences(studentId: string): Promise<StudyReminderPreferenceRecord[]>;
  upsertReminderPreferences(
    studentId: string,
    items: Array<{
      reminderType: StudyReminderType;
      enabled: boolean;
      reminderOffsetMinutes: number;
      quietHoursStart?: string | null;
      quietHoursEnd?: string | null;
      timezone: string;
    }>,
  ): Promise<StudyReminderPreferenceRecord[]>;
}
