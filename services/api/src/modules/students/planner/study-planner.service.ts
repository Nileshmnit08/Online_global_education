import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ENROLMENT_REPOSITORY, IEnrolmentRepository } from '../../enrolments/interfaces/enrolment.interfaces';
import {
  ActivityHistoryQueryDto,
  CreateLearningGoalDto,
  CreateStudyActivityDto,
  RecordManualStudySessionDto,
  StartStudySessionDto,
  StopStudySessionDto,
  StudyPlanQueryDto,
  UpdateLearningGoalDto,
  UpdateStudyActivityDto,
  UpdateStudyRemindersDto,
} from './study-planner.dto';
import {
  IStudyPlannerRepository,
  STUDY_PLANNER_REPOSITORY,
} from './study-planner.interfaces';

@Injectable()
export class StudyPlannerService {
  constructor(
    @Inject(STUDY_PLANNER_REPOSITORY) private readonly plannerRepo: IStudyPlannerRepository,
    @Inject(ENROLMENT_REPOSITORY) private readonly enrolmentRepo: IEnrolmentRepository,
  ) {}

  async getStudyPlan(studentId: string, query: StudyPlanQueryDto) {
    if (query.academicContextId) {
      await this.validateAcademicContext(studentId, query.academicContextId);
    }

    const view = query.view ?? 'WEEKLY';
    const anchor = query.anchorDate ? new Date(query.anchorDate) : new Date();
    const { fromDate, toDate } = this.computeRange(anchor, view);

    const activities = await this.plannerRepo.listActivities(studentId, {
      fromDate,
      toDate,
      academicContextId: query.academicContextId,
    });

    const now = new Date();
    const overdue = activities.filter(
      (a) =>
        (a.activityStatus === 'PLANNED' || a.activityStatus === 'IN_PROGRESS') &&
        a.scheduledEndAt.getTime() < now.getTime(),
    );
    const upcoming = activities.filter(
      (a) =>
        (a.activityStatus === 'PLANNED' || a.activityStatus === 'IN_PROGRESS') &&
        a.scheduledEndAt.getTime() >= now.getTime(),
    );
    const completed = activities.filter((a) => a.activityStatus === 'COMPLETED');

    return {
      view,
      range: { fromDate: fromDate.toISOString(), toDate: toDate.toISOString() },
      activities,
      upcoming,
      overdue,
      completed,
    };
  }

  async createStudyActivity(studentId: string, dto: CreateStudyActivityDto) {
    if (dto.academicContextId) {
      await this.validateAcademicContext(studentId, dto.academicContextId);
    }

    const start = new Date(dto.scheduledStartAt);
    const end = new Date(dto.scheduledEndAt);
    if (end.getTime() <= start.getTime()) {
      throw new BadRequestException('scheduledEndAt must be after scheduledStartAt');
    }

    return this.plannerRepo.createActivity({
      studentId,
      academicContextId: dto.academicContextId ?? null,
      courseId: dto.courseId ?? null,
      subjectId: dto.subjectId ?? null,
      academicUnitId: dto.academicUnitId ?? null,
      title: dto.title.trim(),
      description: dto.description ?? null,
      activityType: dto.activityType,
      priority: dto.priority ?? 'MEDIUM',
      scheduledStartAt: start,
      scheduledEndAt: end,
      timezone: dto.timezone ?? 'UTC',
      activityStatus: 'PLANNED',
      reminderEnabled: dto.reminderEnabled ?? true,
    });
  }

  async updateStudyActivity(studentId: string, activityId: string, dto: UpdateStudyActivityDto) {
    const existing = await this.requireOwnedActivity(studentId, activityId);

    const nextStart = dto.scheduledStartAt ? new Date(dto.scheduledStartAt) : existing.scheduledStartAt;
    const nextEnd = dto.scheduledEndAt ? new Date(dto.scheduledEndAt) : existing.scheduledEndAt;
    if (nextEnd.getTime() <= nextStart.getTime()) {
      throw new BadRequestException('scheduledEndAt must be after scheduledStartAt');
    }

    return this.plannerRepo.updateActivity(activityId, {
      ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
      ...(dto.description !== undefined ? { description: dto.description } : {}),
      ...(dto.activityType !== undefined ? { activityType: dto.activityType } : {}),
      ...(dto.priority !== undefined ? { priority: dto.priority } : {}),
      ...(dto.scheduledStartAt !== undefined ? { scheduledStartAt: nextStart } : {}),
      ...(dto.scheduledEndAt !== undefined ? { scheduledEndAt: nextEnd } : {}),
      ...(dto.timezone !== undefined ? { timezone: dto.timezone } : {}),
      ...(dto.activityStatus !== undefined ? { activityStatus: dto.activityStatus } : {}),
      ...(dto.reminderEnabled !== undefined ? { reminderEnabled: dto.reminderEnabled } : {}),
    });
  }

  async completeStudyActivity(studentId: string, activityId: string) {
    const existing = await this.requireOwnedActivity(studentId, activityId);
    if (existing.activityStatus === 'SKIPPED' || existing.activityStatus === 'CANCELLED') {
      throw new BadRequestException('Skipped or cancelled activities cannot be marked completed');
    }

    const now = new Date();
    const updated = await this.plannerRepo.updateActivity(activityId, {
      activityStatus: 'COMPLETED',
      completedAt: existing.completedAt ?? now,
    });

    await this.plannerRepo.recordActivityEvent({
      studentId,
      academicContextId: updated.academicContextId,
      eventType: 'STUDY_ACTIVITY_COMPLETED',
      sourceModule: 'STUDY_PLANNER',
      sourceRecordId: updated.id,
      eventTitle: `Completed: ${updated.title}`,
      eventMetadata: { activityType: updated.activityType },
      occurredAt: now,
    });

    return updated;
  }

  async skipStudyActivity(studentId: string, activityId: string) {
    await this.requireOwnedActivity(studentId, activityId);
    return this.plannerRepo.updateActivity(activityId, {
      activityStatus: 'SKIPPED',
      completedAt: null,
    });
  }

  async listLearningGoals(studentId: string) {
    const goals = await this.plannerRepo.listGoals(studentId);
    return { goals };
  }

  async createLearningGoal(studentId: string, dto: CreateLearningGoalDto) {
    if (dto.academicContextId) {
      await this.validateAcademicContext(studentId, dto.academicContextId);
    }

    const startDate = new Date(dto.startDate);
    const targetDate = new Date(dto.targetDate);
    if (targetDate.getTime() < startDate.getTime()) {
      throw new BadRequestException('targetDate must be on or after startDate');
    }

    return this.plannerRepo.createGoal({
      studentId,
      academicContextId: dto.academicContextId ?? null,
      courseId: dto.courseId ?? null,
      subjectId: dto.subjectId ?? null,
      goalType: dto.goalType,
      title: dto.title.trim(),
      description: dto.description ?? null,
      targetValue: dto.targetValue,
      currentValue: 0,
      measurementUnit: dto.measurementUnit ?? 'HOURS',
      startDate,
      targetDate,
      goalStatus: 'NOT_STARTED',
      completionSource: dto.completionSource ?? 'MANUAL',
    });
  }

  async updateLearningGoal(studentId: string, goalId: string, dto: UpdateLearningGoalDto) {
    const existing = await this.requireOwnedGoal(studentId, goalId);

    // Rule: Expired goals must not be silently marked completed
    if (existing.goalStatus === 'EXPIRED' && dto.goalStatus === 'COMPLETED') {
      throw new BadRequestException('Expired goals cannot be marked completed');
    }

    const nextCurrent = dto.currentValue ?? existing.currentValue;
    const nextTarget = dto.targetValue ?? existing.targetValue;
    let nextStatus = dto.goalStatus ?? existing.goalStatus;

    if (
      dto.goalStatus === undefined &&
      existing.goalStatus !== 'EXPIRED' &&
      existing.goalStatus !== 'PAUSED'
    ) {
      if (nextCurrent >= nextTarget) {
        nextStatus = 'COMPLETED';
      } else if (nextCurrent > 0) {
        nextStatus = 'IN_PROGRESS';
      }
    }

    const updated = await this.plannerRepo.updateGoal(goalId, {
      ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
      ...(dto.currentValue !== undefined ? { currentValue: dto.currentValue } : {}),
      ...(dto.targetValue !== undefined ? { targetValue: dto.targetValue } : {}),
      ...(dto.targetDate !== undefined ? { targetDate: new Date(dto.targetDate) } : {}),
      goalStatus: nextStatus,
    });

    if (existing.goalStatus !== 'COMPLETED' && updated.goalStatus === 'COMPLETED') {
      await this.plannerRepo.recordActivityEvent({
        studentId,
        academicContextId: updated.academicContextId,
        eventType: 'LEARNING_GOAL_ACHIEVED',
        sourceModule: 'STUDY_PLANNER',
        sourceRecordId: updated.id,
        eventTitle: `Goal Achieved: ${updated.title}`,
        eventMetadata: { targetValue: updated.targetValue, unit: updated.measurementUnit },
        occurredAt: new Date(),
      });
    }

    return updated;
  }

  async listStudySessions(studentId: string) {
    const sessions = await this.plannerRepo.listSessions(studentId);
    return { sessions };
  }

  async startStudySession(studentId: string, dto: StartStudySessionDto) {
    if (dto.academicContextId) {
      await this.validateAcademicContext(studentId, dto.academicContextId);
    }
    if (dto.studyActivityId) {
      await this.requireOwnedActivity(studentId, dto.studyActivityId);
    }

    const active = await this.plannerRepo.findActiveTimerSession(studentId);
    if (active) {
      throw new ConflictException('An active study timer session is already running');
    }

    return this.plannerRepo.createSession({
      studentId,
      academicContextId: dto.academicContextId ?? null,
      studyActivityId: dto.studyActivityId ?? null,
      courseId: dto.courseId ?? null,
      subjectId: dto.subjectId ?? null,
      startedAt: new Date(),
      endedAt: null,
      durationSeconds: 0,
      sessionSource: 'TIMER',
      sessionStatus: 'ACTIVE',
      notes: dto.notes ?? null,
    });
  }

  async stopStudySession(studentId: string, sessionId: string, dto: StopStudySessionDto) {
    const session = await this.requireOwnedSession(studentId, sessionId);
    if (session.sessionSource !== 'TIMER' || session.sessionStatus === 'COMPLETED') {
      throw new BadRequestException('Only an active or paused timer session can be stopped');
    }

    const endedAt = new Date();
    const wallClockSeconds = Math.max(
      0,
      Math.floor((endedAt.getTime() - session.startedAt.getTime()) / 1000),
    );
    const durationSeconds =
      dto.activeDurationSeconds !== undefined
        ? Math.min(dto.activeDurationSeconds, wallClockSeconds)
        : wallClockSeconds;

    const updated = await this.plannerRepo.updateSession(sessionId, {
      endedAt,
      durationSeconds,
      sessionStatus: 'COMPLETED',
      ...(dto.notes !== undefined ? { notes: dto.notes } : {}),
    });

    await this.plannerRepo.recordActivityEvent({
      studentId,
      academicContextId: updated.academicContextId,
      eventType: 'STUDY_SESSION_COMPLETED',
      sourceModule: 'STUDY_PLANNER',
      sourceRecordId: updated.id,
      eventTitle: `Study session recorded (${Math.round(durationSeconds / 60)} min)`,
      eventMetadata: { sessionSource: 'TIMER', durationSeconds },
      occurredAt: endedAt,
    });

    return updated;
  }

  async recordManualStudySession(studentId: string, dto: RecordManualStudySessionDto) {
    if (dto.academicContextId) {
      await this.validateAcademicContext(studentId, dto.academicContextId);
    }
    if (dto.studyActivityId) {
      await this.requireOwnedActivity(studentId, dto.studyActivityId);
    }

    const startedAt = new Date(dto.startedAt);
    const endedAt = new Date(dto.endedAt);
    if (endedAt.getTime() <= startedAt.getTime()) {
      throw new BadRequestException('endedAt must be after startedAt');
    }

    // Prevent double-counting against overlapping TIMER sessions
    const existingSessions = await this.plannerRepo.listSessions(studentId);
    const overlapsTimer = existingSessions.some((s) => {
      if (s.sessionSource !== 'TIMER' || s.sessionStatus === 'CANCELLED') return false;
      const sEnd = s.endedAt?.getTime() ?? Date.now();
      return startedAt.getTime() < sEnd && endedAt.getTime() > s.startedAt.getTime();
    });
    if (overlapsTimer) {
      throw new ConflictException(
        'Manual session overlaps an existing timer-recorded study session',
      );
    }

    const durationSeconds = Math.floor((endedAt.getTime() - startedAt.getTime()) / 1000);
    const created = await this.plannerRepo.createSession({
      studentId,
      academicContextId: dto.academicContextId ?? null,
      studyActivityId: dto.studyActivityId ?? null,
      courseId: dto.courseId ?? null,
      subjectId: dto.subjectId ?? null,
      startedAt,
      endedAt,
      durationSeconds,
      sessionSource: 'MANUAL',
      sessionStatus: 'COMPLETED',
      notes: dto.notes ?? null,
    });

    await this.plannerRepo.recordActivityEvent({
      studentId,
      academicContextId: created.academicContextId,
      eventType: 'MANUAL_STUDY_SESSION_RECORDED',
      sourceModule: 'STUDY_PLANNER',
      sourceRecordId: created.id,
      eventTitle: `Manual study logged (${Math.round(durationSeconds / 60)} min)`,
      eventMetadata: { sessionSource: 'MANUAL', durationSeconds },
      occurredAt: endedAt,
    });

    return created;
  }

  async getLearningActivityTimeline(studentId: string, query: ActivityHistoryQueryDto) {
    if (query.academicContextId) {
      await this.validateAcademicContext(studentId, query.academicContextId);
    }
    const events = await this.plannerRepo.listActivityEvents(studentId, {
      fromDate: query.fromDate ? new Date(query.fromDate) : undefined,
      toDate: query.toDate ? new Date(query.toDate) : undefined,
      academicContextId: query.academicContextId,
      eventType: query.eventType,
    });
    return { events };
  }

  async getStudySummary(studentId: string) {
    const [activities, goals, sessions] = await Promise.all([
      this.plannerRepo.listActivities(studentId),
      this.plannerRepo.listGoals(studentId),
      this.plannerRepo.listSessions(studentId),
    ]);

    const completedSessions = sessions.filter((s) => s.sessionStatus === 'COMPLETED');
    const timerDurationSeconds = completedSessions
      .filter((s) => s.sessionSource === 'TIMER')
      .reduce((acc, s) => acc + s.durationSeconds, 0);
    const manualDurationSeconds = completedSessions
      .filter((s) => s.sessionSource === 'MANUAL')
      .reduce((acc, s) => acc + s.durationSeconds, 0);

    return {
      activities: {
        total: activities.length,
        planned: activities.filter((a) => a.activityStatus === 'PLANNED').length,
        completed: activities.filter((a) => a.activityStatus === 'COMPLETED').length,
        skipped: activities.filter((a) => a.activityStatus === 'SKIPPED').length,
      },
      goals: {
        total: goals.length,
        active: goals.filter((g) => g.goalStatus === 'IN_PROGRESS' || g.goalStatus === 'NOT_STARTED')
          .length,
        completed: goals.filter((g) => g.goalStatus === 'COMPLETED').length,
      },
      studyTime: {
        timerDurationSeconds,
        manualDurationSeconds,
        totalDurationSeconds: timerDurationSeconds + manualDurationSeconds,
      },
    };
  }

  async getReminderPreferences(studentId: string) {
    const preferences = await this.plannerRepo.listReminderPreferences(studentId);
    return { preferences };
  }

  async updateReminderPreferences(studentId: string, dto: UpdateStudyRemindersDto) {
    const preferences = await this.plannerRepo.upsertReminderPreferences(studentId, dto.preferences);
    return { preferences };
  }

  private async validateAcademicContext(studentId: string, academicContextId: string) {
    const enrolments = await this.enrolmentRepo.listEnrolmentsByStudent(studentId);
    const match = enrolments.find((e) => e.id === academicContextId && e.status === 'ACTIVE');
    if (!match) {
      throw new ForbiddenException('Academic context does not belong to an active enrolment');
    }
  }

  private async requireOwnedActivity(studentId: string, activityId: string) {
    const activity = await this.plannerRepo.findActivityById(activityId);
    if (!activity) {
      throw new NotFoundException('Study activity not found');
    }
    if (activity.studentId !== studentId) {
      throw new ForbiddenException('Cannot access another student’s study activity');
    }
    return activity;
  }

  private async requireOwnedGoal(studentId: string, goalId: string) {
    const goal = await this.plannerRepo.findGoalById(goalId);
    if (!goal) {
      throw new NotFoundException('Learning goal not found');
    }
    if (goal.studentId !== studentId) {
      throw new ForbiddenException('Cannot access another student’s learning goal');
    }
    return goal;
  }

  private async requireOwnedSession(studentId: string, sessionId: string) {
    const session = await this.plannerRepo.findSessionById(sessionId);
    if (!session) {
      throw new NotFoundException('Study session not found');
    }
    if (session.studentId !== studentId) {
      throw new ForbiddenException('Cannot access another student’s study session');
    }
    return session;
  }

  private computeRange(anchor: Date, view: 'DAILY' | 'WEEKLY' | 'MONTHLY') {
    const start = new Date(Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth(), anchor.getUTCDate()));
    if (view === 'DAILY') {
      const end = new Date(start.getTime() + 24 * 3600 * 1000 - 1);
      return { fromDate: start, toDate: end };
    }
    if (view === 'WEEKLY') {
      const day = start.getUTCDay();
      const fromDate = new Date(start.getTime() - day * 24 * 3600 * 1000);
      const toDate = new Date(fromDate.getTime() + 7 * 24 * 3600 * 1000 - 1);
      return { fromDate, toDate };
    }
    const fromDate = new Date(Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth(), 1));
    const toDate = new Date(Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth() + 1, 0, 23, 59, 59, 999));
    return { fromDate, toDate };
  }
}
