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
import { InMemoryTutorAvailabilityRepository } from '../../availability/tests/in-memory-tutor-availability.repository';
import { TUTOR_AVAILABILITY_REPOSITORY } from '../../availability/tutor-availability.interfaces';
import { TutorAvailabilityService } from '../../availability/tutor-availability.service';
import { TUTORS_REPOSITORY } from '../../interfaces/tutors.interfaces';
import { InMemoryTutorServicesRepository } from '../../services/tests/in-memory-tutor-services.repository';
import { TUTOR_SERVICES_REPOSITORY } from '../../services/tutor-services.interfaces';
import { InMemoryTutorsRepository } from '../../tests/in-memory-tutors.repository';
import {
  AdminTutorPublicationsController,
  PublicTutorDiscoveryController,
  StudentFavouriteTutorsController,
  TutorPublicProfileController,
} from '../tutor-discovery.controller';
import { TUTOR_DISCOVERY_REPOSITORY } from '../tutor-discovery.interfaces';
import { TutorDiscoveryService } from '../tutor-discovery.service';
import { InMemoryTutorDiscoveryRepository } from './in-memory-tutor-discovery.repository';

describe('EDU-028: Public Tutor Discovery & Publication API Integration Tests', () => {
  let app: INestApplication;
  let tutorToken: string;
  let adminToken: string;
  let studentToken: string;
  let tutorId: string;

  beforeAll(async () => {
    const identityRepo = new InMemoryIdentityRepository();
    const authzRepo = new InMemoryAuthorizationRepository();
    const tutorsRepo = new InMemoryTutorsRepository();
    const availRepo = new InMemoryTutorAvailabilityRepository();
    const servicesRepo = new InMemoryTutorServicesRepository();
    const discoveryRepo = new InMemoryTutorDiscoveryRepository();

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [() => ({ JWT_ACCESS_SECRET: 'edu028-int-access-secret-min-32-chars' })],
        }),
        ThrottlerModule.forRoot([{ ttl: 60000, limit: 100 }]),
        PassportModule,
        JwtModule.register({}),
      ],
      controllers: [
        PublicTutorDiscoveryController,
        StudentFavouriteTutorsController,
        TutorPublicProfileController,
        AdminTutorPublicationsController,
      ],
      providers: [
        TutorDiscoveryService,
        TutorAvailabilityService,
        JwtStrategy,
        PermissionService,
        ResourcePolicyEvaluator,
        { provide: IDENTITY_REPOSITORY, useValue: identityRepo },
        { provide: AUTHORIZATION_REPOSITORY, useValue: authzRepo },
        { provide: TUTORS_REPOSITORY, useValue: tutorsRepo },
        { provide: TUTOR_AVAILABILITY_REPOSITORY, useValue: availRepo },
        { provide: TUTOR_SERVICES_REPOSITORY, useValue: servicesRepo },
        { provide: TUTOR_DISCOVERY_REPOSITORY, useValue: discoveryRepo },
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

    const tut = await identityRepo.createUserWithRoles({
      email: 'edu028.tut@example.com',
      normalizedEmail: 'edu028.tut@example.com',
      mobileNumber: null,
      normalizedMobile: null,
      passwordHash: 'hash',
      roleCodes: ['TUTOR'],
    });
    const profile = await tutorsRepo.upsertProfile(tut.id, {
      verificationStatus: 'APPROVED',
      professionalDisplayName: 'Prof. Kabir',
      headline: 'Physics & Calculus Mentor',
      experienceYears: 12,
    });
    tutorId = profile.id;

    const svc = await servicesRepo.createService({
      tutorId,
      serviceTitle: 'Calculus Mastery',
      serviceDescription: null,
      serviceType: 'ONE_TO_ONE',
      teachingFormat: 'LIVE_ONLINE',
      academicPathwayId: randomUUID(),
      subjectId: randomUUID(),
      courseId: null,
      educationLevelId: null,
      serviceStatus: 'ACTIVE',
      publicationStatus: 'APPROVED',
    });
    await servicesRepo.createPricingVersion({
      serviceId: svc.id,
      pricingModel: 'PER_SESSION',
      amountMinor: 75000,
      currencyCode: 'INR',
      pricePerStudentMinor: null,
      effectiveFrom: new Date(),
      effectiveUntil: null,
      pricingStatus: 'ACTIVE',
    });

    const adm = await identityRepo.createUserWithRoles({
      email: 'edu028.adm@example.com',
      normalizedEmail: 'edu028.adm@example.com',
      mobileNumber: null,
      normalizedMobile: null,
      passwordHash: 'hash',
      roleCodes: ['PLATFORM_ADMIN'],
    });
    const stu = await identityRepo.createUserWithRoles({
      email: 'edu028.stu@example.com',
      normalizedEmail: 'edu028.stu@example.com',
      mobileNumber: null,
      normalizedMobile: null,
      passwordHash: 'hash',
      roleCodes: ['STUDENT'],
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
        { secret: 'edu028-int-access-secret-min-32-chars', expiresIn: 900 },
      );
    };

    tutorToken = await sign(tut.id, ['TUTOR']);
    adminToken = await sign(adm.id, ['PLATFORM_ADMIN']);
    studentToken = await sign(stu.id, ['STUDENT']);
  });

  afterAll(async () => {
    await app.close();
  });

  it('publishes profile via admin review, serves public search & profile, and supports student favourites', async () => {
    await request(app.getHttpServer())
      .put('/api/v1/tutors/me/public-profile')
      .set('Authorization', `Bearer ${tutorToken}`)
      .send({ publicDisplayName: 'Prof. Kabir', seoSlug: 'prof-kabir-physics' })
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/v1/tutors/me/public-profile/submit')
      .set('Authorization', `Bearer ${tutorToken}`)
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/admin/tutor-publications/${tutorId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reviewNotes: 'Approved' })
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/v1/tutors/me/public-profile/publish')
      .set('Authorization', `Bearer ${tutorToken}`)
      .expect(201);

    const searchRes = await request(app.getHttpServer())
      .get('/api/v1/discovery/tutors/search?q=Kabir')
      .expect(200);
    expect(searchRes.body.data.tutors).toHaveLength(1);

    const profileRes = await request(app.getHttpServer())
      .get('/api/v1/discovery/tutors/prof-kabir-physics')
      .expect(200);
    expect(profileRes.body.data.displayName).toBe('Prof. Kabir');

    await request(app.getHttpServer())
      .post(`/api/v1/students/me/favourite-tutors/${tutorId}`)
      .set('Authorization', `Bearer ${studentToken}`)
      .expect(201);

    const favsRes = await request(app.getHttpServer())
      .get('/api/v1/students/me/favourite-tutors')
      .set('Authorization', `Bearer ${studentToken}`)
      .expect(200);
    expect(favsRes.body.data.favourites).toHaveLength(1);
  });
});
