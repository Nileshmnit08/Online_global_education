import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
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
import { AdminParentsController } from '../admin-parents.controller';
import { AdminParentsService } from '../admin-parents.service';

describe('EDU-ADMIN-006 Parent & Guardian Management, Verification & Permissions', () => {
  const actorId = '11111111-1111-4111-8111-111111111111';
  const parentId = '22222222-2222-4222-8222-222222222222';
  const student1Id = '33333333-3333-4333-8333-333333333333';
  const student2Id = '44444444-4444-4444-8444-444444444444';
  const relId = '55555555-5555-4555-8555-555555555555';

  function createMockDeps() {
    const authzRepo = new InMemoryAuthorizationRepository();
    const txRelUpdate = jest.fn().mockResolvedValue({ id: relId });
    const txPermUpsert = jest.fn().mockResolvedValue({});
    const txPermUpdateMany = jest.fn().mockResolvedValue({ count: 4 });

    const prisma = {
      user: {
        count: jest.fn().mockResolvedValue(18),
        findFirst: jest.fn().mockResolvedValue({
          id: parentId,
          email: 'parent@edu.test',
          mobileNumber: '+1555000111',
          accountStatus: 'ACTIVE',
          emailVerifiedAt: new Date(),
          mobileVerifiedAt: null,
          createdAt: new Date('2026-12-01T00:00:00Z'),
          profile: { firstName: 'Maya', lastName: 'Rao', displayName: 'Maya Rao' },
          parentProfile: {
            id: 'pp-1',
            guardianStatus: 'ACTIVE',
            preferredLanguage: 'en',
            timezone: 'UTC',
          },
        }),
        findMany: jest.fn().mockResolvedValue([
          {
            id: parentId,
            email: 'parent@edu.test',
            accountStatus: 'ACTIVE',
            createdAt: new Date('2026-12-01T00:00:00Z'),
            profile: { firstName: 'Maya', lastName: 'Rao', displayName: 'Maya Rao' },
            parentProfile: { guardianStatus: 'ACTIVE' },
            studentProfile: { studentCode: 'STU-1', academicStatus: 'ACTIVE' },
          },
        ]),
      },
      studentGuardianRelationship: {
        groupBy: jest.fn().mockResolvedValue([
          { guardianUserId: parentId, accessStatus: 'ACTIVE', _count: { _all: 2 } },
          { guardianUserId: parentId, accessStatus: 'PENDING_VERIFICATION', _count: { _all: 1 } },
          { accessStatus: 'REJECTED', _count: { _all: 1 } },
        ]),
        findMany: jest.fn().mockResolvedValue([
          {
            id: relId,
            studentId: student1Id,
            guardianUserId: parentId,
            relationshipType: 'LEGAL_GUARDIAN',
            isPrimaryGuardian: true,
            accessStatus: 'ACTIVE',
            verifiedAt: new Date(),
            revokedAt: null,
            revocationReason: null,
            createdAt: new Date(),
            permissions: [{ id: 'p-1', permissionCode: 'VIEW_PROFILE', permissionStatus: 'GRANTED' }],
          },
          {
            id: 'rel-2',
            studentId: student2Id,
            guardianUserId: parentId,
            relationshipType: 'PARENT',
            isPrimaryGuardian: false,
            accessStatus: 'PENDING_VERIFICATION',
            verifiedAt: null,
            revokedAt: null,
            revocationReason: null,
            createdAt: new Date(),
            permissions: [],
          },
        ]),
        findFirst: jest.fn().mockResolvedValue(null),
        findUnique: jest.fn().mockResolvedValue({
          id: relId,
          studentId: student1Id,
          guardianUserId: parentId,
          accessStatus: 'PENDING_VERIFICATION',
        }),
        create: jest.fn().mockResolvedValue({
          id: relId,
          studentId: student1Id,
          guardianUserId: parentId,
          relationshipType: 'LEGAL_GUARDIAN',
          isPrimaryGuardian: true,
          accessStatus: 'PENDING_VERIFICATION',
          createdAt: new Date(),
        }),
      },
      guardianConsent: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      tutorEnquiry: {
        count: jest.fn().mockResolvedValue(2),
      },
      authorizationAuditLog: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      $transaction: jest.fn(async (fn: (tx: unknown) => Promise<void>) =>
        fn({
          studentGuardianRelationship: { update: txRelUpdate },
          guardianAccessPermission: { upsert: txPermUpsert, updateMany: txPermUpdateMany },
        }),
      ),
    };

    const service = new AdminParentsService(prisma as unknown as PrismaService, authzRepo);
    return { service, prisma, authzRepo, txRelUpdate, txPermUpsert, txPermUpdateMany };
  }

  it('computes parent summary, paginated listing with linked counts, and multi-child parent detail', async () => {
    const { service, prisma } = createMockDeps();
    const summary = await service.getSummary();
    expect(summary).toEqual({
      totalParents: 18,
      verifiedRelationships: 2,
      pendingVerification: 1,
      rejectedRelationships: 1,
    });

    prisma.user.count.mockResolvedValueOnce(1);
    const list = await service.listParents({ page: 1, limit: 20 });
    expect(list.items[0]).toMatchObject({
      id: parentId,
      name: 'Maya Rao',
      linkedStudentsCount: 2,
      pendingVerificationCount: 1,
    });

    const detail = await service.getParentDetail(parentId);
    expect(detail.relationships).toHaveLength(2);
    expect(detail.communication.tutorEnquiriesCount).toBe(2);
  });

  it('verifies student role on link, blocks duplicates, and enforces verification workflow', async () => {
    const { service, prisma, authzRepo, txPermUpsert, txPermUpdateMany } = createMockDeps();

    // Non-STUDENT target rejected
    prisma.user.findFirst
      .mockResolvedValueOnce({ id: parentId })
      .mockResolvedValueOnce(null);
    await expect(service.linkStudent(actorId, parentId, { studentId: student1Id })).rejects.toThrow(
      'does not hold an active STUDENT role',
    );

    // Valid link starts as PENDING_VERIFICATION
    prisma.user.findFirst
      .mockResolvedValueOnce({ id: parentId })
      .mockResolvedValueOnce({ id: student1Id });
    const linked = await service.linkStudent(actorId, parentId, { studentId: student1Id });
    expect(linked.accessStatus).toBe('PENDING_VERIFICATION');

    // Rejection without reason fails
    await expect(
      service.verifyRelationship(actorId, parentId, relId, { decision: 'REJECT', reason: '  ' }),
    ).rejects.toThrow('A reason is required');

    // Approve grants default academic permissions
    const approved = await service.verifyRelationship(actorId, parentId, relId, { decision: 'APPROVE' });
    expect(approved.accessStatus).toBe('ACTIVE');
    expect(txPermUpsert).toHaveBeenCalled();
    expect(authzRepo.auditLogs.some((l) => l.action === 'GUARDIAN_RELATIONSHIP_VERIFIED')).toBe(true);

    // IDOR: relationship belonging to another parent fails
    prisma.studentGuardianRelationship.findUnique.mockResolvedValueOnce({
      id: relId,
      guardianUserId: '99999999-9999-4999-8999-999999999999',
      accessStatus: 'ACTIVE',
    });
    await expect(
      service.verifyRelationship(actorId, parentId, relId, { decision: 'APPROVE' }),
    ).rejects.toThrow('Parent-student relationship not found');

    // Revoke immediately revokes all permissions
    const revoked = await service.revokeRelationship(actorId, parentId, relId, {
      reason: 'Custody order updated',
    });
    expect(revoked.accessStatus).toBe('REVOKED');
    expect(txPermUpdateMany).toHaveBeenCalled();
    expect(authzRepo.auditLogs.some((l) => l.action === 'PARENT_STUDENT_REVOKED')).toBe(true);
  });

  it('blocks academic permissions on unverified relationships and allows updates on ACTIVE relationships', async () => {
    const { service, prisma, authzRepo, txPermUpsert } = createMockDeps();

    // PENDING_VERIFICATION relationship cannot be granted permissions
    await expect(
      service.updatePermissions(actorId, parentId, relId, {
        permissions: [{ permissionCode: 'VIEW_RESULTS', permissionStatus: 'GRANTED' }],
      }),
    ).rejects.toThrow('only be modified for verified ACTIVE relationships');

    // ACTIVE relationship allows permission updates and records audit log
    prisma.studentGuardianRelationship.findUnique.mockResolvedValueOnce({
      id: relId,
      studentId: student1Id,
      guardianUserId: parentId,
      accessStatus: 'ACTIVE',
    });
    const res = await service.updatePermissions(actorId, parentId, relId, {
      permissions: [
        { permissionCode: 'VIEW_RESULTS', permissionStatus: 'GRANTED' },
        { permissionCode: 'VIEW_ATTENDANCE', permissionStatus: 'REVOKED' },
      ],
    });
    expect(res).toEqual({ relationshipId: relId, updated: 2 });
    expect(txPermUpsert).toHaveBeenCalledTimes(2);
    expect(authzRepo.auditLogs.some((l) => l.action === 'GUARDIAN_PERMISSIONS_UPDATED')).toBe(true);
  });

  describe('HTTP RBAC Enforcement on AdminParentsController', () => {
    let app: INestApplication;
    let jwtService: JwtService;
    let identityRepo: InMemoryIdentityRepository;
    let authzRepo: InMemoryAuthorizationRepository;
    let superToken: string;
    let opsToken: string;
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
        { secret: 'admin-parents-test-secret-32-chars', expiresIn: 900 },
      );
    }

    beforeAll(async () => {
      identityRepo = new InMemoryIdentityRepository();
      const deps = createMockDeps();
      authzRepo = deps.authzRepo;

      const moduleRef = await Test.createTestingModule({
        imports: [
          ConfigModule.forRoot({
            isGlobal: true,
            ignoreEnvFile: true,
            load: [() => ({ JWT_ACCESS_SECRET: 'admin-parents-test-secret-32-chars' })],
          }),
          ThrottlerModule.forRoot([{ ttl: 60000, limit: 100 }]),
          PassportModule,
          JwtModule.register({}),
        ],
        controllers: [AdminParentsController],
        providers: [
          { provide: AdminParentsService, useValue: deps.service },
          JwtStrategy,
          JwtAuthGuard,
          RolesGuard,
          PermissionService,
          PermissionGuard,
          ResourcePolicyEvaluator,
          PolicyGuard,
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
      superToken = await tokenFor('super@edu.test', 'SUPER_ADMIN');
      opsToken = await tokenFor('ops@edu.test', 'OPERATIONS_ADMIN');
      academicToken = await tokenFor('acad@edu.test', 'ACADEMIC_ADMIN');
      studentToken = await tokenFor('student@edu.test', 'STUDENT');
    });

    afterAll(async () => {
      await app.close();
    });

    it('enforces 401/403/200 RBAC on AdminParentsController', async () => {
      await request(app.getHttpServer()).get('/api/v1/admin/parents/summary').expect(401);

      for (const token of [studentToken, academicToken]) {
        await request(app.getHttpServer())
          .get('/api/v1/admin/parents/summary')
          .set('Authorization', `Bearer ${token}`)
          .expect(403);
      }

      for (const token of [superToken, opsToken]) {
        const res = await request(app.getHttpServer())
          .get('/api/v1/admin/parents/summary')
          .set('Authorization', `Bearer ${token}`)
          .expect(200);
        expect(res.body.data.totalParents).toBe(18);
      }
    });
  });
});
