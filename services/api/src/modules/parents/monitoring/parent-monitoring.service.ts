import { ForbiddenException, Inject, Injectable } from '@nestjs/common';
import { ACADEMIC_REPOSITORY, IAcademicRepository } from '../../academic/interfaces/academic.interfaces';
import { GROUPS_REPOSITORY, IGroupsRepository } from '../../academic/groups/groups.interfaces';
import { ENROLMENT_REPOSITORY, IEnrolmentRepository } from '../../enrolments/interfaces/enrolment.interfaces';
import { IUsersRepository, USERS_REPOSITORY } from '../../users/interfaces/users.interfaces';
import {
  MonitoringQueryDto,
  UpdateParentDashboardPreferencesDto,
} from '../dto/parents.dto';
import {
  GuardianPermissionCode,
  IParentsRepository,
  PARENTS_REPOSITORY,
  StudentGuardianRelationshipRecord,
} from '../interfaces/parents.interfaces';
import { ParentsService } from '../parents.service';
import {
  ACADEMIC_CALENDAR_PROVIDER,
  ASSESSMENT_SUMMARY_PROVIDER,
  ASSIGNMENT_SUMMARY_PROVIDER,
  ATTENDANCE_SUMMARY_PROVIDER,
  AcademicCalendarProvider,
  AssessmentSummaryProvider,
  AssignmentSummaryProvider,
  AttendanceSummaryProvider,
  CLASS_SCHEDULE_PROVIDER,
  ClassScheduleProvider,
  LEARNING_PROGRESS_PROVIDER,
  LearningProgressProvider,
} from './monitoring-providers.interfaces';

/** The sections /parents/me/dashboard can build; all of them when the caller does not choose (`sections`). */
export const DASHBOARD_SECTIONS = ['overview', 'attendance', 'assignments', 'results', 'progress', 'upcoming'] as const;

@Injectable()
export class ParentMonitoringService {
  constructor(
    @Inject(PARENTS_REPOSITORY) private readonly parentsRepo: IParentsRepository,
    @Inject(USERS_REPOSITORY) private readonly usersRepo: IUsersRepository,
    @Inject(ENROLMENT_REPOSITORY) private readonly enrolmentRepo: IEnrolmentRepository,
    @Inject(ACADEMIC_REPOSITORY) private readonly academicRepo: IAcademicRepository,
    @Inject(GROUPS_REPOSITORY) private readonly groupsRepo: IGroupsRepository,
    private readonly parentsService: ParentsService,
    @Inject(ATTENDANCE_SUMMARY_PROVIDER)
    private readonly attendanceProvider: AttendanceSummaryProvider,
    @Inject(ASSIGNMENT_SUMMARY_PROVIDER)
    private readonly assignmentProvider: AssignmentSummaryProvider,
    @Inject(ASSESSMENT_SUMMARY_PROVIDER)
    private readonly assessmentProvider: AssessmentSummaryProvider,
    @Inject(LEARNING_PROGRESS_PROVIDER)
    private readonly progressProvider: LearningProgressProvider,
    @Inject(ACADEMIC_CALENDAR_PROVIDER)
    private readonly calendarProvider: AcademicCalendarProvider,
    @Inject(CLASS_SCHEDULE_PROVIDER)
    private readonly classScheduleProvider: ClassScheduleProvider,
  ) {}

  async getParentDashboardHome(
    parentUserId: string,
    query: MonitoringQueryDto,
    requestId?: string,
  ) {
    const parentProfile = await this.parentsService.getParentProfile(parentUserId);
    const { children } = await this.parentsService.listLinkedChildren(parentUserId);
    const activeChildren = children.filter((c) => c.accessStatus === 'ACTIVE');
    const prefs = await this.parentsRepo.getDashboardPreferences(parentUserId);

    const requestedStudentId =
      query.studentId ?? prefs?.defaultStudentId ?? activeChildren[0]?.studentId ?? null;

    if (query.studentId && !activeChildren.some((c) => c.studentId === query.studentId)) {
      throw new ForbiddenException('Active verified guardian relationship required');
    }

    if (!requestedStudentId || !activeChildren.some((c) => c.studentId === requestedStudentId)) {
      return {
        parentProfile,
        preferences: prefs,
        children,
        selectedChild: null,
        summary: null,
      };
    }

    const enrolmentId = query.enrolmentId ?? prefs?.defaultAcademicContextId ?? undefined;
    const { granted } = await this.requireActiveGuardian(requestedStudentId, parentUserId);
    await this.validateAcademicContext(requestedStudentId, enrolmentId);

    const { sections, ...rest } = query;
    const filter = { ...rest, enrolmentId };
    // EDU-PAR-PERF-001: build only the sections the caller asked for. Each one costs many database round trips, and
    // the web dashboard reads only the overview and the upcoming activities (it has its own endpoints for the rest).
    // Permission checks are unchanged: a requested section the link does not share is still RESTRICTED.
    const wanted = new Set<string>(sections ? sections.split(',') : DASHBOARD_SECTIONS);
    const skip = Promise.resolve(null);
    const studentTimezone = wanted.has('upcoming') ? await this.getStudentTimezone(requestedStudentId) : null;

    const [overview, attendance, assignments, results, progress, calendar] = await Promise.all([
      !wanted.has('overview')
        ? skip
        : granted.has('VIEW_PROFILE') || granted.has('VIEW_ENROLMENT')
          ? this.buildOverviewPayload(requestedStudentId, enrolmentId, granted)
          : Promise.resolve({ status: 'RESTRICTED', requiredPermission: 'VIEW_PROFILE' }),
      !wanted.has('attendance')
        ? skip
        : granted.has('VIEW_ATTENDANCE')
          ? this.attendanceProvider.getAttendanceSummary(requestedStudentId, filter)
          : Promise.resolve({ status: 'RESTRICTED', requiredPermission: 'VIEW_ATTENDANCE' }),
      !wanted.has('assignments')
        ? skip
        : granted.has('VIEW_ASSIGNMENTS')
          ? this.assignmentProvider.getAssignmentSummary(requestedStudentId, filter)
          : Promise.resolve({ status: 'RESTRICTED', requiredPermission: 'VIEW_ASSIGNMENTS' }),
      !wanted.has('results')
        ? skip
        : granted.has('VIEW_RESULTS')
          ? this.getPublishedResultsFiltered(requestedStudentId, filter)
          : Promise.resolve({ status: 'RESTRICTED', requiredPermission: 'VIEW_RESULTS' }),
      !wanted.has('progress')
        ? skip
        : granted.has('VIEW_PROGRESS')
          ? this.progressProvider.getLearningProgress(requestedStudentId, filter)
          : Promise.resolve({ status: 'RESTRICTED', requiredPermission: 'VIEW_PROGRESS' }),
      !wanted.has('upcoming')
        ? skip
        : granted.has('VIEW_ENROLMENT')
          ? this.calendarProvider.getUpcomingActivities(requestedStudentId, studentTimezone!, filter)
          : Promise.resolve({ status: 'RESTRICTED', requiredPermission: 'VIEW_ENROLMENT' }),
    ]);

    await this.parentsRepo.recordDashboardAccessLog({
      parentUserId,
      studentId: requestedStudentId,
      resourceType: 'DASHBOARD_HOME',
      accessAction: 'VIEW',
      requestId,
    });

    return {
      parentProfile,
      preferences: prefs,
      children,
      selectedChildId: requestedStudentId,
      selectedAcademicContextId: enrolmentId ?? null,
      summary: {
        overview,
        attendance,
        assignments,
        results,
        learningProgress: progress,
        upcomingActivities: calendar,
        notifications: granted.has('RECEIVE_NOTIFICATIONS')
          ? { integrationStatus: 'NOT_INTEGRATED', items: [] }
          : { status: 'RESTRICTED', requiredPermission: 'RECEIVE_NOTIFICATIONS' },
      },
    };
  }

  async getChildOverview(
    parentUserId: string,
    studentId: string,
    query: MonitoringQueryDto,
    requestId?: string,
  ) {
    const { granted } = await this.requireActiveGuardian(studentId, parentUserId);
    if (!granted.has('VIEW_PROFILE') && !granted.has('VIEW_ENROLMENT')) {
      throw new ForbiddenException('Missing VIEW_PROFILE or VIEW_ENROLMENT permission');
    }
    await this.validateAcademicContext(studentId, query.enrolmentId);
    await this.parentsRepo.recordDashboardAccessLog({
      parentUserId,
      studentId,
      resourceType: 'CHILD_OVERVIEW',
      requestId,
    });
    return this.buildOverviewPayload(studentId, query.enrolmentId, granted);
  }

  async getChildAttendance(
    parentUserId: string,
    studentId: string,
    query: MonitoringQueryDto,
    requestId?: string,
  ) {
    await this.requirePermission(studentId, parentUserId, 'VIEW_ATTENDANCE');
    await this.validateAcademicContext(studentId, query.enrolmentId);
    await this.parentsRepo.recordDashboardAccessLog({
      parentUserId,
      studentId,
      resourceType: 'ATTENDANCE',
      requestId,
    });
    return this.attendanceProvider.getAttendanceSummary(studentId, query);
  }

  async getChildAssignments(
    parentUserId: string,
    studentId: string,
    query: MonitoringQueryDto,
    requestId?: string,
  ) {
    await this.requirePermission(studentId, parentUserId, 'VIEW_ASSIGNMENTS');
    await this.validateAcademicContext(studentId, query.enrolmentId);
    await this.parentsRepo.recordDashboardAccessLog({
      parentUserId,
      studentId,
      resourceType: 'ASSIGNMENTS',
      requestId,
    });
    return this.assignmentProvider.getAssignmentSummary(studentId, query);
  }

  async getChildResults(
    parentUserId: string,
    studentId: string,
    query: MonitoringQueryDto,
    requestId?: string,
  ) {
    await this.requirePermission(studentId, parentUserId, 'VIEW_RESULTS');
    await this.validateAcademicContext(studentId, query.enrolmentId);
    await this.parentsRepo.recordDashboardAccessLog({
      parentUserId,
      studentId,
      resourceType: 'RESULTS',
      requestId,
    });
    return this.getPublishedResultsFiltered(studentId, query);
  }

  async getChildProgress(
    parentUserId: string,
    studentId: string,
    query: MonitoringQueryDto,
    requestId?: string,
  ) {
    await this.requirePermission(studentId, parentUserId, 'VIEW_PROGRESS');
    await this.validateAcademicContext(studentId, query.enrolmentId);
    await this.parentsRepo.recordDashboardAccessLog({
      parentUserId,
      studentId,
      resourceType: 'LEARNING_PROGRESS',
      requestId,
    });
    return this.progressProvider.getLearningProgress(studentId, query);
  }

  async getChildCalendar(
    parentUserId: string,
    studentId: string,
    query: MonitoringQueryDto,
    requestId?: string,
  ) {
    await this.requirePermission(studentId, parentUserId, 'VIEW_ENROLMENT');
    await this.validateAcademicContext(studentId, query.enrolmentId);
    const timezone = await this.getStudentTimezone(studentId);
    await this.parentsRepo.recordDashboardAccessLog({
      parentUserId,
      studentId,
      resourceType: 'CALENDAR',
      requestId,
    });
    const [calendar, scheduledClasses] = await Promise.all([
      this.calendarProvider.getUpcomingActivities(studentId, timezone, query),
      this.classScheduleProvider.getUpcomingClasses(studentId, timezone, query),
    ]);
    return {
      timezone,
      calendar,
      scheduledClasses,
    };
  }

  async getChildNotifications(
    parentUserId: string,
    studentId: string,
    query: MonitoringQueryDto,
    requestId?: string,
  ) {
    await this.requirePermission(studentId, parentUserId, 'RECEIVE_NOTIFICATIONS');
    await this.validateAcademicContext(studentId, query.enrolmentId);
    await this.parentsRepo.recordDashboardAccessLog({
      parentUserId,
      studentId,
      resourceType: 'NOTIFICATIONS',
      requestId,
    });
    return {
      integrationStatus: 'NOT_INTEGRATED',
      studentId,
      page: query.page ?? 1,
      limit: query.limit ?? 20,
      items: [],
      total: 0,
    };
  }

  async saveDashboardPreferences(
    parentUserId: string,
    dto: UpdateParentDashboardPreferencesDto,
  ) {
    if (dto.defaultStudentId) {
      await this.requireActiveGuardian(dto.defaultStudentId, parentUserId);
      if (dto.defaultAcademicContextId) {
        await this.validateAcademicContext(dto.defaultStudentId, dto.defaultAcademicContextId);
      }
    }
    return this.parentsRepo.upsertDashboardPreferences(parentUserId, {
      ...(dto.defaultStudentId !== undefined ? { defaultStudentId: dto.defaultStudentId } : {}),
      ...(dto.defaultAcademicContextId !== undefined
        ? { defaultAcademicContextId: dto.defaultAcademicContextId }
        : {}),
      ...(dto.preferredDashboardLayout !== undefined
        ? { preferredDashboardLayout: dto.preferredDashboardLayout }
        : {}),
    });
  }

  private async getPublishedResultsFiltered(studentId: string, query: MonitoringQueryDto) {
    const res = await this.assessmentProvider.getPublishedResults(studentId, query);
    // Defensive filter: unpublished marks must never be exposed to parents
    const publishedItems = res.items.filter((item) => item.isPublished === true);
    return {
      ...res,
      items: publishedItems,
      total: publishedItems.length,
    };
  }

  private async buildOverviewPayload(
    studentId: string,
    enrolmentId: string | undefined,
    granted: Set<string>,
  ) {
    const profile = granted.has('VIEW_PROFILE')
      ? await this.usersRepo.getProfileByUserId(studentId)
      : null;
    const roleProfiles = granted.has('VIEW_PROFILE')
      ? await this.usersRepo.getRoleProfiles(studentId)
      : null;

    const allEnrolments = granted.has('VIEW_ENROLMENT')
      ? await this.enrolmentRepo.listEnrolmentsByStudent(studentId)
      : [];
    const activeEnrolments = allEnrolments.filter((e) => e.status === 'ACTIVE');
    const selectedEnrolment = enrolmentId
      ? activeEnrolments.find((e) => e.id === enrolmentId) ?? null
      : activeEnrolments[0] ?? null;

    const pathways = granted.has('VIEW_ENROLMENT')
      ? await this.academicRepo.listPathways({ page: 1, limit: 100 })
      : { items: [], total: 0 };
    const pathwayMap = new Map(pathways.items.map((p) => [p.id, p]));

    const courseEnrolments = granted.has('VIEW_ENROLMENT')
      ? await this.enrolmentRepo.listCourseEnrolmentsByStudent(studentId)
      : [];
    const groups = granted.has('VIEW_ENROLMENT')
      ? await this.groupsRepo.listGroupsForStudent(studentId)
      : [];

    return {
      studentProfile: granted.has('VIEW_PROFILE')
        ? {
            studentId,
            displayName:
              profile?.displayName ??
              ([profile?.firstName, profile?.lastName].filter(Boolean).join(' ') || 'Student'),
            profilePhotoId: profile?.profilePhotoId ?? null,
            timezone: profile?.timezone ?? 'UTC',
            academicStatus: roleProfiles?.studentProfile?.academicStatus ?? 'ACTIVE',
          }
        : { status: 'RESTRICTED', requiredPermission: 'VIEW_PROFILE' },
      academicContexts: activeEnrolments.map((e) => ({
        enrolmentId: e.id,
        pathwayId: e.pathwayId,
        pathwayName: pathwayMap.get(e.pathwayId)?.pathwayName ?? 'Academic Pathway',
        pathwayType: pathwayMap.get(e.pathwayId)?.pathwayType ?? 'SCHOOL',
        curriculumId: e.curriculumId,
        educationLevelId: e.educationLevelId,
        academicYearId: e.academicYearId,
        institutionId: e.institutionId,
        status: e.status,
      })),
      selectedContext: selectedEnrolment
        ? {
            enrolmentId: selectedEnrolment.id,
            pathwayName:
              pathwayMap.get(selectedEnrolment.pathwayId)?.pathwayName ?? 'Academic Pathway',
            status: selectedEnrolment.status,
          }
        : null,
      activeCourses: courseEnrolments
        .filter(
          (c) =>
            c.status === 'ACTIVE' &&
            (!selectedEnrolment || !c.studentEnrolmentId || c.studentEnrolmentId === selectedEnrolment.id),
        )
        .map((c) => ({ id: c.id, courseId: c.courseId, status: c.status })),
      groups: groups.map((g) => ({
        groupId: g.id,
        groupName: g.groupName,
        groupType: g.groupType,
      })),
    };
  }

  private async getStudentTimezone(studentId: string): Promise<string> {
    const profile = await this.usersRepo.getProfileByUserId(studentId);
    return profile?.timezone ?? 'UTC';
  }

  private async validateAcademicContext(studentId: string, enrolmentId?: string): Promise<void> {
    if (!enrolmentId) return;
    const enrolments = await this.enrolmentRepo.listEnrolmentsByStudent(studentId);
    const match = enrolments.find((e) => e.id === enrolmentId && e.status === 'ACTIVE');
    if (!match) {
      throw new ForbiddenException('Selected academic context is not active for this student');
    }
  }

  private async requireActiveGuardian(
    studentId: string,
    guardianUserId: string,
  ): Promise<{ relationship: StudentGuardianRelationshipRecord; granted: Set<string> }> {
    const rel = await this.parentsRepo.findActiveOrPendingRelationship(studentId, guardianUserId);
    if (!rel || rel.accessStatus !== 'ACTIVE') {
      throw new ForbiddenException('Active verified guardian relationship required');
    }
    const perms = await this.parentsRepo.getPermissionsForRelationship(rel.id);
    const granted = new Set(
      perms.filter((p) => p.permissionStatus === 'GRANTED').map((p) => p.permissionCode),
    );
    return { relationship: rel, granted };
  }

  private async requirePermission(
    studentId: string,
    guardianUserId: string,
    permission: GuardianPermissionCode,
  ): Promise<void> {
    const { granted } = await this.requireActiveGuardian(studentId, guardianUserId);
    if (!granted.has(permission)) {
      throw new ForbiddenException(`Missing required guardian permission: ${permission}`);
    }
  }
}
