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
import { AdminStudentsController } from '../admin-students.controller';
import { AdminStudentsService } from '../admin-students.service';

describe('EDU-ADMIN-005 Student Management, Parent Links & Enrollment Control', () => {
  const actorId = '11111111-1111-4111-8111-111111111111';
  const studentId = '22222222-2222-4222-8222-222222222222';
  const parentId = '33333333-3333-4333-8333-333333333333';
  const courseId = '44444444-4444-4444-8444-444444444444';
  const relId = '55555555-5555-4555-8555-555555555555';
  const enrolmentId = '66666666-6666-4666-8666-666666666666';

  function createMockDeps() {
    const authzRepo = new InMemoryAuthorizationRepository();
    const txEnrolFindFirst = jest.fn().mockResolvedValue(null);
    const txEnrolCreate = jest.fn().mockResolvedValue({
      id: enrolmentId,
      studentId,
      courseId,
      status: 'ACTIVE',
      enrolmentSource: 'ADMIN_ASSIGNED',
      createdAt: new Date(),
    });

    const prisma = {
      user: {
        count: jest.fn().mockResolvedValue(80),
        findFirst: jest.fn().mockResolvedValue({
          id: studentId,
          email: 'asha@edu.test',
          mobileNumber: null,
          accountStatus: 'ACTIVE',
          emailVerifiedAt: new Date('2026-12-01T00:00:00Z'),
          mobileVerifiedAt: null,
          createdAt: new Date('2026-12-01T00:00:00Z'),
          profile: { firstName: 'Asha', lastName: 'Rao', displayName: 'Asha Rao' },
          studentProfile: {
            id: 'sp-1',
            studentCode: 'STU-001',
            academicStatus: 'ACTIVE',
            onboardingStatus: 'COMPLETED',
            preferredLanguage: 'en',
            timezone: 'UTC',
          },
        }),
        findMany: jest.fn().mockResolvedValue([
          {
            id: studentId,
            email: 'asha@edu.test',
            accountStatus: 'ACTIVE',
            createdAt: new Date('2026-12-01T00:00:00Z'),
            profile: { firstName: 'Asha', lastName: 'Rao', displayName: 'Asha Rao' },
            studentProfile: { studentCode: 'STU-001', academicStatus: 'ACTIVE' },
          },
        ]),
      },
      studentCourseEnrolment: {
        findMany: jest.fn().mockResolvedValue([{ studentId }]),
        findUnique: jest.fn().mockResolvedValue({
          id: enrolmentId,
          studentId,
          courseId,
          status: 'ACTIVE',
        }),
        update: jest.fn().mockResolvedValue({
          id: enrolmentId,
          courseId,
          status: 'WITHDRAWN',
          actualEndDate: new Date(),
        }),
      },
      enrolmentRequest: {
        count: jest.fn().mockResolvedValue(4),
      },
      studentGuardianRelationship: {
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn().mockResolvedValue(null),
        findUnique: jest.fn().mockResolvedValue({
          id: relId,
          studentId,
          guardianUserId: parentId,
          accessStatus: 'ACTIVE',
        }),
        create: jest.fn().mockResolvedValue({
          id: relId,
          studentId,
          guardianUserId: parentId,
          relationshipType: 'LEGAL_GUARDIAN',
          isPrimaryGuardian: true,
          accessStatus: 'ACTIVE',
          createdAt: new Date(),
        }),
        update: jest.fn().mockResolvedValue({
          id: relId,
          accessStatus: 'REVOKED',
          revokedAt: new Date(),
          revocationReason: 'Guardian requested removal',
        }),
      },
      liveClassParticipant: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      authorizationAuditLog: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      course: {
        findUnique: jest.fn().mockResolvedValue({
          id: courseId,
          title: 'Algebra I',
          status: 'PUBLISHED',
        }),
      },
      $transaction: jest.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          studentCourseEnrolment: {
            findFirst: txEnrolFindFirst,
            create: txEnrolCreate,
          },
        }),
      ),
    };

    const service = new AdminStudentsService(prisma as unknown as PrismaService, authzRepo);
    return { service, prisma, authzRepo, txEnrolFindFirst, txEnrolCreate };
  }

  it('computes student directory summary and paginates student listing', async () => {
    const { service, prisma } = createMockDeps();
    prisma.user.count.mockResolvedValueOnce(80).mockResolvedValueOnce(74);
    const summary = await service.getSummary();
    expect(summary).toEqual({
      totalStudents: 80,
      activeStudents: 74,
      enrolledStudents: 1,
      pendingEnrollments: 4,
    });

    prisma.user.count.mockResolvedValueOnce(1);
    const list = await service.listStudents({ page: 1, limit: 10, search: 'Asha' });
    expect(list.total).toBe(1);
    expect(list.items[0]).toMatchObject({ id: studentId, name: 'Asha Rao', studentCode: 'STU-001' });

    await expect(
      service.listStudents({
        registeredFrom: '2026-12-15T00:00:00Z',
        registeredTo: '2026-12-01T00:00:00Z',
      }),
    ).rejects.toThrow('registeredFrom must be before or equal to registeredTo');
  });

  it('enforces parent role verification, duplicate prevention, IDOR protection, and history preservation on relationships', async () => {
    const { service, prisma, authzRepo } = createMockDeps();

    // Self-link rejected
    await expect(service.linkParent(actorId, studentId, { parentUserId: studentId })).rejects.toThrow(
      'cannot be linked as their own guardian',
    );

    // Non-PARENT user rejected
    prisma.user.findFirst
      .mockResolvedValueOnce({ id: studentId, accountStatus: 'ACTIVE' }) // requireStudent
      .mockResolvedValueOnce(null); // parent lookup fails
    await expect(service.linkParent(actorId, studentId, { parentUserId: parentId })).rejects.toThrow(
      'does not hold an active PARENT role',
    );

    // Valid link succeeds and records audit log
    prisma.user.findFirst
      .mockResolvedValueOnce({ id: studentId, accountStatus: 'ACTIVE' })
      .mockResolvedValueOnce({ id: parentId, email: 'parent@edu.test' });
    const linked = await service.linkParent(actorId, studentId, {
      parentUserId: parentId,
      relationshipType: 'LEGAL_GUARDIAN',
      isPrimaryGuardian: true,
    });
    expect(linked.accessStatus).toBe('ACTIVE');
    expect(authzRepo.auditLogs.some((l) => l.action === 'PARENT_STUDENT_LINKED')).toBe(true);

    // Duplicate active link rejected
    prisma.user.findFirst
      .mockResolvedValueOnce({ id: studentId, accountStatus: 'ACTIVE' })
      .mockResolvedValueOnce({ id: parentId, email: 'parent@edu.test' });
    prisma.studentGuardianRelationship.findFirst.mockResolvedValueOnce({ id: relId });
    await expect(service.linkParent(actorId, studentId, { parentUserId: parentId })).rejects.toThrow(
      'already linked',
    );

    // IDOR on revoke (relationship belongs to another student)
    prisma.studentGuardianRelationship.findUnique.mockResolvedValueOnce({
      id: relId,
      studentId: '99999999-9999-4999-8999-999999999999',
      accessStatus: 'ACTIVE',
    });
    await expect(
      service.revokeParentLink(actorId, studentId, relId, { reason: 'Wrong link' }),
    ).rejects.toThrow('Parent-student relationship not found');

    // Valid revoke preserves history and records audit log
    const revoked = await service.revokeParentLink(actorId, studentId, relId, {
      reason: 'Guardian requested removal',
    });
    expect(revoked.accessStatus).toBe('REVOKED');
    expect(authzRepo.auditLogs.some((l) => l.action === 'PARENT_STUDENT_REVOKED')).toBe(true);
  });

  it('validates course publication, prevents duplicate enrollments, and preserves history on withdrawal', async () => {
    const { service, prisma, authzRepo, txEnrolFindFirst } = createMockDeps();

    // Draft course rejected
    prisma.course.findUnique.mockResolvedValueOnce({ id: courseId, title: 'Draft', status: 'DRAFT' });
    await expect(service.enrollInCourse(actorId, studentId, { courseId })).rejects.toThrow(
      'PUBLISHED courses',
    );

    // Duplicate enrollment rejected
    txEnrolFindFirst.mockResolvedValueOnce({ id: enrolmentId });
    await expect(service.enrollInCourse(actorId, studentId, { courseId })).rejects.toThrow(
      'already enrolled',
    );

    // Valid enrollment succeeds and logs audit
    const enrolled = await service.enrollInCourse(actorId, studentId, { courseId });
    expect(enrolled.status).toBe('ACTIVE');
    expect(authzRepo.auditLogs.some((l) => l.action === 'STUDENT_COURSE_ENROLLED')).toBe(true);

    // IDOR on withdraw
    prisma.studentCourseEnrolment.findUnique.mockResolvedValueOnce({
      id: enrolmentId,
      studentId: '99999999-9999-4999-8999-999999999999',
      status: 'ACTIVE',
    });
    await expect(service.withdrawFromCourse(actorId, studentId, enrolmentId, {})).rejects.toThrow(
      'Course enrollment not found',
    );

    // Valid withdrawal updates status without deleting records
    const withdrawn = await service.withdrawFromCourse(actorId, studentId, enrolmentId, {
      reason: 'Schedule conflict',
    });
    expect(withdrawn.status).toBe('WITHDRAWN');
    expect(authzRepo.auditLogs.some((l) => l.action === 'STUDENT_COURSE_WITHDRAWN')).toBe(true);
  });

  describe('HTTP RBAC Enforcement on AdminStudentsController', () => {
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
        { secret: 'admin-students-test-secret-32-chars', expiresIn: 900 },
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
            load: [() => ({ JWT_ACCESS_SECRET: 'admin-students-test-secret-32-chars' })],
          }),
          ThrottlerModule.forRoot([{ ttl: 60000, limit: 100 }]),
          PassportModule,
          JwtModule.register({}),
        ],
        controllers: [AdminStudentsController],
        providers: [
          { provide: AdminStudentsService, useValue: deps.service },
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
      academicToken = await tokenFor('acad@edu.test', 'ACADEMIC_ADMIN');
      studentToken = await tokenFor('student@edu.test', 'STUDENT');
    });

    afterAll(async () => {
      await app.close();
    });

    it('enforces 401/403 RBAC across student directory and parent-link routes', async () => {
      await request(app.getHttpServer()).get('/api/v1/admin/students/summary').expect(401);

      await request(app.getHttpServer())
        .get('/api/v1/admin/students/summary')
        .set('Authorization', `Bearer ${studentToken}`)
        .expect(403);

      // ACADEMIC_ADMIN can view students, but CANNOT link parents (OPERATIONS_ADMIN / SUPER_ADMIN only)
      await request(app.getHttpServer())
        .get('/api/v1/admin/students/summary')
        .set('Authorization', `Bearer ${academicToken}`)
        .expect(200);

      await request(app.getHttpServer())
        .post(`/api/v1/admin/students/${studentId}/parents`)
        .set('Authorization', `Bearer ${academicToken}`)
        .send({ parentUserId: parentId })
        .expect(403);

      // SUPER_ADMIN allowed
      const summary = await request(app.getHttpServer())
        .get('/api/v1/admin/students/summary')
        .set('Authorization', `Bearer ${superToken}`)
        .expect(200);
      expect(summary.body.data.totalStudents).toBe(80);
    });
  });
});
