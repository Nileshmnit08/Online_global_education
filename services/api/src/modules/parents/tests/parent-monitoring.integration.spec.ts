import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import request = require('supertest');
import { GlobalExceptionFilter } from '../../../common/filters/global-exception.filter';
import { ResponseEnvelopeInterceptor } from '../../../common/interceptors/response-envelope.interceptor';
import { CALENDAR_REPOSITORY } from '../../academic/calendar/calendar.interfaces';
import { InMemoryCalendarRepository } from '../../academic/calendar/tests/in-memory-calendar.repository';
import { GROUPS_REPOSITORY } from '../../academic/groups/groups.interfaces';
import { InMemoryGroupsRepository } from '../../academic/groups/tests/in-memory-groups.repository';
import { ACADEMIC_REPOSITORY } from '../../academic/interfaces/academic.interfaces';
import { InMemoryAcademicRepository } from '../../academic/tests/in-memory-academic.repository';
import { AUTHORIZATION_REPOSITORY } from '../../authorization/interfaces/authorization.interfaces';
import { PermissionGuard } from '../../authorization/permission.guard';
import { PermissionService } from '../../authorization/permission.service';
import { PolicyGuard } from '../../authorization/policy.guard';
import { ResourcePolicyEvaluator } from '../../authorization/policies/resource-policy.evaluator';
import { InMemoryAuthorizationRepository } from '../../authorization/tests/in-memory-authorization.repository';
import { ENROLMENT_REPOSITORY } from '../../enrolments/interfaces/enrolment.interfaces';
import { InMemoryEnrolmentRepository } from '../../enrolments/tests/in-memory-enrolment.repository';
import { JwtAuthGuard } from '../../identity/guards/jwt-auth.guard';
import { RolesGuard } from '../../identity/guards/roles.guard';
import { IDENTITY_REPOSITORY } from '../../identity/interfaces/identity.interfaces';
import { JwtStrategy } from '../../identity/strategies/jwt.strategy';
import { InMemoryIdentityRepository } from '../../identity/tests/in-memory-identity.repository';
import { USERS_REPOSITORY } from '../../users/interfaces/users.interfaces';
import { InMemoryUsersRepository } from '../../users/tests/in-memory-users.repository';
import { PARENTS_REPOSITORY } from '../interfaces/parents.interfaces';
import {
  DefaultAcademicCalendarProvider,
  DefaultAssignmentSummaryProvider,
  DefaultAttendanceSummaryProvider,
  DefaultClassScheduleProvider,
  DefaultLearningProgressProvider,
} from '../monitoring/default-monitoring-providers';
import {
  ACADEMIC_CALENDAR_PROVIDER,
  ASSESSMENT_SUMMARY_PROVIDER,
  ASSIGNMENT_SUMMARY_PROVIDER,
  ATTENDANCE_SUMMARY_PROVIDER,
  AssessmentSummaryProvider,
  CLASS_SCHEDULE_PROVIDER,
  LEARNING_PROGRESS_PROVIDER,
} from '../monitoring/monitoring-providers.interfaces';
import { ParentMonitoringService } from '../monitoring/parent-monitoring.service';
import { ParentsController } from '../parents.controller';
import { ParentsService } from '../parents.service';
import { InMemoryParentsRepository } from './in-memory-parents.repository';

describe('EDU-021: Parent Monitoring Dashboard API Integration Tests', () => {
  let app: INestApplication;
  let parentToken: string;
  let parentId: string;
  let otherParentToken: string;
  let studentToken: string;
  let studentId: string;

  beforeAll(async () => {
    const identityRepo = new InMemoryIdentityRepository();
    const usersRepo = new InMemoryUsersRepository(identityRepo);
    const authzRepo = new InMemoryAuthorizationRepository();
    const academicRepo = new InMemoryAcademicRepository();
    const enrolmentRepo = new InMemoryEnrolmentRepository();
    const calendarRepo = new InMemoryCalendarRepository();
    const parentsRepo = new InMemoryParentsRepository();

    const assessmentProvider: AssessmentSummaryProvider = {
      async getPublishedResults() {
        return {
          integrationStatus: 'AVAILABLE',
          items: [
            {
              id: 'r1',
              examinationName: 'Term 1 Science',
              subjectOrCourse: 'Science',
              examinationDate: '2026-09-20',
              maxMarks: 100,
              obtainedMarks: 88,
              percentage: 88,
              grade: 'A',
              tutorFeedback: 'Good work',
              isPublished: true,
            },
            {
              id: 'r2',
              examinationName: 'Unpublished Draft',
              subjectOrCourse: 'Math',
              examinationDate: '2026-10-01',
              maxMarks: 100,
              obtainedMarks: 50,
              percentage: 50,
              grade: 'C',
              tutorFeedback: 'Private',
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

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [() => ({ JWT_ACCESS_SECRET: 'edu021-int-access-secret-min-32-chars' })],
        }),
        ThrottlerModule.forRoot([{ ttl: 60000, limit: 100 }]),
        PassportModule,
        JwtModule.register({}),
      ],
      controllers: [ParentsController],
      providers: [
        ParentsService,
        ParentMonitoringService,
        JwtStrategy,
        PermissionService,
        ResourcePolicyEvaluator,
        { provide: IDENTITY_REPOSITORY, useValue: identityRepo },
        { provide: USERS_REPOSITORY, useValue: usersRepo },
        { provide: AUTHORIZATION_REPOSITORY, useValue: authzRepo },
        { provide: ACADEMIC_REPOSITORY, useValue: academicRepo },
        { provide: ENROLMENT_REPOSITORY, useValue: enrolmentRepo },
        { provide: CALENDAR_REPOSITORY, useValue: calendarRepo },
        { provide: GROUPS_REPOSITORY, useClass: InMemoryGroupsRepository },
        { provide: PARENTS_REPOSITORY, useValue: parentsRepo },
        { provide: ATTENDANCE_SUMMARY_PROVIDER, useClass: DefaultAttendanceSummaryProvider },
        { provide: ASSIGNMENT_SUMMARY_PROVIDER, useClass: DefaultAssignmentSummaryProvider },
        { provide: ASSESSMENT_SUMMARY_PROVIDER, useValue: assessmentProvider },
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

    const p1 = await identityRepo.createUserWithRoles({
      email: 'edu021.p1@example.com',
      normalizedEmail: 'edu021.p1@example.com',
      mobileNumber: null,
      normalizedMobile: null,
      passwordHash: 'hash',
      roleCodes: ['PARENT'],
    });
    const p2 = await identityRepo.createUserWithRoles({
      email: 'edu021.p2@example.com',
      normalizedEmail: 'edu021.p2@example.com',
      mobileNumber: null,
      normalizedMobile: null,
      passwordHash: 'hash',
      roleCodes: ['PARENT'],
    });
    const s1 = await identityRepo.createUserWithRoles({
      email: 'edu021.s1@example.com',
      normalizedEmail: 'edu021.s1@example.com',
      mobileNumber: null,
      normalizedMobile: null,
      passwordHash: 'hash',
      roleCodes: ['STUDENT'],
    });
    studentId = s1.id;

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
        { secret: 'edu021-int-access-secret-min-32-chars', expiresIn: 900 },
      );
    };

    parentId = p1.id;
    parentToken = await sign(p1.id, ['PARENT']);
    otherParentToken = await sign(p2.id, ['PARENT']);
    studentToken = await sign(s1.id, ['STUDENT']);
  });

  afterAll(async () => {
    await app.close();
  });

  it('serves permission-gated monitoring endpoints, hides unpublished results, and blocks IDOR', async () => {
    // Link and verify parent -> student
    const inviteRes = await request(app.getHttpServer())
      .post('/api/v1/parents/me/invitations')
      .set('Authorization', `Bearer ${parentToken}`)
      .send({
        direction: 'PARENT_TO_STUDENT',
        targetEmail: 'edu021.s1@example.com',
        relationshipType: 'MOTHER',
      })
      .expect(201);

    const acceptRes = await request(app.getHttpServer())
      .post('/api/v1/parents/invitations/accept')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ invitationToken: inviteRes.body.data.invitationToken })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/parents/relationships/${acceptRes.body.data.relationshipId}/verify`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ grantConsent: true })
      .expect(201);

    // Dashboard home works
    const dashRes = await request(app.getHttpServer())
      .get('/api/v1/parents/me/dashboard')
      .set('Authorization', `Bearer ${parentToken}`)
      .expect(200);
    expect(dashRes.body.data.selectedChildId).toBe(studentId);

    // EDU-PAR-API-FIX-01: the strict pipe (whitelist + forbidNonWhitelisted) accepts the declared `sections`
    // list the web page sends, still refuses unknown properties and bad section names.
    const pageRes = await request(app.getHttpServer())
      .get(`/api/v1/parents/me/dashboard?sections=overview,upcoming&studentId=${studentId}`)
      .set('Authorization', `Bearer ${parentToken}`)
      .expect(200);
    expect(pageRes.body.data.summary.overview).toBeTruthy();
    expect(pageRes.body.data.summary.attendance).toBeNull();
    const unknown = await request(app.getHttpServer())
      .get('/api/v1/parents/me/dashboard?bogus=1')
      .set('Authorization', `Bearer ${parentToken}`)
      .expect(400);
    expect(JSON.stringify(unknown.body)).toContain('bogus should not exist');
    await request(app.getHttpServer())
      .get('/api/v1/parents/me/dashboard?sections=overview,nonsense')
      .set('Authorization', `Bearer ${parentToken}`)
      .expect(400);

    // Attendance & Results blocked until permission granted
    await request(app.getHttpServer())
      .get(`/api/v1/parents/me/children/${studentId}/results`)
      .set('Authorization', `Bearer ${parentToken}`)
      .expect(403);

    // Student grants VIEW_RESULTS
    await request(app.getHttpServer())
      .put(`/api/v1/parents/me/children/${studentId}/permissions`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        guardianUserId: parentId,
        permissions: [{ permissionCode: 'VIEW_RESULTS', permissionStatus: 'GRANTED' }],
      })
      .expect(200);

    // Results returns ONLY published item
    const resultsRes = await request(app.getHttpServer())
      .get(`/api/v1/parents/me/children/${studentId}/results`)
      .set('Authorization', `Bearer ${parentToken}`)
      .expect(200);
    expect(resultsRes.body.data.items).toHaveLength(1);
    expect(resultsRes.body.data.items[0].id).toBe('r1');

    // Other parent gets 403 (IDOR blocked)
    await request(app.getHttpServer())
      .get(`/api/v1/parents/me/children/${studentId}/overview`)
      .set('Authorization', `Bearer ${otherParentToken}`)
      .expect(403);
  });
});
