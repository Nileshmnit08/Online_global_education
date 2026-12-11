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
import { LEARNING_CONTENT_REPOSITORY } from '../../learning-content/learning-content.service';
import { PrivateObjectStorageAdapter } from '../../learning-content/storage/private-object-storage.adapter';
import { InMemoryLearningContentRepository } from '../../learning-content/tests/in-memory-learning-content.repository';
import { DefaultVideoProviderAdapter } from '../adapters/default-video-provider.adapter';
import { LearningDeliveryController } from '../learning-delivery.controller';
import {
  LEARNING_DELIVERY_REPOSITORY,
  LearningDeliveryService,
} from '../learning-delivery.service';
import { InMemoryLearningDeliveryRepository } from './in-memory-learning-delivery.repository';

describe('EDU-032: LearningDelivery API Integration & Security Tests', () => {
  let app: INestApplication;
  let contentRepo: InMemoryLearningContentRepository;
  let deliveryRepo: InMemoryLearningDeliveryRepository;

  let studentToken: string;
  let outsiderToken: string;
  let parentToken: string;
  let tutorToken: string;

  let studentId: string;
  let courseId: string;
  let lessonId: string;

  beforeAll(async () => {
    contentRepo = new InMemoryLearningContentRepository();
    deliveryRepo = new InMemoryLearningDeliveryRepository();
    const identityRepo = new InMemoryIdentityRepository();
    const authzRepo = new InMemoryAuthorizationRepository();

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [() => ({ JWT_ACCESS_SECRET: 'edu032-int-access-secret-min-32-chars' })],
        }),
        ThrottlerModule.forRoot([{ ttl: 60000, limit: 200 }]),
        PassportModule,
        JwtModule.register({}),
      ],
      controllers: [LearningDeliveryController],
      providers: [
        PrivateObjectStorageAdapter,
        DefaultVideoProviderAdapter,
        { provide: LEARNING_CONTENT_REPOSITORY, useValue: contentRepo },
        { provide: LEARNING_DELIVERY_REPOSITORY, useValue: deliveryRepo },
        LearningDeliveryService,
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
        { secret: 'edu032-int-access-secret-min-32-chars', expiresIn: 900 },
      );
      return { id: u.id, token };
    };

    const s = await createUserAndSign('edu032.student@edu.test', ['STUDENT']);
    const o = await createUserAndSign('edu032.outsider@edu.test', ['STUDENT']);
    const p = await createUserAndSign('edu032.parent@edu.test', ['PARENT']);
    const t = await createUserAndSign('edu032.tutor@edu.test', ['TUTOR']);

    studentId = s.id;
    studentToken = s.token;
    outsiderToken = o.token;
    parentToken = p.token;
    tutorToken = t.token;

    const course = contentRepo.seedCourse({
      courseName: 'Veterinary Anatomy Foundations',
      status: 'PUBLISHED',
    });
    courseId = course.id;
    contentRepo.seedEnrolment(studentId, courseId);
    deliveryRepo.seedEnrolment(studentId, courseId);
    contentRepo.seedTutorAssignment(t.id, courseId);
    deliveryRepo.seedParentAuthorization(p.id, studentId);

    const version = await contentRepo.createCourseVersion({
      courseId,
      versionNumber: 1,
      status: 'PUBLISHED',
      createdBy: t.id,
    });
    const mod = await contentRepo.createModule({
      courseId,
      courseVersionId: version.id,
      title: 'Digestive System',
      sequenceNumber: 1,
      estimatedDurationMinutes: 30,
      status: 'PUBLISHED',
      createdBy: t.id,
    });
    const lesson = await contentRepo.createLesson({
      moduleId: mod.id,
      title: 'Rumen Structure & Function',
      lessonType: 'TEXT',
      sequenceNumber: 1,
      durationMinutes: 15,
      isPreview: false,
      isMandatory: true,
      learningObjectives: ['Identify rumen compartments'],
      status: 'PUBLISHED',
      createdBy: t.id,
    });
    lessonId = lesson.id;
  });

  afterAll(async () => {
    if (app) await app.close();
  });

  it('delivers enrolled course, tracks lesson start/heartbeat/complete, supports Continue Learning & offline sync', async () => {
    const listRes = await request(app.getHttpServer())
      .get('/api/v1/learning/courses')
      .set('Authorization', `Bearer ${studentToken}`)
      .expect(200);
    expect(listRes.body.data).toHaveLength(1);

    await request(app.getHttpServer())
      .post(`/api/v1/learning/lessons/${lessonId}/start`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ deviceId: 'web-chrome', eventId: 'int-start-1' })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/learning/lessons/${lessonId}/heartbeat`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        eventId: 'int-hb-1',
        deviceId: 'web-chrome',
        occurredAt: new Date().toISOString(),
        progressPercentage: 85,
      })
      .expect(201);

    const contRes = await request(app.getHttpServer())
      .get(`/api/v1/learning/courses/${courseId}/continue`)
      .set('Authorization', `Bearer ${studentToken}`)
      .expect(200);
    expect(contRes.body.data.resumeLesson.id).toBe(lessonId);

    const completeRes = await request(app.getHttpServer())
      .post(`/api/v1/learning/lessons/${lessonId}/complete`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        eventId: 'int-done-1',
        deviceId: 'web-chrome',
        occurredAt: new Date().toISOString(),
        confirmedCompletion: true,
      })
      .expect(201);
    expect(completeRes.body.data.courseProgress.progressPercentage).toBe(100);
    expect(completeRes.body.data.courseProgress.courseStatus).toBe('COMPLETED');

    // Authorized parent & tutor views succeed
    await request(app.getHttpServer())
      .get(`/api/v1/learning/parent/students/${studentId}/progress`)
      .set('Authorization', `Bearer ${parentToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .get(`/api/v1/learning/tutor/courses/${courseId}/progress`)
      .set('Authorization', `Bearer ${tutorToken}`)
      .expect(200);
  });

  it('blocks unenrolled students and unauthorized parents from learning delivery & progress APIs', async () => {
    await request(app.getHttpServer())
      .get(`/api/v1/learning/courses/${courseId}/outline`)
      .set('Authorization', `Bearer ${outsiderToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get(`/api/v1/learning/lessons/${lessonId}`)
      .set('Authorization', `Bearer ${outsiderToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get(`/api/v1/learning/parent/students/${randomUUID()}/progress`)
      .set('Authorization', `Bearer ${parentToken}`)
      .expect(403);
  });
});
