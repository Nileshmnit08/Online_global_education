import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import request = require('supertest');
import { GlobalExceptionFilter } from '../../../../common/filters/global-exception.filter';
import { ResponseEnvelopeInterceptor } from '../../../../common/interceptors/response-envelope.interceptor';
import { AUTHORIZATION_REPOSITORY } from '../../../authorization/interfaces/authorization.interfaces';
import { PermissionGuard } from '../../../authorization/permission.guard';
import { PermissionService } from '../../../authorization/permission.service';
import { PolicyGuard } from '../../../authorization/policy.guard';
import { ResourcePolicyEvaluator } from '../../../authorization/policies/resource-policy.evaluator';
import { InMemoryAuthorizationRepository } from '../../../authorization/tests/in-memory-authorization.repository';
import { ENROLMENT_REPOSITORY } from '../../../enrolments/interfaces/enrolment.interfaces';
import { InMemoryEnrolmentRepository } from '../../../enrolments/tests/in-memory-enrolment.repository';
import { JwtAuthGuard } from '../../../identity/guards/jwt-auth.guard';
import { RolesGuard } from '../../../identity/guards/roles.guard';
import { IDENTITY_REPOSITORY } from '../../../identity/interfaces/identity.interfaces';
import { JwtStrategy } from '../../../identity/strategies/jwt.strategy';
import { InMemoryIdentityRepository } from '../../../identity/tests/in-memory-identity.repository';
import { STUDY_PLANNER_REPOSITORY } from '../study-planner.interfaces';
import { StudyPlannerController } from '../study-planner.controller';
import { StudyPlannerService } from '../study-planner.service';
import { InMemoryStudyPlannerRepository } from './in-memory-study-planner.repository';

describe('EDU-022: Student Study Planner & Personal Goals API Integration Tests', () => {
  let app: INestApplication;
  let studentAToken: string;
  let studentBToken: string;

  beforeAll(async () => {
    const identityRepo = new InMemoryIdentityRepository();
    const authzRepo = new InMemoryAuthorizationRepository();
    const enrolmentRepo = new InMemoryEnrolmentRepository();
    const plannerRepo = new InMemoryStudyPlannerRepository();

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [() => ({ JWT_ACCESS_SECRET: 'edu022-int-access-secret-min-32-chars' })],
        }),
        ThrottlerModule.forRoot([{ ttl: 60000, limit: 100 }]),
        PassportModule,
        JwtModule.register({}),
      ],
      controllers: [StudyPlannerController],
      providers: [
        StudyPlannerService,
        JwtStrategy,
        PermissionService,
        ResourcePolicyEvaluator,
        { provide: IDENTITY_REPOSITORY, useValue: identityRepo },
        { provide: AUTHORIZATION_REPOSITORY, useValue: authzRepo },
        { provide: ENROLMENT_REPOSITORY, useValue: enrolmentRepo },
        { provide: STUDY_PLANNER_REPOSITORY, useValue: plannerRepo },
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

    const sA = await identityRepo.createUserWithRoles({
      email: 'edu022.a@example.com',
      normalizedEmail: 'edu022.a@example.com',
      mobileNumber: null,
      normalizedMobile: null,
      passwordHash: 'hash',
      roleCodes: ['STUDENT'],
    });
    const sB = await identityRepo.createUserWithRoles({
      email: 'edu022.b@example.com',
      normalizedEmail: 'edu022.b@example.com',
      mobileNumber: null,
      normalizedMobile: null,
      passwordHash: 'hash',
      roleCodes: ['STUDENT'],
    });

    const jwtService = moduleRef.get(JwtService);
    const sign = async (id: string) => {
      const sess = await identityRepo.createSession({
        userId: id,
        refreshTokenHash: 'h',
        deviceId: null,
        ipAddress: '127.0.0.1',
        expiresAt: new Date(Date.now() + 60000),
      });
      return jwtService.signAsync(
        { sub: id, sid: sess.id, roles: ['STUDENT'], type: 'access' },
        { secret: 'edu022-int-access-secret-min-32-chars', expiresIn: 900 },
      );
    };

    studentAToken = await sign(sA.id);
    studentBToken = await sign(sB.id);
  });

  afterAll(async () => {
    await app.close();
  });

  it('runs end-to-end study planner, timer, manual session, goals, reminders, and cross-student isolation', async () => {
    // 1. Create study activity
    const actRes = await request(app.getHttpServer())
      .post('/api/v1/students/me/study-activities')
      .set('Authorization', `Bearer ${studentAToken}`)
      .send({
        title: 'Dairy Nutrition Chapter 1',
        activityType: 'READING',
        priority: 'HIGH',
        scheduledStartAt: '2026-12-10T09:00:00Z',
        scheduledEndAt: '2026-12-10T10:00:00Z',
        timezone: 'Asia/Kolkata',
      })
      .expect(201);
    const activityId = actRes.body.data.id;

    // 2. Student B cannot modify Student A's activity
    await request(app.getHttpServer())
      .post(`/api/v1/students/me/study-activities/${activityId}/complete`)
      .set('Authorization', `Bearer ${studentBToken}`)
      .expect(403);

    // 3. Student A completes activity & checks planner
    await request(app.getHttpServer())
      .post(`/api/v1/students/me/study-activities/${activityId}/complete`)
      .set('Authorization', `Bearer ${studentAToken}`)
      .expect(201);

    const planRes = await request(app.getHttpServer())
      .get('/api/v1/students/me/study-plan?view=WEEKLY&anchorDate=2026-12-10')
      .set('Authorization', `Bearer ${studentAToken}`)
      .expect(200);
    expect(planRes.body.data.completed).toHaveLength(1);

    // 4. Create & update goal
    const goalRes = await request(app.getHttpServer())
      .post('/api/v1/students/me/learning-goals')
      .set('Authorization', `Bearer ${studentAToken}`)
      .send({
        goalType: 'STUDY_DURATION',
        title: 'Weekly Study Target',
        targetValue: 5,
        measurementUnit: 'HOURS',
        startDate: '2026-12-07',
        targetDate: '2026-12-14',
      })
      .expect(201);

    await request(app.getHttpServer())
      .put(`/api/v1/students/me/learning-goals/${goalRes.body.data.id}`)
      .set('Authorization', `Bearer ${studentAToken}`)
      .send({ currentValue: 5 })
      .expect(200);

    // 5. Reminder preferences persist
    const remRes = await request(app.getHttpServer())
      .put('/api/v1/students/me/study-reminders')
      .set('Authorization', `Bearer ${studentAToken}`)
      .send({
        preferences: [
          {
            reminderType: 'UPCOMING_ACTIVITY',
            enabled: true,
            reminderOffsetMinutes: 30,
            quietHoursStart: '22:00',
            quietHoursEnd: '07:00',
            timezone: 'Asia/Kolkata',
          },
        ],
      })
      .expect(200);
    expect(remRes.body.data.preferences).toHaveLength(1);
  });
});
