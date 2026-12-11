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
import { ProfileCompletionService } from '../../users/profile-completion.service';
import { InMemoryUsersRepository } from '../../users/tests/in-memory-users.repository';
import { STUDENTS_REPOSITORY } from '../interfaces/students.interfaces';
import { StudentsController } from '../students.controller';
import { StudentsService } from '../students.service';
import { InMemoryStudentsRepository } from './in-memory-students.repository';

describe('EDU-019: Student Onboarding & Learning Dashboard API Integration Tests', () => {
  let app: INestApplication;
  let studentToken: string;

  beforeAll(async () => {
    const identityRepo = new InMemoryIdentityRepository();
    const usersRepo = new InMemoryUsersRepository(identityRepo);
    const authzRepo = new InMemoryAuthorizationRepository();
    const academicRepo = new InMemoryAcademicRepository();
    const enrolmentRepo = new InMemoryEnrolmentRepository();
    const studentsRepo = new InMemoryStudentsRepository();

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [() => ({ JWT_ACCESS_SECRET: 'edu019-int-access-secret-min-32-chars' })],
        }),
        ThrottlerModule.forRoot([{ ttl: 60000, limit: 100 }]),
        PassportModule,
        JwtModule.register({}),
      ],
      controllers: [StudentsController],
      providers: [
        JwtStrategy,
        JwtAuthGuard,
        RolesGuard,
        PermissionService,
        ResourcePolicyEvaluator,
        PermissionGuard,
        PolicyGuard,
        ProfileCompletionService,
        StudentsService,
        { provide: IDENTITY_REPOSITORY, useValue: identityRepo },
        { provide: USERS_REPOSITORY, useValue: usersRepo },
        { provide: AUTHORIZATION_REPOSITORY, useValue: authzRepo },
        { provide: ACADEMIC_REPOSITORY, useValue: academicRepo },
        { provide: ENROLMENT_REPOSITORY, useValue: enrolmentRepo },
        { provide: GROUPS_REPOSITORY, useValue: new InMemoryGroupsRepository() },
        { provide: CALENDAR_REPOSITORY, useValue: new InMemoryCalendarRepository() },
        { provide: STUDENTS_REPOSITORY, useValue: studentsRepo },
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

    const jwtService = moduleRef.get(JwtService);
    const u = await identityRepo.createUserWithRoles({
      email: 'edu019.stu@example.com',
      normalizedEmail: 'edu019.stu@example.com',
      mobileNumber: null,
      normalizedMobile: null,
      passwordHash: 'hash',
      roleCodes: ['STUDENT'],
    });
    const sess = await identityRepo.createSession({
      userId: u.id,
      refreshTokenHash: 'h',
      deviceId: null,
      ipAddress: '127.0.0.1',
      expiresAt: new Date(Date.now() + 60000),
    });
    studentToken = await jwtService.signAsync(
      { sub: u.id, sid: sess.id, roles: ['STUDENT'], type: 'access' },
      { secret: 'edu019-int-access-secret-min-32-chars', expiresIn: 900 },
    );
  });

  afterAll(async () => {
    await app.close();
  });

  it('rejects unauthenticated access and runs full onboarding, preferences, and dashboard workflow', async () => {
    await request(app.getHttpServer()).get('/api/v1/students/me/dashboard').expect(401);

    await request(app.getHttpServer())
      .put('/api/v1/students/me/profile')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        firstName: 'Kabir',
        lastName: 'Verma',
        countryCode: 'IN',
        city: 'Delhi',
        preferredLanguage: 'en',
        timezone: 'Asia/Kolkata',
      })
      .expect(200);

    await request(app.getHttpServer())
      .put('/api/v1/students/me/learning-preferences')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        preferredLanguage: 'en',
        preferredLearningFormat: 'LIVE',
        preferredStudyTime: 'MORNING',
      })
      .expect(200);

    await request(app.getHttpServer())
      .put('/api/v1/students/me/onboarding')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        stepCode: 'REVIEW_COMPLETE',
        stepStatus: 'COMPLETED',
        completeOnboarding: true,
      })
      .expect(200);

    const dash = await request(app.getHttpServer())
      .get('/api/v1/students/me/dashboard')
      .set('Authorization', `Bearer ${studentToken}`)
      .expect(200);

    expect(dash.body.data.welcome.firstName).toBe('Kabir');
    expect(dash.body.data.welcome.onboardingStatus).toBe('COMPLETED');
    expect(dash.body.data.learningProgress.percentage).toBeNull();
    expect(dash.body.data.attendance.percentage).toBeNull();
  });
});
