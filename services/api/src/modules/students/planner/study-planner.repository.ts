import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../database/prisma.service';
import {
  IStudyPlannerRepository,
  LearningActivityEventRecord,
  LearningGoalRecord,
  LearningGoalStatus,
  LearningGoalType,
  StudyActivityRecord,
  StudyActivityStatus,
  StudyActivityType,
  StudyPriority,
  StudyReminderPreferenceRecord,
  StudyReminderType,
  StudySessionRecord,
} from './study-planner.interfaces';

@Injectable()
export class StudyPlannerRepository implements IStudyPlannerRepository {
  constructor(private readonly prisma: PrismaService) {}

  async listActivities(
    studentId: string,
    filter?: {
      fromDate?: Date;
      toDate?: Date;
      status?: StudyActivityStatus;
      academicContextId?: string;
    },
  ): Promise<StudyActivityRecord[]> {
    const rows = await this.prisma.studentStudyActivity.findMany({
      where: {
        studentId,
        ...(filter?.status ? { activityStatus: filter.status } : {}),
        ...(filter?.academicContextId ? { academicContextId: filter.academicContextId } : {}),
        ...(filter?.fromDate || filter?.toDate
          ? {
              scheduledStartAt: {
                ...(filter.fromDate ? { gte: filter.fromDate } : {}),
                ...(filter.toDate ? { lte: filter.toDate } : {}),
              },
            }
          : {}),
      },
      orderBy: { scheduledStartAt: 'asc' },
    });
    return rows.map((r) => this.mapActivity(r));
  }

  async findActivityById(id: string): Promise<StudyActivityRecord | null> {
    const row = await this.prisma.studentStudyActivity.findUnique({ where: { id } });
    return row ? this.mapActivity(row) : null;
  }

  async createActivity(
    data: Omit<StudyActivityRecord, 'id' | 'completedAt' | 'createdAt' | 'updatedAt'>,
  ): Promise<StudyActivityRecord> {
    const row = await this.prisma.studentStudyActivity.create({
      data: {
        studentId: data.studentId,
        academicContextId: data.academicContextId,
        courseId: data.courseId,
        subjectId: data.subjectId,
        academicUnitId: data.academicUnitId,
        title: data.title,
        description: data.description,
        activityType: data.activityType,
        priority: data.priority,
        scheduledStartAt: data.scheduledStartAt,
        scheduledEndAt: data.scheduledEndAt,
        timezone: data.timezone,
        activityStatus: data.activityStatus,
        reminderEnabled: data.reminderEnabled,
      },
    });
    return this.mapActivity(row);
  }

  async updateActivity(
    id: string,
    data: Partial<Omit<StudyActivityRecord, 'id' | 'studentId' | 'createdAt' | 'updatedAt'>>,
  ): Promise<StudyActivityRecord> {
    const row = await this.prisma.studentStudyActivity.update({
      where: { id },
      data,
    });
    return this.mapActivity(row);
  }

  async listGoals(studentId: string): Promise<LearningGoalRecord[]> {
    const rows = await this.prisma.studentLearningGoal.findMany({
      where: { studentId },
      orderBy: { targetDate: 'asc' },
    });
    return rows.map((r) => this.mapGoal(r));
  }

  async findGoalById(id: string): Promise<LearningGoalRecord | null> {
    const row = await this.prisma.studentLearningGoal.findUnique({ where: { id } });
    return row ? this.mapGoal(row) : null;
  }

  async createGoal(
    data: Omit<LearningGoalRecord, 'id' | 'createdAt' | 'updatedAt'>,
  ): Promise<LearningGoalRecord> {
    const row = await this.prisma.studentLearningGoal.create({
      data: {
        studentId: data.studentId,
        academicContextId: data.academicContextId,
        courseId: data.courseId,
        subjectId: data.subjectId,
        goalType: data.goalType,
        title: data.title,
        description: data.description,
        targetValue: data.targetValue,
        currentValue: data.currentValue,
        measurementUnit: data.measurementUnit,
        startDate: data.startDate,
        targetDate: data.targetDate,
        goalStatus: data.goalStatus,
        completionSource: data.completionSource,
      },
    });
    return this.mapGoal(row);
  }

  async updateGoal(
    id: string,
    data: Partial<Omit<LearningGoalRecord, 'id' | 'studentId' | 'createdAt' | 'updatedAt'>>,
  ): Promise<LearningGoalRecord> {
    const row = await this.prisma.studentLearningGoal.update({
      where: { id },
      data,
    });
    return this.mapGoal(row);
  }

  async listSessions(studentId: string): Promise<StudySessionRecord[]> {
    const rows = await this.prisma.studentStudySession.findMany({
      where: { studentId },
      orderBy: { startedAt: 'desc' },
    });
    return rows.map((r) => this.mapSession(r));
  }

  async findSessionById(id: string): Promise<StudySessionRecord | null> {
    const row = await this.prisma.studentStudySession.findUnique({ where: { id } });
    return row ? this.mapSession(row) : null;
  }

  async findActiveTimerSession(studentId: string): Promise<StudySessionRecord | null> {
    const row = await this.prisma.studentStudySession.findFirst({
      where: {
        studentId,
        sessionSource: 'TIMER',
        sessionStatus: { in: ['ACTIVE', 'PAUSED'] },
      },
    });
    return row ? this.mapSession(row) : null;
  }

  async createSession(
    data: Omit<StudySessionRecord, 'id' | 'createdAt' | 'updatedAt'>,
  ): Promise<StudySessionRecord> {
    const row = await this.prisma.studentStudySession.create({
      data: {
        studentId: data.studentId,
        academicContextId: data.academicContextId,
        studyActivityId: data.studyActivityId,
        courseId: data.courseId,
        subjectId: data.subjectId,
        startedAt: data.startedAt,
        endedAt: data.endedAt,
        durationSeconds: data.durationSeconds,
        sessionSource: data.sessionSource,
        sessionStatus: data.sessionStatus,
        notes: data.notes,
      },
    });
    return this.mapSession(row);
  }

  async updateSession(
    id: string,
    data: Partial<Omit<StudySessionRecord, 'id' | 'studentId' | 'createdAt' | 'updatedAt'>>,
  ): Promise<StudySessionRecord> {
    const row = await this.prisma.studentStudySession.update({
      where: { id },
      data,
    });
    return this.mapSession(row);
  }

  async listActivityEvents(
    studentId: string,
    filter?: { fromDate?: Date; toDate?: Date; academicContextId?: string; eventType?: string },
  ): Promise<LearningActivityEventRecord[]> {
    const rows = await this.prisma.studentLearningActivityEvent.findMany({
      where: {
        studentId,
        ...(filter?.academicContextId ? { academicContextId: filter.academicContextId } : {}),
        ...(filter?.eventType ? { eventType: filter.eventType } : {}),
        ...(filter?.fromDate || filter?.toDate
          ? {
              occurredAt: {
                ...(filter.fromDate ? { gte: filter.fromDate } : {}),
                ...(filter.toDate ? { lte: filter.toDate } : {}),
              },
            }
          : {}),
      },
      orderBy: { occurredAt: 'desc' },
    });
    return rows.map((r) => ({
      id: r.id,
      studentId: r.studentId,
      academicContextId: r.academicContextId,
      eventType: r.eventType,
      sourceModule: r.sourceModule,
      sourceRecordId: r.sourceRecordId,
      eventTitle: r.eventTitle,
      eventMetadata:
        r.eventMetadata && typeof r.eventMetadata === 'object'
          ? (r.eventMetadata as Record<string, unknown>)
          : {},
      occurredAt: r.occurredAt,
      createdAt: r.createdAt,
    }));
  }

  async recordActivityEvent(
    data: Omit<LearningActivityEventRecord, 'id' | 'createdAt'>,
  ): Promise<LearningActivityEventRecord> {
    const row = await this.prisma.studentLearningActivityEvent.create({
      data: {
        studentId: data.studentId,
        academicContextId: data.academicContextId,
        eventType: data.eventType,
        sourceModule: data.sourceModule,
        sourceRecordId: data.sourceRecordId,
        eventTitle: data.eventTitle,
        eventMetadata: data.eventMetadata as Prisma.InputJsonValue,
        occurredAt: data.occurredAt,
      },
    });
    return {
      id: row.id,
      studentId: row.studentId,
      academicContextId: row.academicContextId,
      eventType: row.eventType,
      sourceModule: row.sourceModule,
      sourceRecordId: row.sourceRecordId,
      eventTitle: row.eventTitle,
      eventMetadata:
        row.eventMetadata && typeof row.eventMetadata === 'object'
          ? (row.eventMetadata as Record<string, unknown>)
          : {},
      occurredAt: row.occurredAt,
      createdAt: row.createdAt,
    };
  }

  async listReminderPreferences(studentId: string): Promise<StudyReminderPreferenceRecord[]> {
    const rows = await this.prisma.studentStudyReminderPreference.findMany({
      where: { studentId },
      orderBy: { reminderType: 'asc' },
    });
    return rows.map((r) => ({
      id: r.id,
      studentId: r.studentId,
      reminderType: r.reminderType as StudyReminderType,
      enabled: r.enabled,
      reminderOffsetMinutes: r.reminderOffsetMinutes,
      quietHoursStart: r.quietHoursStart,
      quietHoursEnd: r.quietHoursEnd,
      timezone: r.timezone,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    }));
  }

  async upsertReminderPreferences(
    studentId: string,
    items: Array<{
      reminderType: StudyReminderType;
      enabled: boolean;
      reminderOffsetMinutes: number;
      quietHoursStart?: string | null;
      quietHoursEnd?: string | null;
      timezone: string;
    }>,
  ): Promise<StudyReminderPreferenceRecord[]> {
    for (const item of items) {
      await this.prisma.studentStudyReminderPreference.upsert({
        where: {
          studentId_reminderType: {
            studentId,
            reminderType: item.reminderType,
          },
        },
        create: {
          studentId,
          reminderType: item.reminderType,
          enabled: item.enabled,
          reminderOffsetMinutes: item.reminderOffsetMinutes,
          quietHoursStart: item.quietHoursStart ?? null,
          quietHoursEnd: item.quietHoursEnd ?? null,
          timezone: item.timezone,
        },
        update: {
          enabled: item.enabled,
          reminderOffsetMinutes: item.reminderOffsetMinutes,
          quietHoursStart: item.quietHoursStart ?? null,
          quietHoursEnd: item.quietHoursEnd ?? null,
          timezone: item.timezone,
        },
      });
    }
    return this.listReminderPreferences(studentId);
  }

  private mapActivity(row: {
    id: string;
    studentId: string;
    academicContextId: string | null;
    courseId: string | null;
    subjectId: string | null;
    academicUnitId: string | null;
    title: string;
    description: string | null;
    activityType: string;
    priority: string;
    scheduledStartAt: Date;
    scheduledEndAt: Date;
    timezone: string;
    activityStatus: string;
    completedAt: Date | null;
    reminderEnabled: boolean;
    createdAt: Date;
    updatedAt: Date;
  }): StudyActivityRecord {
    return {
      ...row,
      activityType: row.activityType as StudyActivityType,
      priority: row.priority as StudyPriority,
      activityStatus: row.activityStatus as StudyActivityStatus,
    };
  }

  private mapGoal(row: {
    id: string;
    studentId: string;
    academicContextId: string | null;
    courseId: string | null;
    subjectId: string | null;
    goalType: string;
    title: string;
    description: string | null;
    targetValue: unknown;
    currentValue: unknown;
    measurementUnit: string;
    startDate: Date;
    targetDate: Date;
    goalStatus: string;
    completionSource: string;
    createdAt: Date;
    updatedAt: Date;
  }): LearningGoalRecord {
    return {
      id: row.id,
      studentId: row.studentId,
      academicContextId: row.academicContextId,
      courseId: row.courseId,
      subjectId: row.subjectId,
      goalType: row.goalType as LearningGoalType,
      title: row.title,
      description: row.description,
      targetValue: Number(row.targetValue),
      currentValue: Number(row.currentValue),
      measurementUnit: row.measurementUnit,
      startDate: row.startDate,
      targetDate: row.targetDate,
      goalStatus: row.goalStatus as LearningGoalStatus,
      completionSource: row.completionSource as 'MANUAL' | 'TRUSTED_MODULE',
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  private mapSession(row: {
    id: string;
    studentId: string;
    academicContextId: string | null;
    studyActivityId: string | null;
    courseId: string | null;
    subjectId: string | null;
    startedAt: Date;
    endedAt: Date | null;
    durationSeconds: number;
    sessionSource: string;
    sessionStatus: string;
    notes: string | null;
    createdAt: Date;
    updatedAt: Date;
  }): StudySessionRecord {
    return {
      ...row,
      sessionSource: row.sessionSource as 'TIMER' | 'MANUAL',
      sessionStatus: row.sessionStatus as StudySessionRecord['sessionStatus'],
    };
  }
}
