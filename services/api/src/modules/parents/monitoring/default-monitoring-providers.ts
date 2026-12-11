import { Inject, Injectable } from '@nestjs/common';
import { CALENDAR_REPOSITORY, ICalendarRepository } from '../../academic/calendar/calendar.interfaces';
import {
  AcademicCalendarProvider,
  AcademicCalendarResponse,
  AssessmentSummaryProvider,
  AssessmentSummaryResponse,
  AssignmentSummaryProvider,
  AssignmentSummaryResponse,
  AttendanceSummaryProvider,
  AttendanceSummaryResponse,
  ClassScheduleProvider,
  ClassScheduleResponse,
  LearningProgressProvider,
  LearningProgressResponse,
  MonitoringQueryFilter,
} from './monitoring-providers.interfaces';

@Injectable()
export class DefaultAttendanceSummaryProvider implements AttendanceSummaryProvider {
  async getAttendanceSummary(
    _studentId: string,
    filter: MonitoringQueryFilter,
  ): Promise<AttendanceSummaryResponse> {
    return {
      integrationStatus: 'NOT_INTEGRATED',
      reportingPeriod: {
        fromDate: filter.fromDate ?? null,
        toDate: filter.toDate ?? null,
      },
      totalScheduledSessions: null,
      attendedSessions: null,
      absentSessions: null,
      cancelledSessionsExcluded: null,
      unrecordedSessions: null,
      attendancePercentage: null,
      subjectWise: [],
      recentHistory: [],
      total: 0,
      page: filter.page ?? 1,
      limit: filter.limit ?? 20,
      lastUpdatedAt: null,
    };
  }
}

@Injectable()
export class DefaultAssignmentSummaryProvider implements AssignmentSummaryProvider {
  async getAssignmentSummary(
    _studentId: string,
    filter: MonitoringQueryFilter,
  ): Promise<AssignmentSummaryResponse> {
    return {
      integrationStatus: 'NOT_INTEGRATED',
      totalAssigned: null,
      pendingCount: null,
      submittedCount: null,
      evaluatedCount: null,
      overdueCount: null,
      items: [],
      total: 0,
      page: filter.page ?? 1,
      limit: filter.limit ?? 20,
      lastUpdatedAt: null,
    };
  }
}

@Injectable()
export class DefaultAssessmentSummaryProvider implements AssessmentSummaryProvider {
  async getPublishedResults(
    _studentId: string,
    filter: MonitoringQueryFilter,
  ): Promise<AssessmentSummaryResponse> {
    return {
      integrationStatus: 'NOT_INTEGRATED',
      items: [],
      total: 0,
      page: filter.page ?? 1,
      limit: filter.limit ?? 20,
      lastUpdatedAt: null,
    };
  }
}

@Injectable()
export class DefaultLearningProgressProvider implements LearningProgressProvider {
  async getLearningProgress(
    _studentId: string,
    filter: MonitoringQueryFilter,
  ): Promise<LearningProgressResponse> {
    return {
      integrationStatus: 'NOT_INTEGRATED',
      courses: [],
      total: 0,
      page: filter.page ?? 1,
      limit: filter.limit ?? 20,
      lastUpdatedAt: null,
    };
  }
}

@Injectable()
export class DefaultAcademicCalendarProvider implements AcademicCalendarProvider {
  constructor(@Inject(CALENDAR_REPOSITORY) private readonly calendarRepo: ICalendarRepository) {}

  async getUpcomingActivities(
    _studentId: string,
    timezone: string,
    filter: MonitoringQueryFilter,
  ): Promise<AcademicCalendarResponse> {
    const page = filter.page ?? 1;
    const limit = filter.limit ?? 20;
    const result = await this.calendarRepo.listEvents({ page, limit });
    const fromMs = filter.fromDate ? new Date(filter.fromDate).getTime() : null;
    const toMs = filter.toDate ? new Date(filter.toDate).getTime() : null;
    const published = result.items.filter((e) => {
      if (e.status !== 'PUBLISHED') return false;
      if (fromMs !== null && e.endDatetime.getTime() < fromMs) return false;
      if (toMs !== null && e.startDatetime.getTime() > toMs) return false;
      return true;
    });
    return {
      integrationStatus: 'AVAILABLE',
      events: published.map((e) => ({
        id: e.id,
        title: e.eventName,
        eventType: e.eventType,
        startDatetime: e.startDatetime.toISOString(),
        endDatetime: e.endDatetime.toISOString(),
        timezone,
        academicContextId: filter.enrolmentId ?? null,
      })),
      total: published.length,
      page,
      limit,
      lastUpdatedAt: new Date().toISOString(),
    };
  }
}

@Injectable()
export class DefaultClassScheduleProvider implements ClassScheduleProvider {
  async getUpcomingClasses(
    _studentId: string,
    _timezone: string,
    _filter: MonitoringQueryFilter,
  ): Promise<ClassScheduleResponse> {
    return {
      integrationStatus: 'NOT_INTEGRATED',
      classes: [],
      lastUpdatedAt: null,
    };
  }
}
