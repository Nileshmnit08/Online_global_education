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
import { AdminCalendarController } from '../admin-calendar.controller';
import { CalendarController } from '../calendar.controller';
import { CALENDAR_REPOSITORY } from '../calendar.interfaces';
import { CalendarService } from '../calendar.service';
import { InMemoryCalendarRepository } from './in-memory-calendar.repository';

describe('EDU-015: Academic Calendar API Integration & Security Tests', () => {
  let app: INestApplication;
  let adminToken: string;
  let studentToken: string;

  beforeAll(async () => {
    const identityRepo = new InMemoryIdentityRepository();
    const authzRepo = new InMemoryAuthorizationRepository();
    const calendarRepo = new InMemoryCalendarRepository();

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [() => ({ JWT_ACCESS_SECRET: 'edu015-int-access-secret-min-32-chars' })],
        }),
        ThrottlerModule.forRoot([{ ttl: 60000, limit: 100 }]),
        PassportModule,
        JwtModule.register({}),
      ],
      controllers: [CalendarController, AdminCalendarController],
      providers: [
        JwtStrategy,
        JwtAuthGuard,
        RolesGuard,
        PermissionService,
        ResourcePolicyEvaluator,
        PermissionGuard,
        PolicyGuard,
        CalendarService,
        { provide: IDENTITY_REPOSITORY, useValue: identityRepo },
        { provide: AUTHORIZATION_REPOSITORY, useValue: authzRepo },
        { provide: CALENDAR_REPOSITORY, useValue: calendarRepo },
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

    const admin = await identityRepo.createUserWithRoles({
      email: 'cal.admin@example.com',
      normalizedEmail: 'cal.admin@example.com',
      mobileNumber: null,
      normalizedMobile: null,
      passwordHash: 'hash',
      roleCodes: ['SUPER_ADMIN'],
    });
    const admSess = await identityRepo.createSession({
      userId: admin.id,
      refreshTokenHash: 'h1',
      deviceId: null,
      ipAddress: '127.0.0.1',
      expiresAt: new Date(Date.now() + 60000),
    });
    adminToken = await jwtService.signAsync(
      { sub: admin.id, sid: admSess.id, roles: ['SUPER_ADMIN'], type: 'access' },
      { secret: 'edu015-int-access-secret-min-32-chars', expiresIn: 900 },
    );

    const stu = await identityRepo.createUserWithRoles({
      email: 'cal.stu@example.com',
      normalizedEmail: 'cal.stu@example.com',
      mobileNumber: null,
      normalizedMobile: null,
      passwordHash: 'hash',
      roleCodes: ['STUDENT'],
    });
    const stuSess = await identityRepo.createSession({
      userId: stu.id,
      refreshTokenHash: 'h2',
      deviceId: null,
      ipAddress: '127.0.0.1',
      expiresAt: new Date(Date.now() + 60000),
    });
    studentToken = await jwtService.signAsync(
      { sub: stu.id, sid: stuSess.id, roles: ['STUDENT'], type: 'access' },
      { secret: 'edu015-int-access-secret-min-32-chars', expiresIn: 900 },
    );
  });

  afterAll(async () => {
    await app.close();
  });

  it('creates calendar/year/terms/events/holidays, hides private events from public, and enforces publish RBAC', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/admin/academic/calendars')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        calendarCode: 'UNAUTH',
        calendarName: 'Unauth',
        timezone: 'UTC',
        calendarType: 'SCHOOL',
      })
      .expect(403);

    const cal = await request(app.getHttpServer())
      .post('/api/v1/admin/academic/calendars')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        calendarCode: 'INTL_2027',
        calendarName: 'International School Calendar',
        timezone: 'Europe/London',
        calendarType: 'SCHOOL',
      })
      .expect(201);

    const calId = cal.body.data.id;

    const yr = await request(app.getHttpServer())
      .post(`/api/v1/admin/academic/calendars/${calId}/years`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        yearName: '2027-2028',
        startDate: '2027-09-01',
        endDate: '2028-08-31',
        isCurrent: true,
      })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/admin/academic/years/${yr.body.data.id}/terms`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        termName: 'Semester 1',
        termType: 'SEMESTER',
        startDate: '2027-09-01',
        endDate: '2028-01-31',
      })
      .expect(201);

    // Public event + Private event
    await request(app.getHttpServer())
      .post('/api/v1/admin/academic/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        calendarId: calId,
        eventName: 'Winter Break',
        eventType: 'HOLIDAY',
        startDatetime: '2027-12-20T00:00:00.000Z',
        endDatetime: '2028-01-03T23:59:59.000Z',
        isAllDay: true,
        visibility: 'PUBLIC',
      })
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/v1/admin/academic/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        calendarId: calId,
        eventName: 'Internal Faculty Review',
        eventType: 'EVENT',
        startDatetime: '2027-11-10T10:00:00.000Z',
        endDatetime: '2027-11-10T12:00:00.000Z',
        visibility: 'PRIVATE',
      })
      .expect(201);

    // Public events endpoint must only expose PUBLIC events
    const pubEvents = await request(app.getHttpServer())
      .get('/api/v1/academic/events')
      .expect(200);
    expect(pubEvents.body.data.items).toHaveLength(1);
    expect(pubEvents.body.data.items[0].eventName).toBe('Winter Break');

    await request(app.getHttpServer())
      .post('/api/v1/admin/academic/holidays')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        countryId: randomUUID(),
        holidayName: 'New Year',
        holidayDate: '2028-01-01',
        holidayType: 'PUBLIC',
      })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/admin/academic/calendars/${calId}/publish`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ changeSummary: 'Initial publish' })
      .expect(201);

    const overview = await request(app.getHttpServer())
      .get('/api/v1/academic/calendar/overview')
      .expect(200);
    expect(overview.body.data.calendars).toHaveLength(1);
  });
});
