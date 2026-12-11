import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ITutorsRepository, TUTORS_REPOSITORY, TutorProfileRecord } from '../interfaces/tutors.interfaces';
import {
  AdminLeaveDecisionDto,
  AdminLeaveQueryDto,
  AvailabilityCalendarQueryDto,
  AvailabilitySlotsQueryDto,
  AvailabilityWindowInputDto,
  CreateAvailabilityExceptionDto,
  CreateAvailabilityRuleDto,
  CreateLeaveRequestDto,
  UpdateAvailabilityExceptionDto,
  UpdateAvailabilityRuleDto,
  UpdateSchedulingPreferencesDto,
} from './tutor-availability.dto';
import {
  CalculatedSlot,
  ITutorAvailabilityRepository,
  TUTOR_AVAILABILITY_REPOSITORY,
} from './tutor-availability.interfaces';

@Injectable()
export class TutorAvailabilityService {
  constructor(
    @Inject(TUTOR_AVAILABILITY_REPOSITORY) private readonly availRepo: ITutorAvailabilityRepository,
    @Inject(TUTORS_REPOSITORY) private readonly tutorsRepo: ITutorsRepository,
  ) {}

  async getAvailabilityOverview(userId: string) {
    const tutor = await this.requireTutorProfile(userId);
    const [rules, exceptions, leaveRequests, schedulingPreferences, sessionDurations] =
      await Promise.all([
        this.availRepo.listRules(tutor.id),
        this.availRepo.listExceptions(tutor.id),
        this.availRepo.listLeaveRequests({ tutorId: tutor.id }),
        this.availRepo.getSchedulingPreferences(tutor.id),
        this.availRepo.listDurationPreferences(tutor.id),
      ]);
    return {
      tutorId: tutor.id,
      verificationStatus: tutor.verificationStatus,
      rules,
      exceptions,
      leaveRequests,
      schedulingPreferences,
      sessionDurations,
    };
  }

  async createRule(userId: string, dto: CreateAvailabilityRuleDto) {
    const tutor = await this.requireApprovedTutor(userId);
    this.assertValidTimezone(dto.timezone);

    const effectiveFrom = new Date(dto.effectiveFrom);
    const effectiveUntil = dto.effectiveUntil ? new Date(dto.effectiveUntil) : null;
    if (effectiveUntil && effectiveUntil.getTime() < effectiveFrom.getTime()) {
      throw new BadRequestException('effectiveUntil must be on or after effectiveFrom');
    }

    await this.validateWindows(tutor.id, dto.windows);

    return this.availRepo.createRule(
      {
        tutorId: tutor.id,
        ruleName: dto.ruleName.trim(),
        recurrenceType: dto.recurrenceType ?? 'WEEKLY',
        effectiveFrom,
        effectiveUntil,
        timezone: dto.timezone,
        ruleStatus: 'ACTIVE',
      },
      dto.windows.map((w) => ({
        weekday: w.weekday,
        startTime: w.startTime,
        endTime: w.endTime,
        academicPathwayId: w.academicPathwayId ?? null,
        subjectId: w.subjectId ?? null,
        courseId: w.courseId ?? null,
        educationLevelId: w.educationLevelId ?? null,
      })),
    );
  }

  async updateRule(userId: string, ruleId: string, dto: UpdateAvailabilityRuleDto) {
    const tutor = await this.requireApprovedTutor(userId);
    const existing = await this.availRepo.findRuleById(ruleId);
    if (!existing) throw new NotFoundException('Availability rule not found');
    if (existing.tutorId !== tutor.id) {
      throw new ForbiddenException('Cannot modify another tutor’s availability rule');
    }
    if (dto.timezone) this.assertValidTimezone(dto.timezone);
    if (dto.windows) await this.validateWindows(tutor.id, dto.windows);

    return this.availRepo.updateRule(
      ruleId,
      {
        ...(dto.ruleName !== undefined ? { ruleName: dto.ruleName.trim() } : {}),
        ...(dto.effectiveUntil !== undefined
          ? { effectiveUntil: new Date(dto.effectiveUntil) }
          : {}),
        ...(dto.timezone !== undefined ? { timezone: dto.timezone } : {}),
      },
      dto.windows?.map((w) => ({
        weekday: w.weekday,
        startTime: w.startTime,
        endTime: w.endTime,
        academicPathwayId: w.academicPathwayId ?? null,
        subjectId: w.subjectId ?? null,
        courseId: w.courseId ?? null,
        educationLevelId: w.educationLevelId ?? null,
      })),
    );
  }

  async deactivateRule(userId: string, ruleId: string) {
    const tutor = await this.requireTutorProfile(userId);
    const existing = await this.availRepo.findRuleById(ruleId);
    if (!existing) throw new NotFoundException('Availability rule not found');
    if (existing.tutorId !== tutor.id) {
      throw new ForbiddenException('Cannot deactivate another tutor’s availability rule');
    }
    return this.availRepo.updateRule(ruleId, { ruleStatus: 'INACTIVE' });
  }

  async addException(userId: string, dto: CreateAvailabilityExceptionDto) {
    const tutor = await this.requireApprovedTutor(userId);
    this.assertValidTimezone(dto.timezone);
    const startAt = new Date(dto.startAt);
    const endAt = new Date(dto.endAt);
    if (endAt.getTime() <= startAt.getTime()) {
      throw new BadRequestException('endAt must be after startAt');
    }

    return this.availRepo.createException({
      tutorId: tutor.id,
      exceptionType: dto.exceptionType,
      startAt,
      endAt,
      timezone: dto.timezone,
      reason: dto.reason ?? null,
      createdBy: userId,
    });
  }

  async updateException(userId: string, exceptionId: string, dto: UpdateAvailabilityExceptionDto) {
    const tutor = await this.requireApprovedTutor(userId);
    const existing = await this.availRepo.findExceptionById(exceptionId);
    if (!existing) throw new NotFoundException('Availability exception not found');
    if (existing.tutorId !== tutor.id) {
      throw new ForbiddenException('Cannot modify another tutor’s exception');
    }
    const nextStart = dto.startAt ? new Date(dto.startAt) : existing.startAt;
    const nextEnd = dto.endAt ? new Date(dto.endAt) : existing.endAt;
    if (nextEnd.getTime() <= nextStart.getTime()) {
      throw new BadRequestException('endAt must be after startAt');
    }
    return this.availRepo.updateException(exceptionId, {
      ...(dto.exceptionType !== undefined ? { exceptionType: dto.exceptionType } : {}),
      ...(dto.startAt !== undefined ? { startAt: nextStart } : {}),
      ...(dto.endAt !== undefined ? { endAt: nextEnd } : {}),
      ...(dto.reason !== undefined ? { reason: dto.reason } : {}),
    });
  }

  async removeException(userId: string, exceptionId: string) {
    const tutor = await this.requireTutorProfile(userId);
    const existing = await this.availRepo.findExceptionById(exceptionId);
    if (!existing) throw new NotFoundException('Availability exception not found');
    if (existing.tutorId !== tutor.id) {
      throw new ForbiddenException('Cannot remove another tutor’s exception');
    }
    await this.availRepo.deleteException(exceptionId);
    return { deleted: true };
  }

  async getCalendar(userId: string, query: AvailabilityCalendarQueryDto) {
    const tutor = await this.requireTutorProfile(userId);
    const view = query.view ?? 'WEEK';
    const anchor = query.anchorDate ? new Date(query.anchorDate) : new Date();
    const start = new Date(Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth(), anchor.getUTCDate()));
    const days = view === 'DAY' ? 1 : view === 'WEEK' ? 7 : 30;
    const end = new Date(start.getTime() + days * 24 * 3600 * 1000);

    const slots = await this.calculateSlotsForTutor(tutor.id, {
      fromDate: start.toISOString().slice(0, 10),
      toDate: end.toISOString().slice(0, 10),
      viewerTimezone: query.viewerTimezone,
    });
    const [exceptions, leaves] = await Promise.all([
      this.availRepo.listExceptions(tutor.id),
      this.availRepo.listLeaveRequests({ tutorId: tutor.id }),
    ]);

    return {
      view,
      availableSlots: slots,
      blockedPeriods: exceptions.filter((e) => e.exceptionType !== 'EXTRA_AVAILABILITY'),
      approvedLeave: leaves.filter((l) => l.leaveStatus === 'APPROVED'),
      pendingLeave: leaves.filter((l) => l.leaveStatus === 'PENDING'),
    };
  }

  async getCalculatedSlots(userId: string, query: AvailabilitySlotsQueryDto) {
    const tutor = await this.requireTutorProfile(userId);
    const slots = await this.calculateSlotsForTutor(tutor.id, query);
    return { slots };
  }

  async calculateSlotsForTutor(
    tutorId: string,
    query: AvailabilitySlotsQueryDto,
  ): Promise<CalculatedSlot[]> {
    const tutor = await this.tutorsRepo.findProfileById(tutorId);
    if (!tutor || tutor.verificationStatus !== 'APPROVED') {
      return [];
    }

    const viewerTz = query.viewerTimezone ?? 'UTC';
    this.assertValidTimezone(viewerTz);

    const [rules, exceptions, leaves] = await Promise.all([
      this.availRepo.listRules(tutorId),
      this.availRepo.listExceptions(tutorId),
      this.availRepo.listLeaveRequests({ tutorId, status: 'APPROVED' }),
    ]);

    const activeRules = rules.filter((r) => r.ruleStatus === 'ACTIVE');
    const blockedRanges = [
      ...exceptions
        .filter((e) => e.exceptionType !== 'EXTRA_AVAILABILITY')
        .map((e) => ({ startMs: e.startAt.getTime(), endMs: e.endAt.getTime() })),
      ...leaves.map((l) => ({
        startMs: new Date(l.startDate.toISOString().slice(0, 10) + 'T00:00:00Z').getTime(),
        endMs: new Date(l.endDate.toISOString().slice(0, 10) + 'T23:59:59Z').getTime(),
      })),
    ];

    const candidates: Array<{
      startMs: number;
      endMs: number;
      tutorTimezone: string;
      source: 'RECURRING_RULE' | 'EXTRA_AVAILABILITY';
      subjectId: string | null;
      courseId: string | null;
    }> = [];

    // 1. Recurring rule windows evaluated in tutor's local calendar (DST-safe)
    const fromDay = new Date(query.fromDate.slice(0, 10) + 'T00:00:00Z');
    const toDay = new Date(query.toDate.slice(0, 10) + 'T00:00:00Z');
    for (let d = new Date(fromDay); d <= toDay; d = new Date(d.getTime() + 86400000)) {
      const dateStr = d.toISOString().slice(0, 10);
      const weekday = d.getUTCDay();
      for (const rule of activeRules) {
        const effFrom = rule.effectiveFrom.toISOString().slice(0, 10);
        const effUntil = rule.effectiveUntil?.toISOString().slice(0, 10) ?? null;
        if (dateStr < effFrom || (effUntil && dateStr > effUntil)) continue;

        for (const win of rule.windows) {
          if (win.weekday !== weekday) continue;
          if (query.subjectId && win.subjectId && win.subjectId !== query.subjectId) continue;
          if (query.courseId && win.courseId && win.courseId !== query.courseId) continue;

          const startUtc = this.localDateTimeToUtc(dateStr, win.startTime, rule.timezone);
          const endUtc = this.localDateTimeToUtc(dateStr, win.endTime, rule.timezone);
          candidates.push({
            startMs: startUtc.getTime(),
            endMs: endUtc.getTime(),
            tutorTimezone: rule.timezone,
            source: 'RECURRING_RULE',
            subjectId: win.subjectId,
            courseId: win.courseId,
          });
        }
      }
    }

    // 2. Extra availability exceptions
    const rangeStartMs = fromDay.getTime();
    const rangeEndMs = toDay.getTime() + 86400000 - 1;
    for (const ex of exceptions.filter((e) => e.exceptionType === 'EXTRA_AVAILABILITY')) {
      if (ex.endAt.getTime() >= rangeStartMs && ex.startAt.getTime() <= rangeEndMs) {
        candidates.push({
          startMs: ex.startAt.getTime(),
          endMs: ex.endAt.getTime(),
          tutorTimezone: ex.timezone,
          source: 'EXTRA_AVAILABILITY',
          subjectId: null,
          courseId: null,
        });
      }
    }

    // 3. Exclude blocked periods & approved leave (strict precedence)
    const valid = candidates.filter(
      (c) => !blockedRanges.some((b) => c.startMs < b.endMs && c.endMs > b.startMs),
    );

    return valid
      .sort((a, b) => a.startMs - b.startMs)
      .map((c) => {
        const startDate = new Date(c.startMs);
        const endDate = new Date(c.endMs);
        return {
          startAtUtc: startDate.toISOString(),
          endAtUtc: endDate.toISOString(),
          tutorTimezone: c.tutorTimezone,
          viewerTimezone: viewerTz,
          startAtViewer: this.formatInTimezone(startDate, viewerTz),
          endAtViewer: this.formatInTimezone(endDate, viewerTz),
          source: c.source,
          subjectId: c.subjectId,
          courseId: c.courseId,
        };
      });
  }

  // --- Leave Requests ---

  async listMyLeaveRequests(userId: string) {
    const tutor = await this.requireTutorProfile(userId);
    return { leaveRequests: await this.availRepo.listLeaveRequests({ tutorId: tutor.id }) };
  }

  async submitLeaveRequest(userId: string, dto: CreateLeaveRequestDto) {
    const tutor = await this.requireTutorProfile(userId);
    const startDate = new Date(dto.startDate);
    const endDate = new Date(dto.endDate);
    if (endDate.getTime() < startDate.getTime()) {
      throw new BadRequestException('endDate must be on or after startDate');
    }
    return this.availRepo.createLeaveRequest({
      tutorId: tutor.id,
      startDate,
      endDate,
      leaveReason: dto.leaveReason.trim(),
      leaveStatus: 'PENDING',
    });
  }

  async getLeaveRequest(userId: string, leaveId: string) {
    const tutor = await this.requireTutorProfile(userId);
    const req = await this.availRepo.findLeaveRequestById(leaveId);
    if (!req) throw new NotFoundException('Leave request not found');
    if (req.tutorId !== tutor.id) {
      throw new ForbiddenException('Cannot view another tutor’s leave request');
    }
    return req;
  }

  async cancelLeaveRequest(userId: string, leaveId: string) {
    const req = await this.getLeaveRequest(userId, leaveId);
    if (req.leaveStatus !== 'PENDING') {
      throw new BadRequestException('Only pending leave requests can be cancelled');
    }
    return this.availRepo.updateLeaveRequest(leaveId, { leaveStatus: 'CANCELLED' });
  }

  // --- Scheduling Preferences ---

  async getSchedulingPreferences(userId: string) {
    const tutor = await this.requireTutorProfile(userId);
    const [preferences, durations] = await Promise.all([
      this.availRepo.getSchedulingPreferences(tutor.id),
      this.availRepo.listDurationPreferences(tutor.id),
    ]);
    return { preferences, sessionDurations: durations };
  }

  async updateSchedulingPreferences(userId: string, dto: UpdateSchedulingPreferencesDto) {
    const tutor = await this.requireTutorProfile(userId);
    if (dto.timezone) this.assertValidTimezone(dto.timezone);

    const preferences = await this.availRepo.upsertSchedulingPreferences(tutor.id, {
      ...(dto.minimumNoticeMinutes !== undefined
        ? { minimumNoticeMinutes: dto.minimumNoticeMinutes }
        : {}),
      ...(dto.maximumBookingDays !== undefined
        ? { maximumBookingDays: dto.maximumBookingDays }
        : {}),
      ...(dto.bufferMinutes !== undefined ? { bufferMinutes: dto.bufferMinutes } : {}),
      ...(dto.maximumSessionsPerDay !== undefined
        ? { maximumSessionsPerDay: dto.maximumSessionsPerDay }
        : {}),
      ...(dto.maximumDailyTeachingMinutes !== undefined
        ? { maximumDailyTeachingMinutes: dto.maximumDailyTeachingMinutes }
        : {}),
      ...(dto.maximumConsecutiveSessions !== undefined
        ? { maximumConsecutiveSessions: dto.maximumConsecutiveSessions }
        : {}),
      ...(dto.timezone !== undefined ? { timezone: dto.timezone } : {}),
    });

    const sessionDurations = dto.sessionDurations
      ? await this.availRepo.replaceDurationPreferences(tutor.id, dto.sessionDurations)
      : await this.availRepo.listDurationPreferences(tutor.id);

    return { preferences, sessionDurations };
  }

  // --- Admin Leave & Availability Review ---

  async listAdminLeaveRequests(query: AdminLeaveQueryDto) {
    return {
      leaveRequests: await this.availRepo.listLeaveRequests({ status: query.status }),
    };
  }

  async approveLeave(reviewerUserId: string, leaveId: string, dto: AdminLeaveDecisionDto) {
    const req = await this.availRepo.findLeaveRequestById(leaveId);
    if (!req) throw new NotFoundException('Leave request not found');
    const tutor = await this.tutorsRepo.findProfileById(req.tutorId);
    if (tutor && tutor.userId === reviewerUserId) {
      throw new ForbiddenException('Tutors cannot approve their own leave request');
    }
    return this.availRepo.updateLeaveRequest(leaveId, {
      leaveStatus: 'APPROVED',
      reviewedBy: reviewerUserId,
      reviewNotes: dto.reviewNotes ?? null,
      reviewedAt: new Date(),
    });
  }

  async rejectLeave(reviewerUserId: string, leaveId: string, dto: AdminLeaveDecisionDto) {
    const req = await this.availRepo.findLeaveRequestById(leaveId);
    if (!req) throw new NotFoundException('Leave request not found');
    const tutor = await this.tutorsRepo.findProfileById(req.tutorId);
    if (tutor && tutor.userId === reviewerUserId) {
      throw new ForbiddenException('Tutors cannot reject their own leave request');
    }
    return this.availRepo.updateLeaveRequest(leaveId, {
      leaveStatus: 'REJECTED',
      reviewedBy: reviewerUserId,
      reviewNotes: dto.reviewNotes ?? null,
      reviewedAt: new Date(),
    });
  }

  async getAdminTutorAvailability(tutorId: string) {
    const tutor = await this.tutorsRepo.findProfileById(tutorId);
    if (!tutor) throw new NotFoundException('Tutor not found');
    const [rules, exceptions, leaveRequests] = await Promise.all([
      this.availRepo.listRules(tutor.id),
      this.availRepo.listExceptions(tutor.id),
      this.availRepo.listLeaveRequests({ tutorId: tutor.id }),
    ]);
    // Protect private leave reasons in admin summary unless explicitly needed
    return {
      tutorId: tutor.id,
      verificationStatus: tutor.verificationStatus,
      rules,
      exceptions: exceptions.map((e) => ({ ...e, reason: undefined })),
      leaveRequests: leaveRequests.map((l) => ({ ...l, leaveReason: undefined })),
    };
  }

  private async validateWindows(tutorId: string, windows: AvailabilityWindowInputDto[]) {
    const prefs = await this.availRepo.getSchedulingPreferences(tutorId);
    const maxDailyMinutes = prefs?.maximumDailyTeachingMinutes ?? 480;
    const expertise = await this.tutorsRepo.listExpertise(tutorId);

    const byDay = new Map<number, Array<{ startMin: number; endMin: number; subjectId: string | null }>>();
    for (const w of windows) {
      const startMin = this.toMinutes(w.startTime);
      const endMin = this.toMinutes(w.endTime);
      if (endMin <= startMin) {
        throw new BadRequestException('Window endTime must be after startTime');
      }
      if (w.subjectId && !expertise.some((e) => e.subjectId === w.subjectId)) {
        throw new BadRequestException('Subject-specific window must reference approved tutor expertise');
      }
      const list = byDay.get(w.weekday) ?? [];
      for (const prev of list) {
        if (startMin < prev.endMin && endMin > prev.startMin) {
          throw new BadRequestException('Overlapping availability windows on the same weekday');
        }
      }
      list.push({ startMin, endMin, subjectId: w.subjectId ?? null });
      byDay.set(w.weekday, list);
    }

    for (const [, list] of byDay) {
      const totalMinutes = list.reduce((sum, item) => sum + (item.endMin - item.startMin), 0);
      if (totalMinutes > maxDailyMinutes) {
        throw new BadRequestException(
          `Daily availability (${totalMinutes}m) exceeds maximumDailyTeachingMinutes (${maxDailyMinutes}m)`,
        );
      }
    }
  }

  private async requireTutorProfile(userId: string): Promise<TutorProfileRecord> {
    const tutor = await this.tutorsRepo.findProfileByUserId(userId);
    if (!tutor) throw new NotFoundException('Tutor profile not found');
    return tutor;
  }

  private async requireApprovedTutor(userId: string): Promise<TutorProfileRecord> {
    const tutor = await this.requireTutorProfile(userId);
    if (tutor.verificationStatus !== 'APPROVED') {
      throw new ForbiddenException('Only approved tutors can configure availability schedules');
    }
    return tutor;
  }

  private assertValidTimezone(tz: string) {
    try {
      Intl.DateTimeFormat('en-US', { timeZone: tz });
    } catch {
      throw new BadRequestException(`Invalid or unsupported IANA timezone: ${tz}`);
    }
  }

  private toMinutes(hhmm: string): number {
    const [h, m] = hhmm.split(':').map(Number);
    return h * 60 + m;
  }

  /**
   * Converts a local calendar date (YYYY-MM-DD) + wall-clock time (HH:mm) in an IANA timezone
   * into the exact UTC Date instant, preserving local wall-clock time across DST transitions.
   */
  private localDateTimeToUtc(dateStr: string, timeStr: string, timeZone: string): Date {
    const [year, month, day] = dateStr.split('-').map(Number);
    const [hour, minute] = timeStr.split(':').map(Number);
    const naiveUtc = new Date(Date.UTC(year, month - 1, day, hour, minute, 0));

    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).formatToParts(naiveUtc);

    const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
    const tzHour = get('hour') === 24 ? 0 : get('hour');
    const asUtcMs = Date.UTC(get('year'), get('month') - 1, get('day'), tzHour, get('minute'), get('second'));
    const offsetMs = asUtcMs - naiveUtc.getTime();
    return new Date(naiveUtc.getTime() - offsetMs);
  }

  private formatInTimezone(date: Date, timeZone: string): string {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    })
      .format(date)
      .replace(', ', 'T');
  }
}
