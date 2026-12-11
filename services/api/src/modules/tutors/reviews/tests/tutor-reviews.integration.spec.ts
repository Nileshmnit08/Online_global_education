import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { randomUUID } from 'crypto';
import request = require('supertest');
import { GlobalExceptionFilter } from '../../../../common/filters/global-exception.filter';
import { ResponseEnvelopeInterceptor } from '../../../../common/interceptors/response-envelope.interceptor';
import { AUTHORIZATION_REPOSITORY } from '../../../authorization/interfaces/authorization.interfaces';
import { PermissionGuard } from '../../../authorization/permission.guard';
import { PermissionService } from '../../../authorization/permission.service';
import { PolicyGuard } from '../../../authorization/policy.guard';
import { ResourcePolicyEvaluator } from '../../../authorization/policies/resource-policy.evaluator';
import { InMemoryAuthorizationRepository } from '../../../authorization/tests/in-memory-authorization.repository';
import { JwtAuthGuard } from '../../../identity/guards/jwt-auth.guard';
import { RolesGuard } from '../../../identity/guards/roles.guard';
import { IDENTITY_REPOSITORY } from '../../../identity/interfaces/identity.interfaces';
import { JwtStrategy } from '../../../identity/strategies/jwt.strategy';
import { InMemoryIdentityRepository } from '../../../identity/tests/in-memory-identity.repository';
import { PARENTS_REPOSITORY } from '../../../parents/interfaces/parents.interfaces';
import { InMemoryParentsRepository } from '../../../parents/tests/in-memory-parents.repository';
import { TUTORS_REPOSITORY } from '../../interfaces/tutors.interfaces';
import { InMemoryTutorsRepository } from '../../tests/in-memory-tutors.repository';
import { TutorReputationService } from '../tutor-reputation.service';
import {
  AdminTutorReviewsController,
  ParentTutorReviewsController,
  PublicTutorReviewsController,
  StudentTutorReviewsController,
  TutorReviewsMeController,
} from '../tutor-reviews.controller';
import { TUTOR_REVIEWS_REPOSITORY } from '../tutor-reviews.interfaces';
import { TutorReviewsService } from '../tutor-reviews.service';
import { InMemoryTutorReviewsRepository } from './in-memory-tutor-reviews.repository';

describe('EDU-030: Tutor Reviews, Moderation & Reputation API Integration Tests', () => {
  let app: INestApplication;
  let reviewsService: TutorReviewsService;
  let studentToken: string;
  let tutorToken: string;
  let adminToken: string;
  let tutorId: string;
  let studentId: string;

  beforeAll(async () => {
    const identityRepo = new InMemoryIdentityRepository();
    const authzRepo = new InMemoryAuthorizationRepository();
    const tutorsRepo = new InMemoryTutorsRepository();
    const parentsRepo = new InMemoryParentsRepository();
    const reviewsRepo = new InMemoryTutorReviewsRepository();

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [() => ({ JWT_ACCESS_SECRET: 'edu030-int-access-secret-min-32-chars' })],
        }),
        ThrottlerModule.forRoot([{ ttl: 60000, limit: 100 }]),
        PassportModule,
        JwtModule.register({}),
      ],
      controllers: [
        StudentTutorReviewsController,
        ParentTutorReviewsController,
        TutorReviewsMeController,
        PublicTutorReviewsController,
        AdminTutorReviewsController,
      ],
      providers: [
        TutorReviewsService,
        TutorReputationService,
        JwtStrategy,
        PermissionService,
        ResourcePolicyEvaluator,
        { provide: IDENTITY_REPOSITORY, useValue: identityRepo },
        { provide: AUTHORIZATION_REPOSITORY, useValue: authzRepo },
        { provide: PARENTS_REPOSITORY, useValue: parentsRepo },
        { provide: TUTORS_REPOSITORY, useValue: tutorsRepo },
        { provide: TUTOR_REVIEWS_REPOSITORY, useValue: reviewsRepo },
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

    reviewsService = moduleRef.get(TutorReviewsService);

    const tut = await identityRepo.createUserWithRoles({
      email: 'edu030.tut@example.com',
      normalizedEmail: 'edu030.tut@example.com',
      mobileNumber: null,
      normalizedMobile: null,
      passwordHash: 'hash',
      roleCodes: ['TUTOR'],
    });
    const profile = await tutorsRepo.upsertProfile(tut.id, {
      verificationStatus: 'APPROVED',
      professionalDisplayName: 'Dr. Nair',
    });
    tutorId = profile.id;

    const stu = await identityRepo.createUserWithRoles({
      email: 'edu030.stu@example.com',
      normalizedEmail: 'edu030.stu@example.com',
      mobileNumber: null,
      normalizedMobile: null,
      passwordHash: 'hash',
      roleCodes: ['STUDENT'],
    });
    studentId = stu.id;

    const adm = await identityRepo.createUserWithRoles({
      email: 'edu030.adm@example.com',
      normalizedEmail: 'edu030.adm@example.com',
      mobileNumber: null,
      normalizedMobile: null,
      passwordHash: 'hash',
      roleCodes: ['PLATFORM_ADMIN'],
    });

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
        { secret: 'edu030-int-access-secret-min-32-chars', expiresIn: 900 },
      );
    };

    tutorToken = await sign(tut.id, ['TUTOR']);
    studentToken = await sign(stu.id, ['STUDENT']);
    adminToken = await sign(adm.id, ['PLATFORM_ADMIN']);
  });

  afterAll(async () => {
    await app.close();
  });

  it('runs student review submission, admin moderation, tutor response, and public rating summary', async () => {
    const ent = await reviewsService.issueCompletedSessionEntitlement({
      tutorId,
      studentId,
      completedSessionId: randomUUID(),
      eligibleReviewerUserId: studentId,
      reviewSource: 'ONE_TO_ONE_LESSON',
    });

    const eligRes = await request(app.getHttpServer())
      .get('/api/v1/students/me/review-eligibility')
      .set('Authorization', `Bearer ${studentToken}`)
      .expect(200);
    expect(eligRes.body.data.entitlements).toHaveLength(1);

    const revRes = await request(app.getHttpServer())
      .post('/api/v1/students/me/tutor-reviews')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        entitlementId: ent.id,
        overallRating: 5,
        reviewTitle: 'Excellent session',
        reviewText: 'Cleared all my doubts',
      })
      .expect(201);
    const reviewId = revRes.body.data.id;

    // Tutor cannot publish their own review via admin endpoint
    await request(app.getHttpServer())
      .post(`/api/v1/admin/tutor-reviews/${reviewId}/publish`)
      .set('Authorization', `Bearer ${tutorToken}`)
      .expect(403);

    // Admin publishes review
    await request(app.getHttpServer())
      .post(`/api/v1/admin/tutor-reviews/${reviewId}/publish`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(201);

    // Tutor responds
    await request(app.getHttpServer())
      .post(`/api/v1/tutors/me/reviews/${reviewId}/response`)
      .set('Authorization', `Bearer ${tutorToken}`)
      .send({ responseText: 'Thank you for your feedback!' })
      .expect(201);

    // Public rating summary reflects published review
    const summaryRes = await request(app.getHttpServer())
      .get(`/api/v1/discovery/tutors/${tutorId}/rating-summary`)
      .expect(200);
    expect(summaryRes.body.data.averageRating).toBe(5);
    expect(summaryRes.body.data.totalPublishedReviews).toBe(1);
  });
});
