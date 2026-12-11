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
  DefaultAssessmentSummaryProvider,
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
  CLASS_SCHEDULE_PROVIDER,
  LEARNING_PROGRESS_PROVIDER,
} from '../monitoring/monitoring-providers.interfaces';
import { ParentMonitoringService } from '../monitoring/parent-monitoring.service';
import { ParentsController } from '../parents.controller';
import { ParentsService } from '../parents.service';
import { InMemoryParentsRepository } from './in-memory-parents.repository';

describe('EDU-020: Parent-Child Linking & Family Account API Integration Tests', () => {
  let app: INestApplication;
  let parentAToken: string;
  let parentBToken: string;
  let studentAToken: string;
  let studentAId: string;
  let studentBId: string;

  beforeAll(async () => {
    const identityRepo = new InMemoryIdentityRepository();
    const usersRepo = new InMemoryUsersRepository(identityRepo);
    const authzRepo = new InMemoryAuthorizationRepository();
    const academicRepo = new InMemoryAcademicRepository();
    const enrolmentRepo = new InMemoryEnrolmentRepository();
    const parentsRepo = new InMemoryParentsRepository();

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [() => ({ JWT_ACCESS_SECRET: 'edu020-int-access-secret-min-32-chars' })],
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
        { provide: CALENDAR_REPOSITORY, useClass: InMemoryCalendarRepository },
        { provide: GROUPS_REPOSITORY, useClass: InMemoryGroupsRepository },
        { provide: PARENTS_REPOSITORY, useValue: parentsRepo },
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

    const parentA = await identityRepo.createUserWithRoles({
      email: 'parentA@example.com',
      normalizedEmail: 'parenta@example.com',
      mobileNumber: null,
      normalizedMobile: null,
      passwordHash: 'hash',
      roleCodes: ['PARENT'],
    });
    const parentB = await identityRepo.createUserWithRoles({
      email: 'parentB@example.com',
      normalizedEmail: 'parentb@example.com',
      mobileNumber: null,
      normalizedMobile: null,
      passwordHash: 'hash',
      roleCodes: ['PARENT'],
    });
    const studentA = await identityRepo.createUserWithRoles({
      email: 'studentA@example.com',
      normalizedEmail: 'studenta@example.com',
      mobileNumber: null,
      normalizedMobile: null,
      passwordHash: 'hash',
      roleCodes: ['STUDENT'],
    });
    const studentB = await identityRepo.createUserWithRoles({
      email: 'studentB@example.com',
      normalizedEmail: 'studentb@example.com',
      mobileNumber: null,
      normalizedMobile: null,
      passwordHash: 'hash',
      roleCodes: ['STUDENT'],
    });

    studentAId = studentA.id;
    studentBId = studentB.id;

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
        { secret: 'edu020-int-access-secret-min-32-chars', expiresIn: 900 },
      );
    };

    parentAToken = await sign(parentA.id, ['PARENT']);
    parentBToken = await sign(parentB.id, ['PARENT']);
    studentAToken = await sign(studentA.id, ['STUDENT']);
  });

  afterAll(async () => {
    await app.close();
  });

  it('completes parent profile, links Student A, isolates Parent B, blocks self-escalation, and revokes access', async () => {
    // 1. Update Parent A profile
    const profileRes = await request(app.getHttpServer())
      .put('/api/v1/parents/me/profile')
      .set('Authorization', `Bearer ${parentAToken}`)
      .send({ firstName: 'Asha', lastName: 'Rao', preferredLanguage: 'en', timezone: 'Asia/Kolkata' })
      .expect(200);
    expect(profileRes.body.data.preferredLanguage).toBe('en');

    // 2. Parent A invites Student A
    const inviteRes = await request(app.getHttpServer())
      .post('/api/v1/parents/me/invitations')
      .set('Authorization', `Bearer ${parentAToken}`)
      .send({
        direction: 'PARENT_TO_STUDENT',
        targetEmail: 'studentA@example.com',
        relationshipType: 'MOTHER',
      })
      .expect(201);

    const token = inviteRes.body.data.invitationToken;
    expect(token).toBeTruthy();

    // 3. Student A accepts invitation
    const acceptRes = await request(app.getHttpServer())
      .post('/api/v1/parents/invitations/accept')
      .set('Authorization', `Bearer ${studentAToken}`)
      .send({ invitationToken: token })
      .expect(201);
    const relationshipId = acceptRes.body.data.relationshipId;

    // 4. Student A verifies relationship & grants consent
    await request(app.getHttpServer())
      .post(`/api/v1/parents/relationships/${relationshipId}/verify`)
      .set('Authorization', `Bearer ${studentAToken}`)
      .send({ grantConsent: true, jurisdictionCode: 'IN' })
      .expect(201);

    // 5. Parent A can access Student A dashboard, but Parent B gets 403
    const dashRes = await request(app.getHttpServer())
      .get(`/api/v1/parents/me/children/${studentAId}/dashboard`)
      .set('Authorization', `Bearer ${parentAToken}`)
      .expect(200);
    expect(dashRes.body.data.financialInfo.status).toBe('RESTRICTED');

    await request(app.getHttpServer())
      .get(`/api/v1/parents/me/children/${studentAId}/dashboard`)
      .set('Authorization', `Bearer ${parentBToken}`)
      .expect(403);

    // Unlinked student B also returns 403
    await request(app.getHttpServer())
      .get(`/api/v1/parents/me/children/${studentBId}/dashboard`)
      .set('Authorization', `Bearer ${parentAToken}`)
      .expect(403);

    // 6. Guardian cannot escalate own permissions
    await request(app.getHttpServer())
      .put(`/api/v1/parents/me/children/${studentAId}/permissions`)
      .set('Authorization', `Bearer ${parentAToken}`)
      .send({ permissions: [{ permissionCode: 'VIEW_FEES', permissionStatus: 'GRANTED' }] })
      .expect(403);

    // 7. Revoke relationship -> immediate 403
    await request(app.getHttpServer())
      .post(`/api/v1/parents/me/children/${studentAId}/revoke`)
      .set('Authorization', `Bearer ${parentAToken}`)
      .send({ reason: 'Test revocation' })
      .expect(201);

    await request(app.getHttpServer())
      .get(`/api/v1/parents/me/children/${studentAId}/dashboard`)
      .set('Authorization', `Bearer ${parentAToken}`)
      .expect(403);
  });
});
