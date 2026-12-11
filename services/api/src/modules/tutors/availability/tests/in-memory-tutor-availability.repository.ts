import { randomUUID } from 'crypto';
import {
  ITutorAvailabilityRepository,
  LeaveStatus,
  TutorAvailabilityExceptionRecord,
  TutorAvailabilityRuleRecord,
  TutorAvailabilityWindowRecord,
  TutorLeaveRequestRecord,
  TutorSchedulingPreferenceRecord,
  TutorSessionDurationPreferenceRecord,
} from '../tutor-availability.interfaces';

export class InMemoryTutorAvailabilityRepository implements ITutorAvailabilityRepository {
  private readonly rules = new Map<string, TutorAvailabilityRuleRecord>();
  private readonly exceptions = new Map<string, TutorAvailabilityExceptionRecord>();
  private readonly leaves = new Map<string, TutorLeaveRequestRecord>();
  private readonly prefs = new Map<string, TutorSchedulingPreferenceRecord>();
  private readonly durations = new Map<string, TutorSessionDurationPreferenceRecord[]>();

  async listRules(tutorId: string): Promise<TutorAvailabilityRuleRecord[]> {
    return Array.from(this.rules.values()).filter((r) => r.tutorId === tutorId);
  }

  async findRuleById(id: string): Promise<TutorAvailabilityRuleRecord | null> {
    return this.rules.get(id) ?? null;
  }

  async createRule(
    data: Omit<TutorAvailabilityRuleRecord, 'id' | 'windows' | 'createdAt' | 'updatedAt'>,
    windows: Array<
      Omit<TutorAvailabilityWindowRecord, 'id' | 'availabilityRuleId' | 'createdAt' | 'updatedAt'>
    >,
  ): Promise<TutorAvailabilityRuleRecord> {
    const now = new Date();
    const ruleId = randomUUID();
    const record: TutorAvailabilityRuleRecord = {
      ...data,
      id: ruleId,
      windows: windows.map((w) => ({
        ...w,
        id: randomUUID(),
        availabilityRuleId: ruleId,
        createdAt: now,
        updatedAt: now,
      })),
      createdAt: now,
      updatedAt: now,
    };
    this.rules.set(ruleId, record);
    return record;
  }

  async updateRule(
    id: string,
    data: Partial<Omit<TutorAvailabilityRuleRecord, 'id' | 'tutorId' | 'windows' | 'createdAt' | 'updatedAt'>>,
    windows?: Array<
      Omit<TutorAvailabilityWindowRecord, 'id' | 'availabilityRuleId' | 'createdAt' | 'updatedAt'>
    >,
  ): Promise<TutorAvailabilityRuleRecord> {
    const existing = this.rules.get(id)!;
    const now = new Date();
    const updated: TutorAvailabilityRuleRecord = {
      ...existing,
      ...data,
      windows: windows
        ? windows.map((w) => ({
            ...w,
            id: randomUUID(),
            availabilityRuleId: id,
            createdAt: now,
            updatedAt: now,
          }))
        : existing.windows,
      updatedAt: now,
    };
    this.rules.set(id, updated);
    return updated;
  }

  async listExceptions(tutorId: string): Promise<TutorAvailabilityExceptionRecord[]> {
    return Array.from(this.exceptions.values()).filter((e) => e.tutorId === tutorId);
  }

  async findExceptionById(id: string): Promise<TutorAvailabilityExceptionRecord | null> {
    return this.exceptions.get(id) ?? null;
  }

  async createException(
    data: Omit<TutorAvailabilityExceptionRecord, 'id' | 'createdAt' | 'updatedAt'>,
  ): Promise<TutorAvailabilityExceptionRecord> {
    const now = new Date();
    const record: TutorAvailabilityExceptionRecord = { ...data, id: randomUUID(), createdAt: now, updatedAt: now };
    this.exceptions.set(record.id, record);
    return record;
  }

  async updateException(
    id: string,
    data: Partial<
      Omit<TutorAvailabilityExceptionRecord, 'id' | 'tutorId' | 'createdBy' | 'createdAt' | 'updatedAt'>
    >,
  ): Promise<TutorAvailabilityExceptionRecord> {
    const existing = this.exceptions.get(id)!;
    const updated: TutorAvailabilityExceptionRecord = { ...existing, ...data, updatedAt: new Date() };
    this.exceptions.set(id, updated);
    return updated;
  }

  async deleteException(id: string): Promise<void> {
    this.exceptions.delete(id);
  }

  async listLeaveRequests(filter?: {
    tutorId?: string;
    status?: LeaveStatus;
  }): Promise<TutorLeaveRequestRecord[]> {
    return Array.from(this.leaves.values()).filter(
      (l) =>
        (!filter?.tutorId || l.tutorId === filter.tutorId) &&
        (!filter?.status || l.leaveStatus === filter.status),
    );
  }

  async findLeaveRequestById(id: string): Promise<TutorLeaveRequestRecord | null> {
    return this.leaves.get(id) ?? null;
  }

  async createLeaveRequest(
    data: Omit<
      TutorLeaveRequestRecord,
      'id' | 'reviewedBy' | 'reviewNotes' | 'submittedAt' | 'reviewedAt' | 'createdAt' | 'updatedAt'
    >,
  ): Promise<TutorLeaveRequestRecord> {
    const now = new Date();
    const record: TutorLeaveRequestRecord = {
      ...data,
      id: randomUUID(),
      reviewedBy: null,
      reviewNotes: null,
      submittedAt: now,
      reviewedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    this.leaves.set(record.id, record);
    return record;
  }

  async updateLeaveRequest(
    id: string,
    data: Partial<Omit<TutorLeaveRequestRecord, 'id' | 'tutorId' | 'submittedAt' | 'createdAt' | 'updatedAt'>>,
  ): Promise<TutorLeaveRequestRecord> {
    const existing = this.leaves.get(id)!;
    const updated: TutorLeaveRequestRecord = { ...existing, ...data, updatedAt: new Date() };
    this.leaves.set(id, updated);
    return updated;
  }

  async getSchedulingPreferences(tutorId: string): Promise<TutorSchedulingPreferenceRecord | null> {
    return this.prefs.get(tutorId) ?? null;
  }

  async upsertSchedulingPreferences(
    tutorId: string,
    data: Partial<Omit<TutorSchedulingPreferenceRecord, 'id' | 'tutorId' | 'createdAt' | 'updatedAt'>>,
  ): Promise<TutorSchedulingPreferenceRecord> {
    const existing = this.prefs.get(tutorId);
    const now = new Date();
    const record: TutorSchedulingPreferenceRecord = {
      id: existing?.id ?? randomUUID(),
      tutorId,
      minimumNoticeMinutes: data.minimumNoticeMinutes ?? existing?.minimumNoticeMinutes ?? 120,
      maximumBookingDays: data.maximumBookingDays ?? existing?.maximumBookingDays ?? 60,
      bufferMinutes: data.bufferMinutes ?? existing?.bufferMinutes ?? 10,
      maximumSessionsPerDay: data.maximumSessionsPerDay ?? existing?.maximumSessionsPerDay ?? 8,
      maximumDailyTeachingMinutes:
        data.maximumDailyTeachingMinutes ?? existing?.maximumDailyTeachingMinutes ?? 480,
      maximumConsecutiveSessions:
        data.maximumConsecutiveSessions ?? existing?.maximumConsecutiveSessions ?? 3,
      timezone: data.timezone ?? existing?.timezone ?? 'UTC',
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    this.prefs.set(tutorId, record);
    return record;
  }

  async listDurationPreferences(tutorId: string): Promise<TutorSessionDurationPreferenceRecord[]> {
    return this.durations.get(tutorId) ?? [];
  }

  async replaceDurationPreferences(
    tutorId: string,
    durations: Array<{ durationMinutes: number; isEnabled: boolean }>,
  ): Promise<TutorSessionDurationPreferenceRecord[]> {
    const now = new Date();
    const records: TutorSessionDurationPreferenceRecord[] = durations.map((d) => ({
      id: randomUUID(),
      tutorId,
      durationMinutes: d.durationMinutes,
      isEnabled: d.isEnabled,
      createdAt: now,
    }));
    this.durations.set(tutorId, records);
    return records;
  }
}
