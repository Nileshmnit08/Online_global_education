import { randomUUID } from 'crypto';
import {
  IStudyPlannerRepository,
  LearningActivityEventRecord,
  LearningGoalRecord,
  StudyActivityRecord,
  StudyActivityStatus,
  StudyReminderPreferenceRecord,
  StudyReminderType,
  StudySessionRecord,
} from '../study-planner.interfaces';

export class InMemoryStudyPlannerRepository implements IStudyPlannerRepository {
  private readonly activities = new Map<string, StudyActivityRecord>();
  private readonly goals = new Map<string, LearningGoalRecord>();
  private readonly sessions = new Map<string, StudySessionRecord>();
  private readonly events: LearningActivityEventRecord[] = [];
  private readonly reminders = new Map<string, StudyReminderPreferenceRecord[]>();

  async listActivities(
    studentId: string,
    filter?: {
      fromDate?: Date;
      toDate?: Date;
      status?: StudyActivityStatus;
      academicContextId?: string;
    },
  ): Promise<StudyActivityRecord[]> {
    return Array.from(this.activities.values()).filter((a) => {
      if (a.studentId !== studentId) return false;
      if (filter?.status && a.activityStatus !== filter.status) return false;
      if (filter?.academicContextId && a.academicContextId !== filter.academicContextId) return false;
      if (filter?.fromDate && a.scheduledStartAt.getTime() < filter.fromDate.getTime()) return false;
      if (filter?.toDate && a.scheduledStartAt.getTime() > filter.toDate.getTime()) return false;
      return true;
    });
  }

  async findActivityById(id: string): Promise<StudyActivityRecord | null> {
    return this.activities.get(id) ?? null;
  }

  async createActivity(
    data: Omit<StudyActivityRecord, 'id' | 'completedAt' | 'createdAt' | 'updatedAt'>,
  ): Promise<StudyActivityRecord> {
    const now = new Date();
    const record: StudyActivityRecord = {
      ...data,
      id: randomUUID(),
      completedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    this.activities.set(record.id, record);
    return record;
  }

  async updateActivity(
    id: string,
    data: Partial<Omit<StudyActivityRecord, 'id' | 'studentId' | 'createdAt' | 'updatedAt'>>,
  ): Promise<StudyActivityRecord> {
    const existing = this.activities.get(id)!;
    const updated: StudyActivityRecord = {
      ...existing,
      ...data,
      updatedAt: new Date(),
    };
    this.activities.set(id, updated);
    return updated;
  }

  async listGoals(studentId: string): Promise<LearningGoalRecord[]> {
    return Array.from(this.goals.values()).filter((g) => g.studentId === studentId);
  }

  async findGoalById(id: string): Promise<LearningGoalRecord | null> {
    return this.goals.get(id) ?? null;
  }

  async createGoal(
    data: Omit<LearningGoalRecord, 'id' | 'createdAt' | 'updatedAt'>,
  ): Promise<LearningGoalRecord> {
    const now = new Date();
    const record: LearningGoalRecord = {
      ...data,
      id: randomUUID(),
      createdAt: now,
      updatedAt: now,
    };
    this.goals.set(record.id, record);
    return record;
  }

  async updateGoal(
    id: string,
    data: Partial<Omit<LearningGoalRecord, 'id' | 'studentId' | 'createdAt' | 'updatedAt'>>,
  ): Promise<LearningGoalRecord> {
    const existing = this.goals.get(id)!;
    const updated: LearningGoalRecord = {
      ...existing,
      ...data,
      updatedAt: new Date(),
    };
    this.goals.set(id, updated);
    return updated;
  }

  async listSessions(studentId: string): Promise<StudySessionRecord[]> {
    return Array.from(this.sessions.values()).filter((s) => s.studentId === studentId);
  }

  async findSessionById(id: string): Promise<StudySessionRecord | null> {
    return this.sessions.get(id) ?? null;
  }

  async findActiveTimerSession(studentId: string): Promise<StudySessionRecord | null> {
    return (
      Array.from(this.sessions.values()).find(
        (s) =>
          s.studentId === studentId &&
          s.sessionSource === 'TIMER' &&
          (s.sessionStatus === 'ACTIVE' || s.sessionStatus === 'PAUSED'),
      ) ?? null
    );
  }

  async createSession(
    data: Omit<StudySessionRecord, 'id' | 'createdAt' | 'updatedAt'>,
  ): Promise<StudySessionRecord> {
    const now = new Date();
    const record: StudySessionRecord = {
      ...data,
      id: randomUUID(),
      createdAt: now,
      updatedAt: now,
    };
    this.sessions.set(record.id, record);
    return record;
  }

  async updateSession(
    id: string,
    data: Partial<Omit<StudySessionRecord, 'id' | 'studentId' | 'createdAt' | 'updatedAt'>>,
  ): Promise<StudySessionRecord> {
    const existing = this.sessions.get(id)!;
    const updated: StudySessionRecord = {
      ...existing,
      ...data,
      updatedAt: new Date(),
    };
    this.sessions.set(id, updated);
    return updated;
  }

  async listActivityEvents(
    studentId: string,
    filter?: { fromDate?: Date; toDate?: Date; academicContextId?: string; eventType?: string },
  ): Promise<LearningActivityEventRecord[]> {
    return this.events.filter((e) => {
      if (e.studentId !== studentId) return false;
      if (filter?.academicContextId && e.academicContextId !== filter.academicContextId) return false;
      if (filter?.eventType && e.eventType !== filter.eventType) return false;
      if (filter?.fromDate && e.occurredAt.getTime() < filter.fromDate.getTime()) return false;
      if (filter?.toDate && e.occurredAt.getTime() > filter.toDate.getTime()) return false;
      return true;
    });
  }

  async recordActivityEvent(
    data: Omit<LearningActivityEventRecord, 'id' | 'createdAt'>,
  ): Promise<LearningActivityEventRecord> {
    const record: LearningActivityEventRecord = {
      ...data,
      id: randomUUID(),
      createdAt: new Date(),
    };
    this.events.push(record);
    return record;
  }

  async listReminderPreferences(studentId: string): Promise<StudyReminderPreferenceRecord[]> {
    return this.reminders.get(studentId) ?? [];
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
    const existing = [...(this.reminders.get(studentId) ?? [])];
    const now = new Date();
    for (const item of items) {
      const idx = existing.findIndex((p) => p.reminderType === item.reminderType);
      const record: StudyReminderPreferenceRecord = {
        id: idx >= 0 ? existing[idx].id : randomUUID(),
        studentId,
        reminderType: item.reminderType,
        enabled: item.enabled,
        reminderOffsetMinutes: item.reminderOffsetMinutes,
        quietHoursStart: item.quietHoursStart ?? null,
        quietHoursEnd: item.quietHoursEnd ?? null,
        timezone: item.timezone,
        createdAt: idx >= 0 ? existing[idx].createdAt : now,
        updatedAt: now,
      };
      if (idx >= 0) existing[idx] = record;
      else existing.push(record);
    }
    this.reminders.set(studentId, existing);
    return existing;
  }
}
