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
import { AuthorizationService } from '../../authorization/authorization.service';
import { AUTHORIZATION_REPOSITORY } from '../../authorization/interfaces/authorization.interfaces';
import { PermissionGuard } from '../../authorization/permission.guard';
import { PermissionService } from '../../authorization/permission.service';
import { PolicyGuard } from '../../authorization/policy.guard';
import { ResourcePolicyEvaluator } from '../../authorization/policies/resource-policy.evaluator';
import { InMemoryAuthorizationRepository } from '../../authorization/tests/in-memory-authorization.repository';
import { JwtAuthGuard } from '../../identity/guards/jwt-auth.guard';
import { RolesGuard } from '../../identity/guards/roles.guard';
import { AuthenticatedUser, IDENTITY_REPOSITORY } from '../../identity/interfaces/identity.interfaces';
import { PasswordRecoveryService } from '../../identity/password-recovery/password-recovery.service';
import { JwtStrategy } from '../../identity/strategies/jwt.strategy';
import { InMemoryIdentityRepository } from '../../identity/tests/in-memory-identity.repository';
import { USERS_REPOSITORY } from '../../users/interfaces/users.interfaces';
import { AccountAdminController } from '../account-admin.controller';
import { AccountAdminService } from '../account-admin.service';

describe('EDU-ADMIN-003 Centralized User Management & Account Control', () => {
  const superActor: AuthenticatedUser = {
    userId: '11111111-1111-4111-8111-111111111111',
    sessionId: 'sess-1',
    roles: ['SUPER_ADMIN'],
    email: 'super@edu.test',
    mobileNumber: null,
  };
  const opsActor: AuthenticatedUser = {
    userId: '22222222-2222-4222-8222-222222222222',
    sessionId: 'sess-2',
    roles: ['OPERATIONS_ADMIN'],
    email: 'ops@edu.test',
    mobileNumber: null,
  };

  const studentId = '33333333-3333-4333-8333-333333333333';
  const tutorId = '44444444-4444-4444-8444-444444444444';

  function createDeps() {
    const authzRepo = new InMemoryAuthorizationRepository();
    const txUpdateManyUser = jest.fn().mockResolvedValue({ count: 2 });
    const txUpdateManySession = jest.fn().mockResolvedValue({ count: 1 });
    const prisma = {
      user: {
        groupBy: jest.fn().mockResolvedValue([
          { accountStatus: 'ACTIVE', _count: { _all: 50 } },
          { accountStatus: 'PENDING', _count: { _all: 5 } },
          { accountStatus: 'SUSPENDED', _count: { _all: 3 } },
          { accountStatus: 'LOCKED', _count: { _all: 1 } },
        ]),
        findFirst: jest.fn(),
        findMany: jest.fn(),
      },
      authenticationEvent: {
        findFirst: jest.fn().mockResolvedValue({ createdAt: new Date('2026-12-16T08:00:00Z') }),
      },
      userSession: {
        count: jest.fn().mockResolvedValue(2),
      },
      passwordResetRequest: {
        findFirst: jest.fn().mockResolvedValue(null),
      },
      studentCourseEnrolment: {
        count: jest.fn().mockResolvedValue(3),
      },
      tutorProfile: {
        findUnique: jest.fn().mockResolvedValue({ verificationStatus: 'APPROVED' }),
      },
      studentGuardianRelationship: {
        count: jest.fn().mockResolvedValue(0),
      },
      $transaction: jest.fn(async (fn: (tx: unknown) => Promise<void>) => {
        await fn({
          user: { updateMany: txUpdateManyUser },
          userSession: { updateMany: txUpdateManySession },
        });
      }),
    };

    const usersRepo = {
      searchUsers: jest.fn().mockResolvedValue([
        {
          id: studentId,
          email: '=cmd()@evil.test',
          mobileNumber: null,
          accountStatus: 'ACTIVE',
          roles: ['STUDENT'],
          firstName: 'Asha',
          lastName: 'Rao',
          createdAt: new Date('2026-12-01T00:00:00Z'),
          lastLoginAt: null,
        },
        {
          id: superActor.userId,
          email: 'super@edu.test',
          mobileNumber: null,
          accountStatus: 'ACTIVE',
          roles: ['SUPER_ADMIN'],
          firstName: 'Super',
          lastName: 'Admin',
          createdAt: new Date('2026-12-01T00:00:00Z'),
          lastLoginAt: null,
        },
      ]),
      ensureRoleProfile: jest.fn(),
    };

    const service = new AccountAdminService(
      prisma as unknown as PrismaService,
      {} as AuthorizationService,
      {} as PasswordRecoveryService,
      authzRepo,
      usersRepo as never,
    );

    return { service, prisma, authzRepo, usersRepo, txUpdateManyUser, txUpdateManySession };
  }

  it('computes user management summary counts accurately', async () => {
    const { service } = createDeps();
    const res = await service.summary();
    expect(res).toEqual({
      totalUsers: 59,
      activeUsers: 50,
      pendingUsers: 5,
      suspendedUsers: 4,
    });
  });

  it('returns user detail with verification status and related academic summary without passwordHash', async () => {
    const { service, prisma } = createDeps();
    prisma.user.findFirst.mockResolvedValue({
      id: studentId,
      email: 'student@edu.test',
      mobileNumber: '+1234567890',
      passwordHash: 'secret-argon2-hash',
      accountStatus: 'ACTIVE',
      emailVerifiedAt: new Date('2026-12-02T00:00:00Z'),
      mobileVerifiedAt: null,
      createdAt: new Date('2026-12-01T00:00:00Z'),
      profile: { firstName: 'Asha', lastName: 'Rao' },
      userRoles: [{ status: 'ACTIVE', expiresAt: null, role: { code: 'STUDENT' } }],
    });

    const detail = await service.detail(studentId);
    expect(detail).toMatchObject({
      id: studentId,
      email: 'student@edu.test',
      roles: ['STUDENT'],
      activeSessions: 2,
      invitationPending: false,
      relatedSummary: { activeEnrolments: 3, tutorVerificationStatus: null, linkedStudents: 0 },
    });
    expect(JSON.stringify(detail)).not.toContain('secret-argon2-hash');
    expect(JSON.stringify(detail)).not.toContain('passwordHash');
  });

  it('enforces atomic bulk status updates, self-protection, Super Admin protection, and audit logging', async () => {
    const { service, prisma, authzRepo, txUpdateManyUser, txUpdateManySession } = createDeps();

    // Self-modification rejected
    await expect(
      service.bulkUpdateStatus(superActor, { userIds: [superActor.userId], status: 'SUSPENDED' }),
    ).rejects.toThrow('You cannot change the status of your own account.');

    // OPERATIONS_ADMIN cannot suspend a SUPER_ADMIN (atomic: no transaction executed)
    prisma.user.findMany.mockResolvedValueOnce([
      {
        id: superActor.userId,
        passwordHash: 'hash',
        accountStatus: 'ACTIVE',
        userRoles: [{ status: 'ACTIVE', expiresAt: null, role: { code: 'SUPER_ADMIN' } }],
      },
    ]);
    await expect(
      service.bulkUpdateStatus(opsActor, { userIds: [superActor.userId], status: 'SUSPENDED' }),
    ).rejects.toThrow('Only a super administrator');
    expect(prisma.$transaction).not.toHaveBeenCalled();

    // Cannot activate pending invitation accounts
    prisma.user.findMany.mockResolvedValueOnce([
      {
        id: studentId,
        passwordHash: null,
        accountStatus: 'PENDING',
        userRoles: [{ status: 'ACTIVE', expiresAt: null, role: { code: 'STUDENT' } }],
      },
    ]);
    await expect(
      service.bulkUpdateStatus(superActor, { userIds: [studentId], status: 'ACTIVE' }),
    ).rejects.toThrow('Cannot activate an account with a pending invitation.');

    // A bulk deactivation without a reason is refused before anything is written
    prisma.user.findMany.mockResolvedValueOnce([
      {
        id: studentId,
        passwordHash: 'hash',
        accountStatus: 'ACTIVE',
        userRoles: [{ status: 'ACTIVE', expiresAt: null, role: { code: 'STUDENT' } }],
      },
    ]);
    await expect(
      service.bulkUpdateStatus(superActor, { userIds: [studentId], status: 'SUSPENDED', reason: '  ' }),
    ).rejects.toThrow('Give a reason to deactivate these accounts.');
    expect(prisma.$transaction).not.toHaveBeenCalled();

    // Valid bulk suspend by SUPER_ADMIN updates users, revokes sessions, and writes audit log
    prisma.user.findMany.mockResolvedValueOnce([
      {
        id: studentId,
        passwordHash: 'hash',
        accountStatus: 'ACTIVE',
        userRoles: [{ status: 'ACTIVE', expiresAt: null, role: { code: 'STUDENT' } }],
      },
      {
        id: tutorId,
        passwordHash: 'hash',
        accountStatus: 'ACTIVE',
        userRoles: [{ status: 'ACTIVE', expiresAt: null, role: { code: 'TUTOR' } }],
      },
    ]);
    const result = await service.bulkUpdateStatus(superActor, {
      userIds: [studentId, tutorId],
      status: 'SUSPENDED',
      reason: 'Policy review',
    });
    expect(result).toEqual({ updatedCount: 2, status: 'SUSPENDED' });
    expect(txUpdateManyUser).toHaveBeenCalledTimes(1);
    expect(txUpdateManySession).toHaveBeenCalledTimes(1);
    expect(authzRepo.auditLogs.some((l) => l.action === 'BULK_ACCOUNT_STATUS_UPDATED')).toBe(true);
  });

  it('exports CSV with formula injection neutralization and role-scoped filtering', async () => {
    const { service } = createDeps();

    // OPERATIONS_ADMIN export excludes SUPER_ADMIN rows and neutralizes leading '='
    const opsCsv = await service.exportUsersCsv(opsActor, {});
    expect(opsCsv).toContain(`"'=cmd()@evil.test"`);
    expect(opsCsv).not.toContain('super@edu.test');

    // SUPER_ADMIN export includes all rows
    const superCsv = await service.exportUsersCsv(superActor, {});
    expect(superCsv).toContain('super@edu.test');
  });

  describe('HTTP Authorization & IDOR Enforcement', () => {
    let app: INestApplication;
    let jwtService: JwtService;
    let identityRepo: InMemoryIdentityRepository;
    let authzRepo: InMemoryAuthorizationRepository;
    let superToken: string;
    let academicToken: string;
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
        { secret: 'account-admin-test-secret-32-chars', expiresIn: 900 },
      );
    }

    beforeAll(async () => {
      identityRepo = new InMemoryIdentityRepository();
      const deps = createDeps();
      authzRepo = deps.authzRepo;

      const moduleRef = await Test.createTestingModule({
        imports: [
          ConfigModule.forRoot({
            isGlobal: true,
            ignoreEnvFile: true,
            load: [() => ({ JWT_ACCESS_SECRET: 'account-admin-test-secret-32-chars' })],
          }),
          ThrottlerModule.forRoot([{ ttl: 60000, limit: 100 }]),
          PassportModule,
          JwtModule.register({}),
        ],
        controllers: [AccountAdminController],
        providers: [
          { provide: AccountAdminService, useValue: deps.service },
          JwtStrategy,
          JwtAuthGuard,
          RolesGuard,
          PermissionService,
          PermissionGuard,
          ResourcePolicyEvaluator,
          PolicyGuard,
          { provide: IDENTITY_REPOSITORY, useValue: identityRepo },
          { provide: AUTHORIZATION_REPOSITORY, useValue: authzRepo },
          { provide: USERS_REPOSITORY, useValue: deps.usersRepo },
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
      superToken = await tokenFor('super@edu.test', 'SUPER_ADMIN');
      academicToken = await tokenFor('acad@edu.test', 'ACADEMIC_ADMIN');
      studentToken = await tokenFor('student@edu.test', 'STUDENT');
    });

    afterAll(async () => {
      await app.close();
    });

    it('rejects unauthenticated (401) and unauthorized roles (403) on user management endpoints', async () => {
      await request(app.getHttpServer()).get('/api/v1/admin/users/summary').expect(401);
      await request(app.getHttpServer()).post('/api/v1/admin/users/bulk-status').send({}).expect(401);

      for (const token of [studentToken, academicToken]) {
        await request(app.getHttpServer())
          .get('/api/v1/admin/users/summary')
          .set('Authorization', `Bearer ${token}`)
          .expect(403);
        await request(app.getHttpServer())
          .get('/api/v1/admin/users/export')
          .set('Authorization', `Bearer ${token}`)
          .expect(403);
        await request(app.getHttpServer())
          .post('/api/v1/admin/users/bulk-status')
          .set('Authorization', `Bearer ${token}`)
          .send({ userIds: [randomUUID()], status: 'SUSPENDED' })
          .expect(403);
      }

      const summaryRes = await request(app.getHttpServer())
        .get('/api/v1/admin/users/summary')
        .set('Authorization', `Bearer ${superToken}`)
        .expect(200);
      expect(summaryRes.body.data.totalUsers).toBe(59);
    });
  });
});
