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
import { JwtAuthGuard } from '../../../identity/guards/jwt-auth.guard';
import { RolesGuard } from '../../../identity/guards/roles.guard';
import { IDENTITY_REPOSITORY } from '../../../identity/interfaces/identity.interfaces';
import { JwtStrategy } from '../../../identity/strategies/jwt.strategy';
import { InMemoryIdentityRepository } from '../../../identity/tests/in-memory-identity.repository';
import { TUTORS_REPOSITORY } from '../../interfaces/tutors.interfaces';
import { InMemoryTutorsRepository } from '../../tests/in-memory-tutors.repository';
import {
  AdminTutorAvailabilityController,
  TutorAvailabilityController,
} from '../tutor-availability.controller';
import { TUTOR_AVAILABILITY_REPOSITORY } from '../tutor-availability.interfaces';
import { TutorAvailabilityService } from '../tutor-availability.service';
import { InMemoryTutorAvailabilityRepository } from './in-memory-tutor-availability.repository';

describe('EDU-026: Tutor Availability, Leave & Scheduling API Integration Tests', () => {
  let app: INestApplication;
  let tutorToken: string;
  let adminToken: string;

  beforeAll(async () => {
    const identityRepo = new InMemoryIdentityRepository();
    const authzRepo = new InMemoryAuthorizationRepository();
    const tutorsRepo = new InMemoryTutorsRepository();
    const availRepo = new InMemoryTutorAvailabilityRepository();

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [() => ({ JWT_ACCESS_SECRET: 'edu026-int-access-secret-min-32-chars' })],
        }),
        ThrottlerModule.forRoot([{ ttl: 60000, limit: 100 }]),
        PassportModule,
        JwtModule.register({}),
      ],
      controllers: [TutorAvailabilityController, AdminTutorAvailabilityController],
      providers: [
        TutorAvailabilityService,
        JwtStrategy,
        PermissionService,
        ResourcePolicyEvaluator,
        { provide: IDENTITY_REPOSITORY, useValue: identityRepo },
        { provide: AUTHORIZATION_REPOSITORY, useValue: authzRepo },
        { provide: TUTORS_REPOSITORY, useValue: tutorsRepo },
        { provide: TUTOR_AVAILABILITY_REPOSITORY, useValue: availRepo },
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
      email: 'edu026.tut@example.com',
      normalizedEmail: 'edu026.tut@example.com',
      mobileNumber: null,
      normalizedMobile: null,
      passwordHash: 'hash',
      roleCodes: ['TUTOR'],
    });
    await tutorsRepo.upsertProfile(tut.id, {
      verificationStatus: 'APPROVED',
      professionalDisplayName: 'Dr. Kavita',
    });

    const adm = await identityRepo.createUserWithRoles({
      email: 'edu026.adm@example.com',
      normalizedEmail: 'edu026.adm@example.com',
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
        { secret: 'edu026-int-access-secret-min-32-chars', expiresIn: 900 },
      );
    };

    tutorToken = await sign(tut.id, ['TUTOR']);
    adminToken = await sign(adm.id, ['PLATFORM_ADMIN']);
  });

  afterAll(async () => {
    await app.close();
  });

  it('creates recurring schedule, updates preferences, and handles leave approval end to end', async () => {
    await request(app.getHttpServer())
      .put('/api/v1/tutors/me/scheduling-preferences')
      .set('Authorization', `Bearer ${tutorToken}`)
      .send({
        minimumNoticeMinutes: 60,
        maximumBookingDays: 30,
        bufferMinutes: 15,
        timezone: 'Asia/Kolkata',
        sessionDurations: [
          { durationMinutes: 45, isEnabled: true },
          { durationMinutes: 60, isEnabled: true },
        ],
      })
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/v1/tutors/me/availability/rules')
      .set('Authorization', `Bearer ${tutorToken}`)
      .send({
        ruleName: 'IST Weekday Mornings',
        effectiveFrom: '2026-12-01',
        effectiveUntil: '2026-12-31',
        timezone: 'Asia/Kolkata',
        windows: [{ weekday: 1, startTime: '10:00', endTime: '14:00' }],
      })
      .expect(201);

    const slotsRes = await request(app.getHttpServer())
      .get('/api/v1/tutors/me/availability/slots?fromDate=2026-12-14&toDate=2026-12-15&viewerTimezone=UTC')
      .set('Authorization', `Bearer ${tutorToken}`)
      .expect(200);
    expect(slotsRes.body.data.slots).toHaveLength(1);
    expect(slotsRes.body.data.slots[0].startAtUtc).toBe('2026-12-14T04:30:00.000Z');

    const leaveRes = await request(app.getHttpServer())
      .post('/api/v1/tutors/me/leave-requests')
      .set('Authorization', `Bearer ${tutorToken}`)
      .send({ startDate: '2026-12-14', endDate: '2026-12-14', leaveReason: 'Conference' })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/admin/tutors/leave-requests/${leaveRes.body.data.id}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reviewNotes: 'Approved' })
      .expect(201);

    const afterLeave = await request(app.getHttpServer())
      .get('/api/v1/tutors/me/availability/slots?fromDate=2026-12-14&toDate=2026-12-15')
      .set('Authorization', `Bearer ${tutorToken}`)
      .expect(200);
    expect(afterLeave.body.data.slots).toHaveLength(0);
  });
});
