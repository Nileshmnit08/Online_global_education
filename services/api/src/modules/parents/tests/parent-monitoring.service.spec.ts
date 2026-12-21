import { ForbiddenException } from '@nestjs/common';
import { InMemoryCalendarRepository } from '../../academic/calendar/tests/in-memory-calendar.repository';
import { InMemoryGroupsRepository } from '../../academic/groups/tests/in-memory-groups.repository';
import { InMemoryAcademicRepository } from '../../academic/tests/in-memory-academic.repository';
import { InMemoryEnrolmentRepository } from '../../enrolments/tests/in-memory-enrolment.repository';
import { InMemoryIdentityRepository } from '../../identity/tests/in-memory-identity.repository';
import { InMemoryUsersRepository } from '../../users/tests/in-memory-users.repository';
import {
  DefaultAcademicCalendarProvider,
  DefaultAssignmentSummaryProvider,
  DefaultAttendanceSummaryProvider,
  DefaultClassScheduleProvider,
  DefaultLearningProgressProvider,
} from '../monitoring/default-monitoring-providers';
import { AssessmentSummaryProvider } from '../monitoring/monitoring-providers.interfaces';
import { ParentMonitoringService } from '../monitoring/parent-monitoring.service';
import { ParentsService } from '../parents.service';
import { InMemoryParentsRepository } from './in-memory-parents.repository';

describe('EDU-021: ParentMonitoringService Unit Tests', () => {
  let parentsService: ParentsService;
  let monitoringService: ParentMonitoringService;
  let parentsRepo: InMemoryParentsRepository;
  let enrolmentRepo: InMemoryEnrolmentRepository;
  let parentId: string;
  let otherParentId: string;
  let studentId: string;
  let enrolmentAId: string;

  beforeEach(async () => {
    const identityRepo = new InMemoryIdentityRepository();
    const usersRepo = new InMemoryUsersRepository(identityRepo);
    parentsRepo = new InMemoryParentsRepository();
    enrolmentRepo = new InMemoryEnrolmentRepository();
    const academicRepo = new InMemoryAcademicRepository();
    const calendarRepo = new InMemoryCalendarRepository();
    const groupsRepo = new InMemoryGroupsRepository();

    parentsService = new ParentsService(
      parentsRepo,
      identityRepo,
      usersRepo,
      enrolmentRepo,
      academicRepo,
      calendarRepo,
      groupsRepo,
    );

    // Mock assessment provider that includes both published and unpublished results
    const assessmentProvider: AssessmentSummaryProvider = {
      async getPublishedResults() {
        return {
          integrationStatus: 'AVAILABLE',
          items: [
            {
              id: 'res-pub',
              examinationName: 'Mid-Term Mathematics',
              subjectOrCourse: 'Mathematics',
              examinationDate: '2026-10-15',
              maxMarks: 100,
              obtainedMarks: 92,
              percentage: 92,
              grade: 'A+',
              tutorFeedback: 'Strong problem solving',
              isPublished: true,
            },
            {
              id: 'res-draft',
              examinationName: 'Draft Physics Quiz',
              subjectOrCourse: 'Physics',
              examinationDate: '2026-11-01',
              maxMarks: 50,
              obtainedMarks: 40,
              percentage: 80,
              grade: 'A',
              tutorFeedback: 'Unpublished internal note',
              isPublished: false,
            },
          ],
          total: 2,
          page: 1,
          limit: 20,
          lastUpdatedAt: new Date().toISOString(),
        };
      },
    };

    monitoringService = new ParentMonitoringService(
      parentsRepo,
      usersRepo,
      enrolmentRepo,
      academicRepo,
      groupsRepo,
      parentsService,
      new DefaultAttendanceSummaryProvider(),
      new DefaultAssignmentSummaryProvider(),
      assessmentProvider,
      new DefaultLearningProgressProvider(),
      new DefaultAcademicCalendarProvider(calendarRepo),
      new DefaultClassScheduleProvider(),
    );

    const p1 = await identityRepo.createUserWithRoles({
      email: 'p1@example.com',
      normalizedEmail: 'p1@example.com',
      mobileNumber: null,
      normalizedMobile: null,
      passwordHash: 'hash',
      roleCodes: ['PARENT'],
    });
    const p2 = await identityRepo.createUserWithRoles({
      email: 'p2@example.com',
      normalizedEmail: 'p2@example.com',
      mobileNumber: null,
      normalizedMobile: null,
      passwordHash: 'hash',
      roleCodes: ['PARENT'],
    });
    const s1 = await identityRepo.createUserWithRoles({
      email: 's1@example.com',
      normalizedEmail: 's1@example.com',
      mobileNumber: null,
      normalizedMobile: null,
      passwordHash: 'hash',
      roleCodes: ['STUDENT'],
    });

    parentId = p1.id;
    otherParentId = p2.id;
    studentId = s1.id;

    // Create active enrolment
    const enr = await enrolmentRepo.createEnrolment({
      studentId,
      institutionId: null,
      academicYearId: '11111111-1111-1111-1111-111111111111',
      curriculumId: '22222222-2222-2222-2222-222222222222',
      pathwayId: '33333333-3333-3333-3333-333333333333',
      educationLevelId: '44444444-4444-4444-4444-444444444444',
      gradeId: null,
      enrolmentNumber: 'ENR-2026-001',
      enrolmentType: 'DIRECT',
      status: 'ACTIVE',
      approvedBy: null,
      approvedAt: null,
    });
    enrolmentAId = enr.id;

    // Link & verify parent -> student
    const inv = await parentsService.createInvitation(parentId, {
      direction: 'PARENT_TO_STUDENT',
      targetEmail: 's1@example.com',
      relationshipType: 'MOTHER',
    });
    const acc = await parentsService.acceptInvitation(studentId, {
      invitationToken: inv.invitationToken!,
    });
    await parentsService.verifyRelationship(studentId, ['STUDENT'], acc.relationshipId, {
      grantConsent: true,
    });
  });

  it('hides unpublished examination results and enforces permission checks & access logging', async () => {
    // By default, VIEW_RESULTS and VIEW_ATTENDANCE are NOT granted
    await expect(monitoringService.getChildAttendance(parentId, studentId, {})).rejects.toThrow(
      ForbiddenException,
    );
    await expect(monitoringService.getChildResults(parentId, studentId, {})).rejects.toThrow(
      ForbiddenException,
    );

    // Student grants VIEW_RESULTS
    await parentsService.updateChildPermissions(studentId, ['STUDENT'], studentId, {
      guardianUserId: parentId,
      permissions: [{ permissionCode: 'VIEW_RESULTS', permissionStatus: 'GRANTED' }],
    });

    const results = await monitoringService.getChildResults(parentId, studentId, {
      enrolmentId: enrolmentAId,
    });
    expect(results.items).toHaveLength(1);
    expect(results.items[0].id).toBe('res-pub');
    expect(results.items[0].isPublished).toBe(true);

    // Unlinked parent gets 403
    await expect(monitoringService.getChildOverview(otherParentId, studentId, {})).rejects.toThrow(
      ForbiddenException,
    );

    // Audit log recorded
    const logs = await parentsRepo.listDashboardAccessLogs(parentId, studentId);
    expect(logs.some((l) => l.resourceType === 'RESULTS')).toBe(true);
  });

  it('persists dashboard preferences and prevents IDOR on foreign student or foreign enrolment', async () => {
    await expect(
      monitoringService.saveDashboardPreferences(otherParentId, {
        defaultStudentId: studentId,
      }),
    ).rejects.toThrow(ForbiddenException);

    const saved = await monitoringService.saveDashboardPreferences(parentId, {
      defaultStudentId: studentId,
      defaultAcademicContextId: enrolmentAId,
      preferredDashboardLayout: { compact: true },
    });
    expect(saved.defaultStudentId).toBe(studentId);
    expect(saved.defaultAcademicContextId).toBe(enrolmentAId);

    const home = await monitoringService.getParentDashboardHome(parentId, {}, 'req-123');
    expect(home.selectedChildId).toBe(studentId);
    expect(home.summary?.attendance).toEqual({
      status: 'RESTRICTED',
      requiredPermission: 'VIEW_ATTENDANCE',
    });
    expect((home.summary?.learningProgress as { integrationStatus?: string }).integrationStatus).toBe(
      'NOT_INTEGRATED',
    );
  });

  it('EDU-PAR-PERF-001: builds only the requested sections and keeps guardian checks', async () => {
    const all = await monitoringService.getParentDashboardHome(parentId, { studentId }, 'req-all');
    const some = await monitoringService.getParentDashboardHome(
      parentId,
      { studentId, sections: 'overview,attendance' },
      'req-some',
    );
    expect(some.selectedChildId).toBe(studentId);
    expect(some.summary?.overview).toEqual(all.summary?.overview);
    // Permission filtering still applies to a requested section.
    expect(some.summary?.attendance).toEqual({ status: 'RESTRICTED', requiredPermission: 'VIEW_ATTENDANCE' });
    expect(some.summary?.assignments).toBeNull();
    expect(some.summary?.results).toBeNull();
    expect(some.summary?.learningProgress).toBeNull();
    expect(some.summary?.upcomingActivities).toBeNull();

    // A foreign parent is still refused whatever sections are asked for.
    await expect(
      monitoringService.getParentDashboardHome(otherParentId, { studentId, sections: 'overview' }, 'req-x'),
    ).rejects.toThrow(ForbiddenException);
  });
});
