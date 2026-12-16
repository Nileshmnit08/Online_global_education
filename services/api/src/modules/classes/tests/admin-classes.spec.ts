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
import { NOTIFICATIONS_REPOSITORY } from '../../notifications/interfaces/notifications.interfaces';
import { NotificationsService } from '../../notifications/notifications.service';
import { TutorAvailabilityService } from '../../tutors/availability/tutor-availability.service';
import { AdminClassesController } from '../classes.controller';
import { ClassesService } from '../classes.service';

describe('EDU-ADMIN-008 Admin Class & Live Session Management', () => {
  const classId = '11111111-1111-4111-8111-111111111111';
  const tutorId = '22222222-2222-4222-8222-222222222222';
  const studentId = '33333333-3333-4333-8333-333333333333';
  const courseId = '44444444-4444-4444-8444-444444444444';

  function createMockDeps() {
    const txUpdateMany = jest.fn().mockResolvedValue({ count: 1 });
    const txEventCreate = jest.fn().mockResolvedValue({ id: 'ev-1' });
    const sampleRow = {
      id: classId,
      courseId,
      tutorId,
      title: 'Algebra Live',
      description: 'Linear equations',
      startAt: new Date(Date.now() + 3600_000),
      endAt: new Date(Date.now() + 7200_000),
      timezone: 'UTC',
      providerCode: 'EXTERNAL_LINK',
      meetingUrl: 'https://meet.example.com/room',
      status: 'SCHEDULED',
      cancellationReason: null,
      createdAt: new Date(),
      course: { id: courseId, title: 'Algebra I' },
      tutor: {
        id: tutorId,
        userId: tutorId,
        professionalDisplayName: 'Dr. Jane',
        user: { email: 'jane@edu.test', profile: { firstName: 'Jane', lastName: 'Doe', displayName: 'Dr. Jane' } },
      },
      participants: [{ userId: studentId, participantRole: 'STUDENT', status: 'INVITED' }],
    };

    const prisma = {
      liveClass: {
        count: jest
          .fn()
          .mockResolvedValueOnce(2) // today
          .mockResolvedValueOnce(5) // upcoming
          .mockResolvedValueOnce(1), // live
        groupBy: jest.fn().mockResolvedValue([
          { status: 'SCHEDULED', _count: { _all: 6 } },
          { status: 'COMPLETED', _count: { _all: 10 } },
          { status: 'CANCELLED', _count: { _all: 1 } },
        ]),
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn().mockResolvedValue(sampleRow),
        findFirst: jest.fn().mockResolvedValue(sampleRow),
      },
      liveClassParticipant: {
        count: jest.fn().mockResolvedValue(22),
      },
      liveClassEvent: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      user: {
        findMany: jest.fn().mockResolvedValue([
          { id: studentId, email: 'stu@edu.test', profile: { firstName: 'Asha', lastName: 'Rao', displayName: 'Asha Rao' } },
        ]),
      },
      userProfile: {
        findMany: jest.fn().mockResolvedValue([
          { userId: studentId, displayName: 'Asha Rao', firstName: 'Asha', lastName: 'Rao' },
          { userId: tutorId, displayName: 'Dr. Jane', firstName: 'Jane', lastName: 'Doe' },
        ]),
      },
      course: {
        findMany: jest.fn().mockResolvedValue([{ id: courseId, title: 'Algebra I' }]),
      },
      tutorProfile: {
        findFirst: jest.fn().mockResolvedValue({ id: tutorId }),
      },
      $queryRaw: jest.fn().mockResolvedValue([{ ok: true }]),
      $transaction: jest.fn(async (fn: (tx: unknown) => Promise<void>) =>
        fn({
          liveClass: { updateMany: txUpdateMany },
          liveClassEvent: { create: txEventCreate },
        }),
      ),
    };

    const service = new ClassesService(
      prisma as unknown as PrismaService,
      {} as TutorAvailabilityService,
      {} as NotificationsService,
      {} as never,
    );

    return { service, prisma, txUpdateMany, txEventCreate, sampleRow };
  }

  it('computes summary including live sessions and total participants', async () => {
    const { service } = createMockDeps();
    const res = await service.summary({ userId: 'admin-1', audience: 'admin' }, 'UTC');
    expect(res).toMatchObject({
      today: 2,
      upcoming: 5,
      live: 1,
      totalParticipants: 22,
      completed: 10,
      cancelled: 1,
      scheduled: 6,
      total: 17,
    });
  });

  it('protects completed/cancelled classes from edits, validates meetingUrl, and guards concurrent updates', async () => {
    const { service, prisma, txUpdateMany, txEventCreate, sampleRow } = createMockDeps();

    // Completed class cannot be edited
    prisma.liveClass.findFirst.mockResolvedValueOnce({ ...sampleRow, status: 'COMPLETED' });
    await expect(
      service.update({ userId: 'admin-1', audience: 'admin' }, classId, { title: 'New' }),
    ).rejects.toThrow('Cannot edit a completed class');

    // Unsafe meeting URL rejected
    await expect(
      service.update({ userId: 'admin-1', audience: 'admin' }, classId, {
        meetingUrl: 'javascript:alert(1)',
      }),
    ).rejects.toThrow('https://');

    // Concurrent status change throws ConflictException
    txUpdateMany.mockResolvedValueOnce({ count: 0 });
    await expect(
      service.update({ userId: 'admin-1', audience: 'admin' }, classId, { title: 'Updated' }),
    ).rejects.toThrow('changed concurrently');

    // Valid update succeeds and logs UPDATED event
    const updated = await service.update(
      { userId: 'admin-1', audience: 'admin' },
      classId,
      { title: 'Updated Algebra', meetingUrl: 'https://meet.example.com/new' },
    );
    expect(updated.id).toBe(classId);
    expect(txEventCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ eventType: 'UPDATED' }),
      }),
    );
  });

  describe('HTTP RBAC Enforcement on AdminClassesController', () => {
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
        { secret: 'admin-classes-test-secret-32-chars', expiresIn: 900 },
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
            load: [() => ({ JWT_ACCESS_SECRET: 'admin-classes-test-secret-32-chars' })],
          }),
          ThrottlerModule.forRoot([{ ttl: 60000, limit: 100 }]),
          PassportModule,
          JwtModule.register({}),
        ],
        controllers: [AdminClassesController],
        providers: [
          { provide: ClassesService, useValue: deps.service },
          JwtStrategy,
          JwtAuthGuard,
          RolesGuard,
          PermissionService,
          PermissionGuard,
          ResourcePolicyEvaluator,
          PolicyGuard,
          { provide: IDENTITY_REPOSITORY, useValue: identityRepo },
          { provide: AUTHORIZATION_REPOSITORY, useValue: authzRepo },
          { provide: NOTIFICATIONS_REPOSITORY, useValue: {} },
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

    it('enforces 401/403/200 RBAC on AdminClassesController', async () => {
      await request(app.getHttpServer()).get('/api/v1/admin/classes/summary').expect(401);

      await request(app.getHttpServer())
        .get('/api/v1/admin/classes/summary')
        .set('Authorization', `Bearer ${studentToken}`)
        .expect(403);

      await request(app.getHttpServer())
        .put(`/api/v1/admin/classes/${classId}`)
        .set('Authorization', `Bearer ${studentToken}`)
        .send({ title: 'Hack' })
        .expect(403);

      for (const token of [superToken, opsToken, academicToken]) {
        await request(app.getHttpServer())
          .put(`/api/v1/admin/classes/${classId}`)
          .set('Authorization', `Bearer ${token}`)
          .send({ title: 'Admin Updated' })
          .expect(200);
      }
    });
  });
});
