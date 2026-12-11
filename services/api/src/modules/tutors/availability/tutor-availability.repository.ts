import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import {
  AvailabilityExceptionType,
  ITutorAvailabilityRepository,
  LeaveStatus,
  TutorAvailabilityExceptionRecord,
  TutorAvailabilityRuleRecord,
  TutorAvailabilityWindowRecord,
  TutorLeaveRequestRecord,
  TutorSchedulingPreferenceRecord,
  TutorSessionDurationPreferenceRecord,
} from './tutor-availability.interfaces';

@Injectable()
export class TutorAvailabilityRepository implements ITutorAvailabilityRepository {
  constructor(private readonly prisma: PrismaService) {}

  async listRules(tutorId: string): Promise<TutorAvailabilityRuleRecord[]> {
    const rows = await this.prisma.tutorAvailabilityRule.findMany({
      where: { tutorId },
      include: { windows: true },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((r) => this.mapRule(r));
  }

  async findRuleById(id: string): Promise<TutorAvailabilityRuleRecord | null> {
    const row = await this.prisma.tutorAvailabilityRule.findUnique({
      where: { id },
      include: { windows: true },
    });
    return row ? this.mapRule(row) : null;
  }

  async createRule(
    data: Omit<TutorAvailabilityRuleRecord, 'id' | 'windows' | 'createdAt' | 'updatedAt'>,
    windows: Array<
      Omit<TutorAvailabilityWindowRecord, 'id' | 'availabilityRuleId' | 'createdAt' | 'updatedAt'>
    >,
  ): Promise<TutorAvailabilityRuleRecord> {
    const row = await this.prisma.tutorAvailabilityRule.create({
      data: {
        tutorId: data.tutorId,
        ruleName: data.ruleName,
        recurrenceType: data.recurrenceType,
        effectiveFrom: data.effectiveFrom,
        effectiveUntil: data.effectiveUntil,
        timezone: data.timezone,
        ruleStatus: data.ruleStatus,
        windows: {
          create: windows.map((w) => ({
            weekday: w.weekday,
            startTime: w.startTime,
            endTime: w.endTime,
            academicPathwayId: w.academicPathwayId,
            subjectId: w.subjectId,
            courseId: w.courseId,
            educationLevelId: w.educationLevelId,
          })),
        },
      },
      include: { windows: true },
    });
    return this.mapRule(row);
  }

  async updateRule(
    id: string,
    data: Partial<Omit<TutorAvailabilityRuleRecord, 'id' | 'tutorId' | 'windows' | 'createdAt' | 'updatedAt'>>,
    windows?: Array<
      Omit<TutorAvailabilityWindowRecord, 'id' | 'availabilityRuleId' | 'createdAt' | 'updatedAt'>
    >,
  ): Promise<TutorAvailabilityRuleRecord> {
    if (windows) {
      await this.prisma.tutorAvailabilityWindow.deleteMany({ where: { availabilityRuleId: id } });
    }
    const row = await this.prisma.tutorAvailabilityRule.update({
      where: { id },
      data: {
        ...data,
        ...(windows
          ? {
              windows: {
                create: windows.map((w) => ({
                  weekday: w.weekday,
                  startTime: w.startTime,
                  endTime: w.endTime,
                  academicPathwayId: w.academicPathwayId,
                  subjectId: w.subjectId,
                  courseId: w.courseId,
                  educationLevelId: w.educationLevelId,
                })),
              },
            }
          : {}),
      },
      include: { windows: true },
    });
    return this.mapRule(row);
  }

  async listExceptions(tutorId: string): Promise<TutorAvailabilityExceptionRecord[]> {
    const rows = await this.prisma.tutorAvailabilityException.findMany({
      where: { tutorId },
      orderBy: { startAt: 'asc' },
    });
    return rows.map((r) => ({ ...r, exceptionType: r.exceptionType as AvailabilityExceptionType }));
  }

  async findExceptionById(id: string): Promise<TutorAvailabilityExceptionRecord | null> {
    const row = await this.prisma.tutorAvailabilityException.findUnique({ where: { id } });
    return row ? { ...row, exceptionType: row.exceptionType as AvailabilityExceptionType } : null;
  }

  async createException(
    data: Omit<TutorAvailabilityExceptionRecord, 'id' | 'createdAt' | 'updatedAt'>,
  ): Promise<TutorAvailabilityExceptionRecord> {
    const row = await this.prisma.tutorAvailabilityException.create({ data });
    return { ...row, exceptionType: row.exceptionType as AvailabilityExceptionType };
  }

  async updateException(
    id: string,
    data: Partial<
      Omit<TutorAvailabilityExceptionRecord, 'id' | 'tutorId' | 'createdBy' | 'createdAt' | 'updatedAt'>
    >,
  ): Promise<TutorAvailabilityExceptionRecord> {
    const row = await this.prisma.tutorAvailabilityException.update({ where: { id }, data });
    return { ...row, exceptionType: row.exceptionType as AvailabilityExceptionType };
  }

  async deleteException(id: string): Promise<void> {
    await this.prisma.tutorAvailabilityException.delete({ where: { id } });
  }

  async listLeaveRequests(filter?: {
    tutorId?: string;
    status?: LeaveStatus;
  }): Promise<TutorLeaveRequestRecord[]> {
    const rows = await this.prisma.tutorLeaveRequest.findMany({
      where: {
        ...(filter?.tutorId ? { tutorId: filter.tutorId } : {}),
        ...(filter?.status ? { leaveStatus: filter.status } : {}),
      },
      orderBy: { submittedAt: 'desc' },
    });
    return rows.map((r) => ({ ...r, leaveStatus: r.leaveStatus as LeaveStatus }));
  }

  async findLeaveRequestById(id: string): Promise<TutorLeaveRequestRecord | null> {
    const row = await this.prisma.tutorLeaveRequest.findUnique({ where: { id } });
    return row ? { ...row, leaveStatus: row.leaveStatus as LeaveStatus } : null;
  }

  async createLeaveRequest(
    data: Omit<
      TutorLeaveRequestRecord,
      'id' | 'reviewedBy' | 'reviewNotes' | 'submittedAt' | 'reviewedAt' | 'createdAt' | 'updatedAt'
    >,
  ): Promise<TutorLeaveRequestRecord> {
    const row = await this.prisma.tutorLeaveRequest.create({ data });
    return { ...row, leaveStatus: row.leaveStatus as LeaveStatus };
  }

  async updateLeaveRequest(
    id: string,
    data: Partial<Omit<TutorLeaveRequestRecord, 'id' | 'tutorId' | 'submittedAt' | 'createdAt' | 'updatedAt'>>,
  ): Promise<TutorLeaveRequestRecord> {
    const row = await this.prisma.tutorLeaveRequest.update({ where: { id }, data });
    return { ...row, leaveStatus: row.leaveStatus as LeaveStatus };
  }

  async getSchedulingPreferences(tutorId: string): Promise<TutorSchedulingPreferenceRecord | null> {
    return this.prisma.tutorSchedulingPreference.findUnique({ where: { tutorId } });
  }

  async upsertSchedulingPreferences(
    tutorId: string,
    data: Partial<Omit<TutorSchedulingPreferenceRecord, 'id' | 'tutorId' | 'createdAt' | 'updatedAt'>>,
  ): Promise<TutorSchedulingPreferenceRecord> {
    return this.prisma.tutorSchedulingPreference.upsert({
      where: { tutorId },
      create: { tutorId, ...data },
      update: data,
    });
  }

  async listDurationPreferences(tutorId: string): Promise<TutorSessionDurationPreferenceRecord[]> {
    return this.prisma.tutorSessionDurationPreference.findMany({
      where: { tutorId },
      orderBy: { durationMinutes: 'asc' },
    });
  }

  async replaceDurationPreferences(
    tutorId: string,
    durations: Array<{ durationMinutes: number; isEnabled: boolean }>,
  ): Promise<TutorSessionDurationPreferenceRecord[]> {
    await this.prisma.tutorSessionDurationPreference.deleteMany({ where: { tutorId } });
    for (const d of durations) {
      await this.prisma.tutorSessionDurationPreference.create({
        data: { tutorId, durationMinutes: d.durationMinutes, isEnabled: d.isEnabled },
      });
    }
    return this.listDurationPreferences(tutorId);
  }

  private mapRule(row: {
    id: string;
    tutorId: string;
    ruleName: string;
    recurrenceType: string;
    effectiveFrom: Date;
    effectiveUntil: Date | null;
    timezone: string;
    ruleStatus: string;
    createdAt: Date;
    updatedAt: Date;
    windows: TutorAvailabilityWindowRecord[];
  }): TutorAvailabilityRuleRecord {
    return {
      ...row,
      recurrenceType: row.recurrenceType as 'WEEKLY' | 'CUSTOM',
      ruleStatus: row.ruleStatus as 'ACTIVE' | 'INACTIVE' | 'ARCHIVED',
    };
  }
}
