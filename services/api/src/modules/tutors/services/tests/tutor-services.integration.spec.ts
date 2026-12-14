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
import { TUTORS_REPOSITORY } from '../../interfaces/tutors.interfaces';
import { InMemoryTutorsRepository } from '../../tests/in-memory-tutors.repository';
import { TutorServicePricingService } from '../tutor-service-pricing.service';
import {
  AdminTutorServicesController,
  TutorServicesController,
} from '../tutor-services.controller';
import { TUTOR_SERVICES_REPOSITORY } from '../tutor-services.interfaces';
import { TutorServicesService } from '../tutor-services.service';
import { InMemoryTutorServicesRepository } from './in-memory-tutor-services.repository';

describe('EDU-027: Tutor Services & Pricing API Integration Tests', () => {
  let app: INestApplication;
  let tutorToken: string;
  let adminToken: string;
  let studentToken: string;
  const pathwayId = randomUUID();
  const subjectId = randomUUID();

  beforeAll(async () => {
    const identityRepo = new InMemoryIdentityRepository();
    const authzRepo = new InMemoryAuthorizationRepository();
    const tutorsRepo = new InMemoryTutorsRepository();
    const availRepo = new InMemoryTutorAvailabilityRepository();
    const servicesRepo = new InMemoryTutorServicesRepository();

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [() => ({ JWT_ACCESS_SECRET: 'edu027-int-access-secret-min-32-chars' })],
        }),
        ThrottlerModule.forRoot([{ ttl: 60000, limit: 100 }]),
        PassportModule,
        JwtModule.register({}),
      ],
      controllers: [TutorServicesController, AdminTutorServicesController],
      providers: [
        TutorServicesService,
        TutorServicePricingService,
        JwtStrategy,
        PermissionService,
        ResourcePolicyEvaluator,
        { provide: IDENTITY_REPOSITORY, useValue: identityRepo },
        { provide: AUTHORIZATION_REPOSITORY, useValue: authzRepo },
        { provide: TUTORS_REPOSITORY, useValue: tutorsRepo },
        { provide: TUTOR_AVAILABILITY_REPOSITORY, useValue: availRepo },
        { provide: TUTOR_SERVICES_REPOSITORY, useValue: servicesRepo },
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
      email: 'edu027.tut@example.com',
      normalizedEmail: 'edu027.tut@example.com',
      mobileNumber: null,
      normalizedMobile: null,
      passwordHash: 'hash',
      roleCodes: ['TUTOR'],
    });
    const profile = await tutorsRepo.upsertProfile(tut.id, {
      verificationStatus: 'APPROVED',
      professionalDisplayName: 'Dr. Nair',
    });
    await tutorsRepo.createExpertise({
      tutorId: profile.id,
      educationPathwayId: pathwayId,
      subjectId,
      courseId: null,
      educationLevelId: null,
      expertiseDescription: null,
      experienceYears: 5,
    });

    const adm = await identityRepo.createUserWithRoles({
      email: 'edu027.adm@example.com',
      normalizedEmail: 'edu027.adm@example.com',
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
        { secret: 'edu027-int-access-secret-min-32-chars', expiresIn: 900 },
      );
    };

    tutorToken = await sign(tut.id, ['TUTOR']);
    adminToken = await sign(adm.id, ['PLATFORM_ADMIN']);
    studentToken = await sign(adm.id, ['STUDENT']);
  });

  afterAll(async () => {
    await app.close();
  });

  it('lets only tutors use the tutor service routes', async () => {
    const id = randomUUID();
    const routes: ['get' | 'post' | 'put' | 'delete', string][] = [
      ['get', ''], ['post', ''], ['get', `/${id}`], ['put', `/${id}`], ['delete', `/${id}`], ['post', `/${id}/publish`],
      ['post', `/${id}/activate`], ['post', `/${id}/deactivate`], ['post', `/${id}/pricing`],
    ];
    for (const [method, path] of routes) {
      const url = `/api/v1/tutors/me/services${path}`;
      expect((await request(app.getHttpServer())[method](url)).status).toBe(401);
      expect((await request(app.getHttpServer())[method](url).set('Authorization', `Bearer ${studentToken}`)).status).toBe(403);
    }
  });

  it('creates service, configures pricing & durations, publishes, and approves via admin', async () => {
    const createRes = await request(app.getHttpServer())
      .post('/api/v1/tutors/me/services')
      .set('Authorization', `Bearer ${tutorToken}`)
      .send({
        serviceTitle: 'Dairy Nutrition Workshop',
        serviceType: 'GROUP_SESSION',
        teachingFormat: 'LIVE_ONLINE',
        academicPathwayId: pathwayId,
        subjectId,
      })
      .expect(201);
    const serviceId = createRes.body.data.service.id;

    await request(app.getHttpServer())
      .put(`/api/v1/tutors/me/services/${serviceId}/capacity`)
      .set('Authorization', `Bearer ${tutorToken}`)
      .send({ minimumStudents: 2, maximumStudents: 12, recommendedStudents: 8 })
      .expect(200);

    await request(app.getHttpServer())
      .put(`/api/v1/tutors/me/services/${serviceId}/durations`)
      .set('Authorization', `Bearer ${tutorToken}`)
      .send({ durations: [{ durationMinutes: 60, isEnabled: true }] })
      .expect(200);

    await request(app.getHttpServer())
      .post(`/api/v1/tutors/me/services/${serviceId}/pricing`)
      .set('Authorization', `Bearer ${tutorToken}`)
      .send({
        pricingModel: 'PER_STUDENT',
        amountMinor: 20000,
        pricePerStudentMinor: 20000,
        currencyCode: 'INR',
      })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/tutors/me/services/${serviceId}/publish`)
      .set('Authorization', `Bearer ${tutorToken}`)
      .expect(201);

    // Tutor cannot approve own service
    await request(app.getHttpServer())
      .post(`/api/v1/admin/tutor-services/${serviceId}/approve`)
      .set('Authorization', `Bearer ${tutorToken}`)
      .send({})
      .expect(403);

    const approveRes = await request(app.getHttpServer())
      .post(`/api/v1/admin/tutor-services/${serviceId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reviewNotes: 'Approved for listing' })
      .expect(201);
    expect(approveRes.body.data.publicationStatus).toBe('APPROVED');
  });
});
