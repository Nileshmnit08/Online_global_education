export const TUTOR_AVAILABILITY_REPOSITORY = Symbol('TUTOR_AVAILABILITY_REPOSITORY');

export const EXCEPTION_TYPES = [
  'EXTRA_AVAILABILITY',
  'BLOCKED_TIME',
  'HOLIDAY',
  'PERSONAL_LEAVE',
] as const;

export type AvailabilityExceptionType = (typeof EXCEPTION_TYPES)[number];

export const LEAVE_STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'] as const;
export type LeaveStatus = (typeof LEAVE_STATUSES)[number];

export interface TutorAvailabilityWindowRecord {
  id: string;
  availabilityRuleId: string;
  weekday: number;
  startTime: string;
  endTime: string;
  academicPathwayId: string | null;
  subjectId: string | null;
  courseId: string | null;
  educationLevelId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface TutorAvailabilityRuleRecord {
  id: string;
  tutorId: string;
  ruleName: string;
  recurrenceType: 'WEEKLY' | 'CUSTOM';
  effectiveFrom: Date;
  effectiveUntil: Date | null;
  timezone: string;
  ruleStatus: 'ACTIVE' | 'INACTIVE' | 'ARCHIVED';
  windows: TutorAvailabilityWindowRecord[];
  createdAt: Date;
  updatedAt: Date;
}

export interface TutorAvailabilityExceptionRecord {
  id: string;
  tutorId: string;
  exceptionType: AvailabilityExceptionType;
  startAt: Date;
  endAt: Date;
  timezone: string;
  reason: string | null;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface TutorLeaveRequestRecord {
  id: string;
  tutorId: string;
  startDate: Date;
  endDate: Date;
  leaveReason: string;
  leaveStatus: LeaveStatus;
  reviewedBy: string | null;
  reviewNotes: string | null;
  submittedAt: Date;
  reviewedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface TutorSchedulingPreferenceRecord {
  id: string;
  tutorId: string;
  minimumNoticeMinutes: number;
  maximumBookingDays: number;
  bufferMinutes: number;
  maximumSessionsPerDay: number;
  maximumDailyTeachingMinutes: number;
  maximumConsecutiveSessions: number;
  timezone: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface TutorSessionDurationPreferenceRecord {
  id: string;
  tutorId: string;
  durationMinutes: number;
  isEnabled: boolean;
  createdAt: Date;
}

export interface CalculatedSlot {
  startAtUtc: string;
  endAtUtc: string;
  tutorTimezone: string;
  viewerTimezone: string;
  startAtViewer: string;
  endAtViewer: string;
  source: 'RECURRING_RULE' | 'EXTRA_AVAILABILITY';
  subjectId: string | null;
  courseId: string | null;
}

export interface ITutorAvailabilityRepository {
  listRules(tutorId: string): Promise<TutorAvailabilityRuleRecord[]>;
  findRuleById(id: string): Promise<TutorAvailabilityRuleRecord | null>;
  createRule(
    data: Omit<TutorAvailabilityRuleRecord, 'id' | 'windows' | 'createdAt' | 'updatedAt'>,
    windows: Array<
      Omit<TutorAvailabilityWindowRecord, 'id' | 'availabilityRuleId' | 'createdAt' | 'updatedAt'>
    >,
  ): Promise<TutorAvailabilityRuleRecord>;
  updateRule(
    id: string,
    data: Partial<Omit<TutorAvailabilityRuleRecord, 'id' | 'tutorId' | 'windows' | 'createdAt' | 'updatedAt'>>,
    windows?: Array<
      Omit<TutorAvailabilityWindowRecord, 'id' | 'availabilityRuleId' | 'createdAt' | 'updatedAt'>
    >,
  ): Promise<TutorAvailabilityRuleRecord>;

  listExceptions(tutorId: string): Promise<TutorAvailabilityExceptionRecord[]>;
  findExceptionById(id: string): Promise<TutorAvailabilityExceptionRecord | null>;
  createException(
    data: Omit<TutorAvailabilityExceptionRecord, 'id' | 'createdAt' | 'updatedAt'>,
  ): Promise<TutorAvailabilityExceptionRecord>;
  updateException(
    id: string,
    data: Partial<Omit<TutorAvailabilityExceptionRecord, 'id' | 'tutorId' | 'createdBy' | 'createdAt' | 'updatedAt'>>,
  ): Promise<TutorAvailabilityExceptionRecord>;
  deleteException(id: string): Promise<void>;

  listLeaveRequests(filter?: { tutorId?: string; status?: LeaveStatus }): Promise<TutorLeaveRequestRecord[]>;
  findLeaveRequestById(id: string): Promise<TutorLeaveRequestRecord | null>;
  createLeaveRequest(
    data: Omit<TutorLeaveRequestRecord, 'id' | 'reviewedBy' | 'reviewNotes' | 'submittedAt' | 'reviewedAt' | 'createdAt' | 'updatedAt'>,
  ): Promise<TutorLeaveRequestRecord>;
  updateLeaveRequest(
    id: string,
    data: Partial<Omit<TutorLeaveRequestRecord, 'id' | 'tutorId' | 'submittedAt' | 'createdAt' | 'updatedAt'>>,
  ): Promise<TutorLeaveRequestRecord>;

  getSchedulingPreferences(tutorId: string): Promise<TutorSchedulingPreferenceRecord | null>;
  upsertSchedulingPreferences(
    tutorId: string,
    data: Partial<Omit<TutorSchedulingPreferenceRecord, 'id' | 'tutorId' | 'createdAt' | 'updatedAt'>>,
  ): Promise<TutorSchedulingPreferenceRecord>;

  listDurationPreferences(tutorId: string): Promise<TutorSessionDurationPreferenceRecord[]>;
  replaceDurationPreferences(
    tutorId: string,
    durations: Array<{ durationMinutes: number; isEnabled: boolean }>,
  ): Promise<TutorSessionDurationPreferenceRecord[]>;
}
