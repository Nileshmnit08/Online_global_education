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
import { AcademicService } from '../../academic/academic.service';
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
import { CourseAdminController } from '../course-admin.controller';
import { CourseAdminService } from '../course-admin.service';

describe('EDU-ADMIN-007 Course Management & Publishing Workflow', () => {
  const actorId = '11111111-1111-4111-8111-111111111111';
  const courseId = '22222222-2222-4222-8222-222222222222';
  const versionId = '33333333-3333-4333-8333-333333333333';

  function createMockDeps() {
    const txUpdateMany = jest.fn().mockResolvedValue({ count: 0 });
    const prisma = {
      course: {
        findUnique: jest.fn().mockResolvedValue({
          id: courseId,
          title: 'Physics 101',
          description: '',
          status: 'PUBLISHED',
          subjectId: null,
          educationLevelId: null,
          subject: null,
          educationLevel: null,
          prerequisites: [],
          versions: [
            {
              id: versionId,
              versionNumber: 1,
              status: 'DRAFT',
              modules: [],
            },
          ],
        }),
      },
      contentAuditLog: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'audit-1',
            actionType: 'COURSE_CREATED',
            entityType: 'COURSE',
            actorUserId: actorId,
            createdAt: new Date('2026-12-16T00:00:00Z'),
          },
        ]),
      },
      $transaction: jest.fn(async (fn: (tx: unknown) => Promise<void>) =>
        fn({
          course: { updateMany: txUpdateMany },
          contentAuditLog: { create: jest.fn() },
        }),
      ),
    };

    const service = new CourseAdminService(
      prisma as unknown as PrismaService,
      {} as AcademicService,
    );

    return { service, prisma, txUpdateMany };
  }

  it('returns course audit activity history and throws NotFoundException for unknown course', async () => {
    const { service, prisma } = createMockDeps();
    const res = await service.activity(courseId);
    expect(res.items).toHaveLength(1);
    expect(res.items[0].actionType).toBe('COURSE_CREATED');

    prisma.course.findUnique.mockResolvedValueOnce(null);
    await expect(service.activity(courseId)).rejects.toThrow('Course not found');
  });

  it('prevents publishing incomplete draft courses and blocks concurrent status transitions', async () => {
    const { service, prisma } = createMockDeps();

    // Draft with missing description/subject/modules fails readiness check
    prisma.course.findUnique.mockResolvedValueOnce({
      id: courseId,
      title: 'Incomplete',
      description: '',
      status: 'DRAFT',
      subjectId: null,
      educationLevelId: null,
      subject: null,
      educationLevel: null,
      prerequisites: [],
      versions: [{ id: versionId, versionNumber: 1, status: 'DRAFT', modules: [] }],
    });
    await expect(service.publish(actorId, courseId)).rejects.toThrow('not ready to publish');

    // Concurrent status change on unpublish (updateMany returns count: 0) throws ConflictException
    await expect(service.unpublish(actorId, courseId)).rejects.toThrow('changed concurrently');
  });

  describe('HTTP RBAC Enforcement on CourseAdminController', () => {
    let app: INestApplication;
    let jwtService: JwtService;
    let identityRepo: InMemoryIdentityRepository;
    let authzRepo: InMemoryAuthorizationRepository;
    let superToken: string;
    let academicToken: string;
    let opsToken: string;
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
        { secret: 'course-admin-test-secret-32-chars', expiresIn: 900 },
      );
    }

    beforeAll(async () => {
      identityRepo = new InMemoryIdentityRepository();
      authzRepo = new InMemoryAuthorizationRepository();
      const deps = createMockDeps();

      const moduleRef = await Test.createTestingModule({
        imports: [
          ConfigModule.forRoot({
            isGlobal: true,
            ignoreEnvFile: true,
            load: [() => ({ JWT_ACCESS_SECRET: 'course-admin-test-secret-32-chars' })],
          }),
          ThrottlerModule.forRoot([{ ttl: 60000, limit: 100 }]),
          PassportModule,
          JwtModule.register({}),
        ],
        controllers: [CourseAdminController],
        providers: [
          { provide: CourseAdminService, useValue: deps.service },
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
      opsToken = await tokenFor('ops@edu.test', 'OPERATIONS_ADMIN');
      studentToken = await tokenFor('student@edu.test', 'STUDENT');
    });

    afterAll(async () => {
      await app.close();
    });

    it('enforces 401/403/200 RBAC on CourseAdminController', async () => {
      await request(app.getHttpServer()).get(`/api/v1/admin/courses/${courseId}/activity`).expect(401);

      for (const token of [studentToken, opsToken]) {
        await request(app.getHttpServer())
          .get(`/api/v1/admin/courses/${courseId}/activity`)
          .set('Authorization', `Bearer ${token}`)
          .expect(403);
      }

      for (const token of [superToken, academicToken]) {
        const res = await request(app.getHttpServer())
          .get(`/api/v1/admin/courses/${courseId}/activity`)
          .set('Authorization', `Bearer ${token}`)
          .expect(200);
        expect(res.body.data.items).toHaveLength(1);
      }
    });
  });
});
