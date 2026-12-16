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
import { PrismaService } from '../../../database/prisma.service';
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
import { AdminDashboardController } from '../admin-dashboard.controller';
import { AdminDashboardService, formatBucketKey } from '../admin-dashboard.service';

function createMockPrisma() {
  return {
    user: {
      count: jest
        .fn()
        .mockResolvedValueOnce(120) // totalStudents
        .mockResolvedValueOnce(110) // activeStudents
        .mockResolvedValueOnce(25) // totalTutors
        .mockResolvedValueOnce(3), // accountIssues
      findMany: jest.fn().mockResolvedValue([
        {
          createdAt: new Date('2026-12-10T10:00:00Z'),
          userRoles: [{ role: { code: 'STUDENT' } }],
        },
        {
          createdAt: new Date('2026-12-10T15:00:00Z'),
          userRoles: [{ role: { code: 'TUTOR' } }],
        },
        {
          createdAt: new Date('2026-12-12T08:00:00Z'),
          userRoles: [{ role: { code: 'STUDENT' } }],
        },
      ]),
    },
    tutorProfile: {
      count: jest
        .fn()
        .mockResolvedValueOnce(18) // approvedTutors
        .mockResolvedValueOnce(4), // pendingTutorVerification
    },
    course: {
      groupBy: jest.fn().mockResolvedValue([
        { status: 'PUBLISHED', _count: { _all: 14 } },
        { status: 'DRAFT', _count: { _all: 6 } },
      ]),
    },
    liveClass: {
      groupBy: jest.fn().mockResolvedValue([
        { status: 'SCHEDULED', _count: { _all: 9 } },
        { status: 'COMPLETED', _count: { _all: 31 } },
        { status: 'CANCELLED', _count: { _all: 2 } },
      ]),
      count: jest.fn().mockResolvedValue(8), // upcomingClasses
    },
    studentCourseEnrolment: {
      count: jest.fn().mockResolvedValue(95),
    },
    assignmentSubmission: {
      count: jest
        .fn()
        .mockResolvedValueOnce(210) // totalSubmissions
        .mockResolvedValueOnce(17), // pendingEvaluations
    },
    assignmentEvaluation: {
      count: jest.fn().mockResolvedValue(193),
    },
    examination: {
      count: jest.fn().mockResolvedValue(12),
    },
    examinationAttempt: {
      groupBy: jest.fn().mockResolvedValue([
        { attemptStatus: 'SUBMITTED', _count: { _all: 40 } },
        { attemptStatus: 'EVALUATED', _count: { _all: 35 } },
        { attemptStatus: 'IN_PROGRESS', _count: { _all: 5 } },
      ]),
    },
    examinationResult: {
      count: jest.fn().mockResolvedValue(35),
    },
    contentPublicationReview: {
      count: jest.fn().mockResolvedValue(2),
    },
    tutorService: {
      count: jest.fn().mockResolvedValue(1),
    },
    authorizationAuditLog: {
      findMany: jest.fn().mockResolvedValue([
        {
          id: 'log-1',
          action: 'USER_ROLE_ASSIGNED',
          resourceType: 'USER_ROLE',
          createdAt: new Date('2026-12-16T12:00:00Z'),
          actorUser: { email: 'super@edu.test' },
        },
      ]),
      count: jest.fn().mockResolvedValue(1),
    },
    authenticationEvent: {
      findMany: jest.fn().mockResolvedValue([
        {
          id: 'auth-1',
          eventType: 'LOGIN_SUCCEEDED',
          createdAt: new Date('2026-12-16T11:00:00Z'),
          user: { email: 'ops@edu.test' },
        },
      ]),
      count: jest.fn().mockResolvedValue(1),
    },
    contentAuditLog: {
      findMany: jest.fn().mockResolvedValue([
        {
          id: 'cnt-1',
          actionType: 'COURSE_PUBLISHED',
          entityType: 'COURSE',
          actorUserId: '12345678-aaaa-bbbb-cccc-1234567890ab',
          createdAt: new Date('2026-12-16T10:00:00Z'),
        },
      ]),
      count: jest.fn().mockResolvedValue(1),
    },
  };
}

describe('EDU-ADMIN-002 Super Admin Dashboard & Analytics', () => {
  it('formats daily, weekly, and monthly buckets accurately with timezone support', () => {
    const dt = new Date('2026-12-16T22:30:00Z'); // Dec 17 in Asia/Kolkata (+05:30)
    expect(formatBucketKey(dt, 'daily', 'UTC')).toBe('2026-12-16');
    expect(formatBucketKey(dt, 'daily', 'Asia/Kolkata')).toBe('2026-12-17');
    expect(formatBucketKey(dt, 'monthly', 'UTC')).toBe('2026-12');
    // 2026-12-16 is Wednesday -> Monday of that week is 2026-12-14
    expect(formatBucketKey(dt, 'weekly', 'UTC')).toBe('2026-12-14');
  });

  it('aggregates overview, registration series, academic analytics, and pending actions accurately', async () => {
    const prisma = createMockPrisma();
    const service = new AdminDashboardService(prisma as unknown as PrismaService);

    const res = await service.getOverview({
      startDate: '2026-12-01T00:00:00Z',
      endDate: '2026-12-17T23:59:59Z',
      granularity: 'daily',
      timezone: 'UTC',
    });

    expect(res.overview).toEqual({
      totalStudents: 120,
      activeStudents: 110,
      totalTutors: 25,
      approvedTutors: 18,
      pendingTutorVerification: 4,
      totalCourses: 20,
      publishedCourses: 14,
      draftCourses: 6,
      totalClasses: 42,
      upcomingClasses: 8,
      completedClasses: 31,
      cancelledClasses: 2,
    });

    expect(res.registrations.totals).toEqual({ students: 2, tutors: 1, combined: 3 });
    expect(res.registrations.series).toEqual([
      { bucket: '2026-12-10', students: 1, tutors: 1, total: 2 },
      { bucket: '2026-12-12', students: 1, tutors: 0, total: 1 },
    ]);

    expect(res.academic.assignments).toEqual({
      totalSubmissions: 210,
      pendingEvaluations: 17,
      publishedEvaluations: 193,
    });
    expect(res.academic.examinations).toEqual({
      totalExams: 12,
      totalAttempts: 80,
      submittedAttempts: 75,
      publishedResults: 35,
    });
    expect(res.pendingActions).toEqual({
      tutorVerification: 4,
      contentReviews: 2,
      tutorServices: 1,
      accountIssues: 3,
      pendingEvaluations: 17,
      supportTicketsSupported: false,
    });
  });

  it('rejects invalid date ranges and invalid timezones', async () => {
    const service = new AdminDashboardService(createMockPrisma() as unknown as PrismaService);

    await expect(
      service.getOverview({
        startDate: '2026-12-20T00:00:00Z',
        endDate: '2026-12-10T00:00:00Z',
      }),
    ).rejects.toThrow('startDate must be before or equal to endDate');

    await expect(
      service.getOverview({
        timezone: 'Invalid/Zone_Name',
      }),
    ).rejects.toThrow('Invalid IANA timezone');
  });

  it('paginates activity feed without exposing secrets or raw tokens', async () => {
    const service = new AdminDashboardService(createMockPrisma() as unknown as PrismaService);

    const page1 = await service.getActivityFeed({ page: 1, limit: 2, category: 'all' });
    expect(page1.total).toBe(3);
    expect(page1.totalPages).toBe(2);
    expect(page1.items).toHaveLength(2);
    expect(page1.items[0].id).toBe('authz:log-1');
    expect(JSON.stringify(page1)).not.toContain('password');

    const page2 = await service.getActivityFeed({ page: 2, limit: 2, category: 'all' });
    expect(page2.items).toHaveLength(1);
    expect(page2.items[0].id).toBe('content:cnt-1');
  });

  describe('HTTP Authorization & Super Admin Enforcement', () => {
    let app: INestApplication;
    let jwtService: JwtService;
    let identityRepo: InMemoryIdentityRepository;
    let authzRepo: InMemoryAuthorizationRepository;
    let superAdminToken: string;
    let opsAdminToken: string;
    let academicAdminToken: string;
    let studentToken: string;

    async function tokenFor(email: string, roleCode: string) {
      const user = await identityRepo.createUserWithRoles({
        email,
        normalizedEmail: email,
        mobileNumber: null,
        normalizedMobile: null,
        passwordHash: 'hash',
        roleCodes: [roleCode],
      });
      const role = await authzRepo.findRoleByKey(roleCode);
      if (role) {
        await authzRepo.assignUserRole({
          userId: user.id,
          roleId: role.id,
          scopeType: 'PLATFORM',
          institutionId: null,
          organisationId: null,
          expiresAt: null,
          assignedBy: user.id,
        });
      }
      const session = await identityRepo.createSession({
        userId: user.id,
        refreshTokenHash: 'seeded',
        deviceId: null,
        ipAddress: '127.0.0.1',
        expiresAt: new Date(Date.now() + 3600_000),
      });
      return jwtService.signAsync(
        { sub: user.id, sid: session.id, roles: [roleCode], type: 'access' },
        { secret: 'dashboard-test-secret-min-32-chars', expiresIn: 900 },
      );
    }

    beforeAll(async () => {
      identityRepo = new InMemoryIdentityRepository();
      authzRepo = new InMemoryAuthorizationRepository();
      const mockPrisma = createMockPrisma();

      const moduleRef = await Test.createTestingModule({
        imports: [
          ConfigModule.forRoot({
            isGlobal: true,
            ignoreEnvFile: true,
            load: [() => ({ JWT_ACCESS_SECRET: 'dashboard-test-secret-min-32-chars' })],
          }),
          ThrottlerModule.forRoot([{ ttl: 60000, limit: 100 }]),
          PassportModule,
          JwtModule.register({}),
        ],
        controllers: [AdminDashboardController],
        providers: [
          AdminDashboardService,
          JwtStrategy,
          JwtAuthGuard,
          RolesGuard,
          PermissionService,
          PermissionGuard,
          ResourcePolicyEvaluator,
          PolicyGuard,
          { provide: PrismaService, useValue: mockPrisma },
          { provide: IDENTITY_REPOSITORY, useValue: identityRepo },
          { provide: AUTHORIZATION_REPOSITORY, useValue: authzRepo },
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
      app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
      await app.init();

      jwtService = moduleRef.get(JwtService);
      superAdminToken = await tokenFor('super@edu.test', 'SUPER_ADMIN');
      opsAdminToken = await tokenFor('ops@edu.test', 'OPERATIONS_ADMIN');
      academicAdminToken = await tokenFor('acad@edu.test', 'ACADEMIC_ADMIN');
      studentToken = await tokenFor('student@edu.test', 'STUDENT');
    });

    afterAll(async () => {
      await app.close();
    });

    it('denies unauthenticated requests (401) and non-SUPER_ADMIN roles (403)', async () => {
      await request(app.getHttpServer()).get('/api/v1/admin/dashboard/overview').expect(401);
      await request(app.getHttpServer()).get('/api/v1/admin/dashboard/activity').expect(401);

      for (const token of [studentToken, opsAdminToken, academicAdminToken]) {
        await request(app.getHttpServer())
          .get('/api/v1/admin/dashboard/overview')
          .set('Authorization', `Bearer ${token}`)
          .expect(403);
        await request(app.getHttpServer())
          .get('/api/v1/admin/dashboard/activity')
          .set('Authorization', `Bearer ${token}`)
          .expect(403);
      }
    });

    it('allows SUPER_ADMIN to fetch overview and paginated activity', async () => {
      const overviewRes = await request(app.getHttpServer())
        .get('/api/v1/admin/dashboard/overview?granularity=weekly&timezone=UTC')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .expect(200);
      expect(overviewRes.body.data.overview.totalStudents).toBe(120);
      expect(overviewRes.body.data.registrations.granularity).toBe('weekly');

      const activityRes = await request(app.getHttpServer())
        .get('/api/v1/admin/dashboard/activity?page=1&limit=5&category=all')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .expect(200);
      expect(activityRes.body.data.items).toHaveLength(3);
    });
  });
});
