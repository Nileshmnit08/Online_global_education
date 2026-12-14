import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import * as fs from 'fs';
import * as path from 'path';
import request = require('supertest');
import { GlobalExceptionFilter } from '../common/filters/global-exception.filter';
import { ResponseEnvelopeInterceptor } from '../common/interceptors/response-envelope.interceptor';
import { CALENDAR_REPOSITORY } from '../modules/academic/calendar/calendar.interfaces';
import { InMemoryCalendarRepository } from '../modules/academic/calendar/tests/in-memory-calendar.repository';
import { GROUPS_REPOSITORY } from '../modules/academic/groups/groups.interfaces';
import { InMemoryGroupsRepository } from '../modules/academic/groups/tests/in-memory-groups.repository';
import { ACADEMIC_REPOSITORY } from '../modules/academic/interfaces/academic.interfaces';
import { InMemoryAcademicRepository } from '../modules/academic/tests/in-memory-academic.repository';
import { AUTHORIZATION_REPOSITORY } from '../modules/authorization/interfaces/authorization.interfaces';
import { PermissionGuard } from '../modules/authorization/permission.guard';
import { PermissionService } from '../modules/authorization/permission.service';
import { PolicyGuard } from '../modules/authorization/policy.guard';
import { ResourcePolicyEvaluator } from '../modules/authorization/policies/resource-policy.evaluator';
import { InMemoryAuthorizationRepository } from '../modules/authorization/tests/in-memory-authorization.repository';
import { ENROLMENT_REPOSITORY } from '../modules/enrolments/interfaces/enrolment.interfaces';
import { InMemoryEnrolmentRepository } from '../modules/enrolments/tests/in-memory-enrolment.repository';
import { JwtAuthGuard } from '../modules/identity/guards/jwt-auth.guard';
import { RolesGuard } from '../modules/identity/guards/roles.guard';
import { IDENTITY_REPOSITORY } from '../modules/identity/interfaces/identity.interfaces';
import { JwtStrategy } from '../modules/identity/strategies/jwt.strategy';
import { InMemoryIdentityRepository } from '../modules/identity/tests/in-memory-identity.repository';
import {
  MockEmailNotificationAdapter,
  MockPushAdapter,
} from '../modules/notifications/adapters/mock-notification-providers';
import {
  EMAIL_NOTIFICATION_PROVIDER,
  NOTIFICATIONS_REPOSITORY,
  PUSH_NOTIFICATION_PROVIDER,
} from '../modules/notifications/interfaces/notifications.interfaces';
import {
  AdminAnnouncementsController,
  StudentNotificationsController,
} from '../modules/notifications/notifications.controller';
import { PrismaService } from '../database/prisma.service';
import { AnnouncementAccessService } from '../modules/notifications/announcement-access.service';
import { NotificationSyncService } from '../modules/notifications/notification-sync.service';
import { NotificationsService } from '../modules/notifications/notifications.service';
import { InMemoryNotificationsRepository } from '../modules/notifications/tests/in-memory-notifications.repository';
import { PARENTS_REPOSITORY } from '../modules/parents/interfaces/parents.interfaces';
import {
  DefaultAcademicCalendarProvider,
  DefaultAssessmentSummaryProvider,
  DefaultAssignmentSummaryProvider,
  DefaultAttendanceSummaryProvider,
  DefaultClassScheduleProvider,
  DefaultLearningProgressProvider,
} from '../modules/parents/monitoring/default-monitoring-providers';
import {
  ACADEMIC_CALENDAR_PROVIDER,
  ASSESSMENT_SUMMARY_PROVIDER,
  ASSIGNMENT_SUMMARY_PROVIDER,
  ATTENDANCE_SUMMARY_PROVIDER,
  CLASS_SCHEDULE_PROVIDER,
  LEARNING_PROGRESS_PROVIDER,
} from '../modules/parents/monitoring/monitoring-providers.interfaces';
import { ParentMonitoringService } from '../modules/parents/monitoring/parent-monitoring.service';
import { ParentsController } from '../modules/parents/parents.controller';
import { ParentsService } from '../modules/parents/parents.service';
import { InMemoryParentsRepository } from '../modules/parents/tests/in-memory-parents.repository';
import { STUDENTS_REPOSITORY } from '../modules/students/interfaces/students.interfaces';
import { STUDY_PLANNER_REPOSITORY } from '../modules/students/planner/study-planner.interfaces';
import { StudyPlannerController } from '../modules/students/planner/study-planner.controller';
import { StudyPlannerService } from '../modules/students/planner/study-planner.service';
import { InMemoryStudyPlannerRepository } from '../modules/students/planner/tests/in-memory-study-planner.repository';
import { StudentsController } from '../modules/students/students.controller';
import { StudentsService } from '../modules/students/students.service';
import { InMemoryStudentsRepository } from '../modules/students/tests/in-memory-students.repository';
import { USERS_REPOSITORY } from '../modules/users/interfaces/users.interfaces';
import { ProfileCompletionService } from '../modules/users/profile-completion.service';
import { InMemoryUsersRepository } from '../modules/users/tests/in-memory-users.repository';

describe('EDU-024: Phase 4 Student & Parent Experience E2E & Release Gate', () => {
  let app: INestApplication;
  let notificationsService: NotificationsService;
  let student1Token: string;
  let student2Token: string;
  let parentToken: string;
  let multiRoleToken: string;
  let student1Id: string;
  let student2Id: string;
  let schoolEnrolmentId: string;
  let vetEnrolmentId: string;

  beforeAll(async () => {
    const identityRepo = new InMemoryIdentityRepository();
    const usersRepo = new InMemoryUsersRepository(identityRepo);
    const authzRepo = new InMemoryAuthorizationRepository();
    const academicRepo = new InMemoryAcademicRepository();
    const enrolmentRepo = new InMemoryEnrolmentRepository();
    const calendarRepo = new InMemoryCalendarRepository();
    const groupsRepo = new InMemoryGroupsRepository();
    const studentsRepo = new InMemoryStudentsRepository();
    const plannerRepo = new InMemoryStudyPlannerRepository();
    const parentsRepo = new InMemoryParentsRepository();
    const notificationsRepo = new InMemoryNotificationsRepository();

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [() => ({ JWT_ACCESS_SECRET: 'edu024-e2e-access-secret-min-32-chars' })],
        }),
        ThrottlerModule.forRoot([{ ttl: 60000, limit: 500 }]),
        PassportModule,
        JwtModule.register({}),
      ],
      controllers: [
        StudentsController,
        StudyPlannerController,
        ParentsController,
        StudentNotificationsController,
        AdminAnnouncementsController,
      ],
      providers: [
        StudentsService,
        StudyPlannerService,
        ParentsService,
        ParentMonitoringService,
        NotificationsService,
        AnnouncementAccessService,
        NotificationSyncService,
        // No database here: event sources fail safely and announcement reach has no rows.
        { provide: PrismaService, useValue: { notification: { findMany: async () => [] } } },
        ProfileCompletionService,
        JwtStrategy,
        PermissionService,
        ResourcePolicyEvaluator,
        { provide: IDENTITY_REPOSITORY, useValue: identityRepo },
        { provide: USERS_REPOSITORY, useValue: usersRepo },
        { provide: AUTHORIZATION_REPOSITORY, useValue: authzRepo },
        { provide: ACADEMIC_REPOSITORY, useValue: academicRepo },
        { provide: ENROLMENT_REPOSITORY, useValue: enrolmentRepo },
        { provide: CALENDAR_REPOSITORY, useValue: calendarRepo },
        { provide: GROUPS_REPOSITORY, useValue: groupsRepo },
        { provide: STUDENTS_REPOSITORY, useValue: studentsRepo },
        { provide: STUDY_PLANNER_REPOSITORY, useValue: plannerRepo },
        { provide: PARENTS_REPOSITORY, useValue: parentsRepo },
        { provide: NOTIFICATIONS_REPOSITORY, useValue: notificationsRepo },
        { provide: PUSH_NOTIFICATION_PROVIDER, useClass: MockPushAdapter },
        { provide: EMAIL_NOTIFICATION_PROVIDER, useClass: MockEmailNotificationAdapter },
        { provide: ATTENDANCE_SUMMARY_PROVIDER, useClass: DefaultAttendanceSummaryProvider },
        { provide: ASSIGNMENT_SUMMARY_PROVIDER, useClass: DefaultAssignmentSummaryProvider },
        { provide: ASSESSMENT_SUMMARY_PROVIDER, useClass: DefaultAssessmentSummaryProvider },
        { provide: LEARNING_PROGRESS_PROVIDER, useClass: DefaultLearningProgressProvider },
        { provide: ACADEMIC_CALENDAR_PROVIDER, useClass: DefaultAcademicCalendarProvider },
        { provide: CLASS_SCHEDULE_PROVIDER, useClass: DefaultClassScheduleProvider },
        { provide: APP_GUARD, useClass: ThrottlerGuard },
        { provide: APP_GUARD, useClass: JwtAuthGuard },
        { provide: APP_GUARD, useClass: RolesGuard },
        { provide: APP_GUARD, useClass: PermissionGuard },
        { provide: APP_GUARD, useClass: PolicyGuard },
        { provide: APP_FILTER, useClass: GlobalExceptionFilter },
        { provide: APP_INTERCEPTOR, useClass: ResponseEnvelopeInterceptor },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await app.init();

    // Generate & validate Phase 4 OpenAPI specification
    const config = new DocumentBuilder()
      .setTitle('Global Education Platform — Phase 4 Student & Parent APIs')
      .setVersion('1.0.0')
      .addBearerAuth()
      .build();
    const document = SwaggerModule.createDocument(app, config);
    const outDir = path.resolve(process.cwd(), '../../docs/api');
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(
      path.join(outDir, 'edu024-phase4-openapi.json'),
      JSON.stringify(document, null, 2),
      'utf8',
    );

    notificationsService = moduleRef.get(NotificationsService);

    const s1 = await identityRepo.createUserWithRoles({
      email: 'edu024.s1@example.com',
      normalizedEmail: 'edu024.s1@example.com',
      mobileNumber: null,
      normalizedMobile: null,
      passwordHash: 'hash',
      roleCodes: ['STUDENT'],
    });
    const s2 = await identityRepo.createUserWithRoles({
      email: 'edu024.s2@example.com',
      normalizedEmail: 'edu024.s2@example.com',
      mobileNumber: null,
      normalizedMobile: null,
      passwordHash: 'hash',
      roleCodes: ['STUDENT'],
    });
    const parent = await identityRepo.createUserWithRoles({
      email: 'edu024.parent@example.com',
      normalizedEmail: 'edu024.parent@example.com',
      mobileNumber: null,
      normalizedMobile: null,
      passwordHash: 'hash',
      roleCodes: ['PARENT'],
    });
    const multiRole = await identityRepo.createUserWithRoles({
      email: 'edu024.multi@example.com',
      normalizedEmail: 'edu024.multi@example.com',
      mobileNumber: null,
      normalizedMobile: null,
      passwordHash: 'hash',
      roleCodes: ['TUTOR', 'PARENT', 'STUDENT'],
    });

    student1Id = s1.id;
    student2Id = s2.id;

    // Seed two academic contexts for Student 1 (School + Veterinary)
    const schoolPathway = await academicRepo.createPathway({
      pathwayCode: 'SCHOOL',
      pathwayName: 'School Education',
      pathwayType: 'SCHOOL',
      description: null,
      progressionModel: 'GRADE',
      isActive: true,
    });
    const vetPathway = await academicRepo.createPathway({
      pathwayCode: 'VET',
      pathwayName: 'Veterinary Learning',
      pathwayType: 'PROFESSIONAL',
      description: null,
      progressionModel: 'LEVEL',
      isActive: true,
    });
    const level = await academicRepo.createLevel({
      pathwayId: schoolPathway.id,
      parentLevelId: null,
      code: 'CLS10',
      name: 'Class 10',
      sequenceOrder: 10,
      description: null,
      status: 'ACTIVE',
    });

    const e1 = await enrolmentRepo.createEnrolment({
      studentId: student1Id,
      institutionId: null,
      academicYearId: null,
      curriculumId: null,
      pathwayId: schoolPathway.id,
      educationLevelId: level.id,
      gradeId: null,
      enrolmentNumber: 'ENR-SCH-01',
      enrolmentType: 'DIRECT',
      status: 'ACTIVE',
      approvedBy: null,
      approvedAt: null,
    });
    const e2 = await enrolmentRepo.createEnrolment({
      studentId: student1Id,
      institutionId: null,
      academicYearId: null,
      curriculumId: null,
      pathwayId: vetPathway.id,
      educationLevelId: level.id,
      gradeId: null,
      enrolmentNumber: 'ENR-VET-01',
      enrolmentType: 'DIRECT',
      status: 'ACTIVE',
      approvedBy: null,
      approvedAt: null,
    });
    schoolEnrolmentId = e1.id;
    vetEnrolmentId = e2.id;

    const jwtService = moduleRef.get(JwtService);
    const sign = async (id: string, roles: string[]) => {
      const sess = await identityRepo.createSession({
        userId: id,
        refreshTokenHash: 'h',
        deviceId: null,
        ipAddress: '127.0.0.1',
        expiresAt: new Date(Date.now() + 60000),
      });
      return jwtService.signAsync(
        { sub: id, sid: sess.id, roles, type: 'access' },
        { secret: 'edu024-e2e-access-secret-min-32-chars', expiresIn: 900 },
      );
    };

    student1Token = await sign(s1.id, ['STUDENT']);
    student2Token = await sign(s2.id, ['STUDENT']);
    parentToken = await sign(parent.id, ['PARENT']);
    multiRoleToken = await sign(multiRole.id, ['TUTOR', 'PARENT', 'STUDENT']);
  });

  afterAll(async () => {
    await app.close();
  });

  it('executes Scenarios 1–8, Multi-Role validation, and P95 latency checks', async () => {
    // Scenario 1 & 4: Student onboarding, multiple academic contexts, study planner, goals & notifications
    await request(app.getHttpServer())
      .put('/api/v1/students/me/profile')
      .set('Authorization', `Bearer ${student1Token}`)
      .send({ firstName: 'Riya', lastName: 'Sharma', preferredLanguage: 'en', timezone: 'Asia/Kolkata' })
      .expect(200);

    const ctxRes = await request(app.getHttpServer())
      .get('/api/v1/students/me/academic-contexts')
      .set('Authorization', `Bearer ${student1Token}`)
      .expect(200);
    expect(ctxRes.body.data).toHaveLength(2);

    await request(app.getHttpServer())
      .post('/api/v1/students/me/active-context')
      .set('Authorization', `Bearer ${student1Token}`)
      .send({ enrolmentId: vetEnrolmentId })
      .expect(201);

    // Scenario 7: Study activity in School & Veterinary contexts + timer + manual session
    const act1 = await request(app.getHttpServer())
      .post('/api/v1/students/me/study-activities')
      .set('Authorization', `Bearer ${student1Token}`)
      .send({
        title: 'Algebra Revision',
        activityType: 'REVISION',
        academicContextId: schoolEnrolmentId,
        scheduledStartAt: '2026-12-10T09:00:00Z',
        scheduledEndAt: '2026-12-10T10:00:00Z',
      })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/students/me/study-activities/${act1.body.data.id}/complete`)
      .set('Authorization', `Bearer ${student1Token}`)
      .expect(201);

    const timerRes = await request(app.getHttpServer())
      .post('/api/v1/students/me/study-sessions/start')
      .set('Authorization', `Bearer ${student1Token}`)
      .send({ academicContextId: vetEnrolmentId })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/students/me/study-sessions/${timerRes.body.data.id}/stop`)
      .set('Authorization', `Bearer ${student1Token}`)
      .send({ activeDurationSeconds: 0 })
      .expect(201);

    // Scenario 8: Notifications & idempotency
    const notif = await notificationsService.dispatchNotification({
      recipientUserId: student1Id,
      idempotencyKey: 'edu024-notif-1',
      notificationType: 'ENROLMENT_ACTIVE',
      category: 'ACADEMIC',
      title: 'Veterinary Pathway Active',
      message: 'Welcome to Veterinary Learning',
      sourceModule: 'ENROLMENTS',
    });
    const dup = await notificationsService.dispatchNotification({
      recipientUserId: student1Id,
      idempotencyKey: 'edu024-notif-1',
      notificationType: 'ENROLMENT_ACTIVE',
      category: 'ACADEMIC',
      title: 'Veterinary Pathway Active',
      message: 'Welcome to Veterinary Learning',
      sourceModule: 'ENROLMENTS',
    });
    expect(dup.deduplicated).toBe(true);

    await request(app.getHttpServer())
      .post(`/api/v1/students/me/notifications/${notif.notification.id}/read`)
      .set('Authorization', `Bearer ${student1Token}`)
      .expect(201);

    const unread = await request(app.getHttpServer())
      .get('/api/v1/students/me/notifications/unread-count')
      .set('Authorization', `Bearer ${student1Token}`)
      .expect(200);
    expect(unread.body.data.unreadCount).toBe(0);

    // Scenario 2 & 3: Parent links two children & switches between them
    for (const [email, token] of [
      ['edu024.s1@example.com', student1Token],
      ['edu024.s2@example.com', student2Token],
    ] as const) {
      const inv = await request(app.getHttpServer())
        .post('/api/v1/parents/me/invitations')
        .set('Authorization', `Bearer ${parentToken}`)
        .send({ direction: 'PARENT_TO_STUDENT', targetEmail: email, relationshipType: 'MOTHER' })
        .expect(201);
      const acc = await request(app.getHttpServer())
        .post('/api/v1/parents/invitations/accept')
        .set('Authorization', `Bearer ${token}`)
        .send({ invitationToken: inv.body.data.invitationToken })
        .expect(201);
      await request(app.getHttpServer())
        .post(`/api/v1/parents/relationships/${acc.body.data.relationshipId}/verify`)
        .set('Authorization', `Bearer ${token}`)
        .send({ grantConsent: true })
        .expect(201);
    }

    const childrenRes = await request(app.getHttpServer())
      .get('/api/v1/parents/me/children')
      .set('Authorization', `Bearer ${parentToken}`)
      .expect(200);
    expect(childrenRes.body.data.children).toHaveLength(2);

    // Scenario 6: Permission restriction (VIEW_RESULTS denied)
    await request(app.getHttpServer())
      .get(`/api/v1/parents/me/children/${student1Id}/results`)
      .set('Authorization', `Bearer ${parentToken}`)
      .expect(403);

    // Scenario 5: Guardian revocation -> immediate 403
    await request(app.getHttpServer())
      .post(`/api/v1/parents/me/children/${student2Id}/revoke`)
      .set('Authorization', `Bearer ${parentToken}`)
      .send({ reason: 'E2E revocation check' })
      .expect(201);

    await request(app.getHttpServer())
      .get(`/api/v1/parents/me/children/${student2Id}/overview`)
      .set('Authorization', `Bearer ${parentToken}`)
      .expect(403);

    // Multi-Role Account Validation: single user accesses both student & parent APIs
    await request(app.getHttpServer())
      .get('/api/v1/students/me/study-summary')
      .set('Authorization', `Bearer ${multiRoleToken}`)
      .expect(200);
    await request(app.getHttpServer())
      .get('/api/v1/parents/me/children')
      .set('Authorization', `Bearer ${multiRoleToken}`)
      .expect(200);

    // Performance check: 20 dashboard requests P95 < 500ms
    const timings: number[] = [];
    for (let i = 0; i < 20; i++) {
      const t0 = performance.now();
      await request(app.getHttpServer())
        .get('/api/v1/parents/me/dashboard')
        .set('Authorization', `Bearer ${parentToken}`)
        .expect(200);
      timings.push(performance.now() - t0);
    }
    timings.sort((a, b) => a - b);
    const p95 = timings[Math.floor(timings.length * 0.95) - 1];
    expect(p95).toBeLessThan(500);
  });
});
