import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { randomUUID } from 'crypto';
import request = require('supertest');
import { GlobalExceptionFilter } from '../../../common/filters/global-exception.filter';
import { ResponseEnvelopeInterceptor } from '../../../common/interceptors/response-envelope.interceptor';
import { AUTHORIZATION_REPOSITORY } from '../../authorization/interfaces/authorization.interfaces';
import { PermissionGuard } from '../../authorization/permission.guard';
import { PermissionService } from '../../authorization/permission.service';
import { PolicyGuard } from '../../authorization/policy.guard';
import { ResourcePolicyEvaluator } from '../../authorization/policies/resource-policy.evaluator';
import { InMemoryAuthorizationRepository } from '../../authorization/tests/in-memory-authorization.repository';
import { JwtAuthGuard } from '../../identity/guards/jwt-auth.guard';
import { RolesGuard } from '../../identity/guards/roles.guard';
import { IDENTITY_REPOSITORY } from '../../identity/interfaces/identity.interfaces';
import { JwtStrategy } from '../../identity/strategies/jwt.strategy';
import { InMemoryIdentityRepository } from '../../identity/tests/in-memory-identity.repository';
import { LEARNING_DELIVERY_REPOSITORY } from '../../learning-delivery/learning-delivery.service';
import { InMemoryLearningDeliveryRepository } from '../../learning-delivery/tests/in-memory-learning-delivery.repository';
import { LearningAnalyticsController } from '../learning-analytics.controller';
import {
  LEARNING_ANALYTICS_REPOSITORY,
  LearningAnalyticsService,
} from '../learning-analytics.service';
import { RecommendationService } from '../services/recommendation.service';
import { InMemoryLearningAnalyticsRepository } from './in-memory-learning-analytics.repository';

describe('EDU-035: LearningAnalytics API Integration & Isolation Tests', () => {
  let app: INestApplication;
  let repo: InMemoryLearningAnalyticsRepository;
  let deliveryRepo: InMemoryLearningDeliveryRepository;

  let studentToken: string;
  let parentToken: string;
  let tutorToken: string;
  let instAdminToken: string;

  let studentId: string;
  const institutionA = randomUUID();
  const institutionB = randomUUID();

  beforeAll(async () => {
    repo = new InMemoryLearningAnalyticsRepository();
    deliveryRepo = new InMemoryLearningDeliveryRepository();
    const identityRepo = new InMemoryIdentityRepository();
    const authzRepo = new InMemoryAuthorizationRepository();

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [() => ({ JWT_ACCESS_SECRET: 'edu035-int-access-secret-min-32-chars' })],
        }),
        ThrottlerModule.forRoot([{ ttl: 60000, limit: 200 }]),
        PassportModule,
        JwtModule.register({}),
      ],
      controllers: [LearningAnalyticsController],
      providers: [
        RecommendationService,
        { provide: LEARNING_ANALYTICS_REPOSITORY, useValue: repo },
        { provide: LEARNING_DELIVERY_REPOSITORY, useValue: deliveryRepo },
        LearningAnalyticsService,
        { provide: IDENTITY_REPOSITORY, useValue: identityRepo },
        { provide: AUTHORIZATION_REPOSITORY, useValue: authzRepo },
        PermissionService,
        ResourcePolicyEvaluator,
        JwtStrategy,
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

    const createUserAndSign = async (email: string, roles: string[]) => {
      const u = await identityRepo.createUserWithRoles({
        email,
        normalizedEmail: email,
        mobileNumber: null,
        normalizedMobile: null,
        passwordHash: 'hash',
        roleCodes: roles,
      });
      const sess = await identityRepo.createSession({
        userId: u.id,
        refreshTokenHash: 'h',
        deviceId: null,
        ipAddress: '127.0.0.1',
        expiresAt: new Date(Date.now() + 60000),
      });
      const jwt = moduleRef.get(JwtService);
      const token = await jwt.signAsync(
        { sub: u.id, sid: sess.id, roles, type: 'access' },
        { secret: 'edu035-int-access-secret-min-32-chars', expiresIn: 900 },
      );
      return { id: u.id, token };
    };

    const s = await createUserAndSign('edu035.student@edu.test', ['STUDENT']);
    const p = await createUserAndSign('edu035.parent@edu.test', ['PARENT']);
    const t = await createUserAndSign('edu035.tutor@edu.test', ['TUTOR']);
    const a = await createUserAndSign('edu035.instadmin@edu.test', ['INSTITUTION_ADMIN']);

    studentId = s.id;
    studentToken = s.token;
    parentToken = p.token;
    tutorToken = t.token;
    instAdminToken = a.token;

    deliveryRepo.seedParentAuthorization(p.id, studentId);
    repo.seedTutorStudents(t.id, [studentId]);
    repo.seedInstitutionStudents(institutionA, [studentId]);
    repo.seedUserInstitutions(a.id, [institutionA]);

    repo.seedStudentSource(studentId, {
      enrolledCoursesCount: 1,
      totalRequiredLessons: 4,
      completedRequiredLessons: 3,
      validatedLearningMinutes: 90,
      activeLearningDays: 3,
      lastActivityAt: new Date(),
      assignments: [
        {
          assignmentId: randomUUID(),
          subjectId: null,
          status: 'PUBLISHED',
          dueAt: new Date(),
          isSubmitted: true,
          isLate: false,
          publishedPercentage: 85,
        },
      ],
      examinations: [
        {
          examinationId: randomUUID(),
          attemptId: randomUUID(),
          subjectId: null,
          assessmentType: 'FORMAL_EXAM',
          percentage: 88,
          passStatus: 'PASS',
          submittedAt: new Date(),
        },
      ],
      subjectBreakdown: [],
      topicAssessments: [],
    });
  });

  afterAll(async () => {
    if (app) await app.close();
  });

  it('serves student, parent, tutor, and institution analytics while enforcing role & tenant boundaries', async () => {
    const stuRes = await request(app.getHttpServer())
      .get('/api/v1/analytics/students/me/overview')
      .set('Authorization', `Bearer ${studentToken}`)
      .expect(200);
    expect(stuRes.body.data.courseCompletionPercentage).toBe(75);

    await request(app.getHttpServer())
      .get(`/api/v1/analytics/parents/me/children/${studentId}/overview`)
      .set('Authorization', `Bearer ${parentToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .get(`/api/v1/analytics/tutors/me/students/${studentId}`)
      .set('Authorization', `Bearer ${tutorToken}`)
      .expect(200);

    // Student cannot trigger admin recalculation (403)
    await request(app.getHttpServer())
      .post('/api/v1/analytics/recalculate')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ scopeType: 'STUDENT', scopeId: studentId })
      .expect(403);

    // Institution Admin can view own institution & recalculate, but is blocked from institutionB
    await request(app.getHttpServer())
      .get(`/api/v1/analytics/admin/institutions/${institutionA}/overview`)
      .set('Authorization', `Bearer ${instAdminToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .get(`/api/v1/analytics/admin/institutions/${institutionB}/overview`)
      .set('Authorization', `Bearer ${instAdminToken}`)
      .expect(403);

    const recalcRes = await request(app.getHttpServer())
      .post('/api/v1/analytics/recalculate')
      .set('Authorization', `Bearer ${instAdminToken}`)
      .send({ scopeType: 'INSTITUTION', scopeId: institutionA })
      .expect(201);
    expect(recalcRes.body.data.calculationStatus).toBe('COMPLETED');
  });
});
