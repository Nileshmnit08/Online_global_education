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
import {
  AdminTutorManagementService,
  MAX_DOCUMENT_BYTES,
  tutorSummary,
  validateTutorDocumentContent,
} from '../admin-tutor-management.service';
import { AdminTutorsController } from '../tutors.controller';
import { TutorsService } from '../tutors.service';

describe('EDU-ADMIN-004 Tutor Management, Verification & Document Security', () => {
  const reviewerId = '11111111-1111-4111-8111-111111111111';
  const tutorUserId = '22222222-2222-4222-8222-222222222222';
  const tutorProfileId = '33333333-3333-4333-8333-333333333333';
  const docId = '44444444-4444-4444-8444-444444444444';

  function createMockDeps() {
    const authzRepo = new InMemoryAuthorizationRepository();
    const txUpdateMany = jest.fn().mockResolvedValue({ count: 1 });
    const txCreateReview = jest.fn().mockResolvedValue({ id: 'rev-1' });

    const prisma = {
      tutorProfile: {
        findFirst: jest.fn().mockResolvedValue({
          id: tutorProfileId,
          userId: tutorUserId,
          verificationStatus: 'REJECTED',
          professionalDisplayName: 'Dr. Jane Doe',
        }),
      },
      // Summary and performance are one statement each; the SQL itself is covered by tutor-admin-page.db.spec.ts.
      $queryRaw: jest.fn(async (query: { sql: string }) =>
        query.sql.includes('by_status')
          ? [{ by_status: { SUBMITTED: 3, UNDER_REVIEW: 2, APPROVED: 14, REJECTED: 1, SUSPENDED: 1 }, suspended_accounts: 2 }]
          : [{
              tutor_id: tutorProfileId,
              user_id: tutorUserId,
              performance: {
                classes: { completed: 20, cancelled: 2, upcoming: 4, total: 26 },
                evaluationsCompleted: 15,
                reviews: { averageRating: 4.8, reviewCount: 12 },
                availabilityRulesCount: 5,
              },
            }],
      ),
      tutorDocument: {
        findUnique: jest.fn().mockResolvedValue({
          id: docId,
          tutorId: tutorProfileId,
          documentType: 'DEGREE_CERTIFICATE',
          documentName: 'phd.pdf',
          storageReference: 'private/tutors/phd.pdf',
          mimeType: 'application/pdf',
          fileSize: 204800,
          verificationStatus: 'PENDING',
        }),
        update: jest.fn().mockResolvedValue({
          id: docId,
          tutorId: tutorProfileId,
          documentType: 'DEGREE_CERTIFICATE',
          documentName: 'phd.pdf',
          verificationStatus: 'APPROVED',
          reviewedAt: new Date(),
          rejectionReason: null,
        }),
      },
      $transaction: jest.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          tutorProfile: { updateMany: txUpdateMany },
          tutorVerificationReview: { create: txCreateReview },
        }),
      ),
    };

    const service = new AdminTutorManagementService(prisma as unknown as PrismaService, authzRepo);
    return { service, prisma, authzRepo, txUpdateMany, txCreateReview };
  }

  it('validates actual document magic bytes and size rather than trusting extensions', () => {
    expect(validateTutorDocumentContent(Buffer.from('%PDF-1.7\n...'), 'application/pdf').valid).toBe(true);
    expect(validateTutorDocumentContent(Buffer.from([0xff, 0xd8, 0xff, 0xe0]), 'image/jpeg').valid).toBe(true);
    expect(
      validateTutorDocumentContent(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), 'image/png').valid,
    ).toBe(true);
    expect(validateTutorDocumentContent(Buffer.from('RIFFxxxxWEBP'), 'image/webp').valid).toBe(true);

    // Spoofed executable bytes claiming to be PDF
    expect(validateTutorDocumentContent(Buffer.from('MZ\x90\x00'), 'application/pdf').valid).toBe(false);
    // Unsupported MIME type
    expect(validateTutorDocumentContent(Buffer.from('<html></html>'), 'text/html').valid).toBe(false);
    // Oversized buffer
    expect(
      validateTutorDocumentContent(Buffer.alloc(MAX_DOCUMENT_BYTES + 1, 0x25), 'application/pdf').valid,
    ).toBe(false);
  });

  it('computes tutor summary and verified performance metrics accurately', async () => {
    const { service } = createMockDeps();
    const summary = await service.getSummary();
    expect(summary).toEqual({
      totalTutors: 21,
      pendingVerification: 5,
      approvedTutors: 14,
      rejectedApplications: 1,
      suspendedTutors: 2,
    });

    const perf = await service.getPerformance(tutorUserId);
    expect(perf.classes).toEqual({
      conducted: 20,
      upcoming: 4,
      completed: 20,
      cancelled: 2,
      total: 26,
    });
    expect(perf.evaluationsCompleted).toBe(15);
    expect(perf.reviews).toEqual({ averageRating: 4.8, reviewCount: 12 });
    expect(perf).toMatchObject({ tutorId: tutorProfileId, userId: tutorUserId, availabilityRulesCount: 5 });
    // The platform-wide course-version count had nothing to do with this tutor and is gone.
    expect(perf).not.toHaveProperty('publishedPlatformCoursesRef');
  });

  it('counts a suspended tutor once even when the account and the profile are both suspended', () => {
    expect(tutorSummary({ SUSPENDED: 3 }, 2).suspendedTutors).toBe(3);
    expect(tutorSummary({ SUSPENDED: 1 }, 4).suspendedTutors).toBe(4);
    expect(tutorSummary({}, 0)).toEqual({
      totalTutors: 0, pendingVerification: 0, approvedTutors: 0, rejectedApplications: 0, suspendedTutors: 0,
    });
  });

  it('answers 404 for performance when no tutor profile matches', async () => {
    const { service, prisma } = createMockDeps();
    prisma.$queryRaw.mockResolvedValueOnce([]);
    await expect(service.getPerformance(tutorUserId)).rejects.toThrow('Tutor profile not found');
  });

  it('enforces state transitions, self-review prevention, and concurrent conflict handling on reopen', async () => {
    const { service, txUpdateMany, authzRepo } = createMockDeps();

    // Self-review blocked
    await expect(service.reopenApplication(tutorUserId, tutorProfileId, {})).rejects.toThrow(
      'Tutors cannot review their own application',
    );

    // Valid reopen
    const reopened = await service.reopenApplication(reviewerId, tutorProfileId, {
      reviewNotes: 'Applicant provided updated certificate',
    });
    expect(reopened).toEqual({ tutorId: tutorProfileId, verificationStatus: 'UNDER_REVIEW' });
    expect(authzRepo.auditLogs.some((l) => l.action === 'TUTOR_APPLICATION_REOPENED')).toBe(true);

    // Concurrent conflict (0 rows matched condition) throws ConflictException
    txUpdateMany.mockResolvedValueOnce({ count: 0 });
    await expect(service.reopenApplication(reviewerId, tutorProfileId, {})).rejects.toThrow(
      'Cannot reopen application',
    );
  });

  it('enforces mandatory rejection reasons, IDOR protection, and private signed access on documents', async () => {
    const { service, prisma, authzRepo } = createMockDeps();

    // Rejection without reason fails
    await expect(
      service.reviewDocument(reviewerId, tutorProfileId, docId, { decision: 'REJECTED', reason: '   ' }),
    ).rejects.toThrow('A reason is required');

    // IDOR: document belonging to another tutor is rejected with 404
    prisma.tutorDocument.findUnique.mockResolvedValueOnce({
      id: docId,
      tutorId: '99999999-9999-4999-8999-999999999999',
    });
    await expect(
      service.reviewDocument(reviewerId, tutorProfileId, docId, { decision: 'APPROVED' }),
    ).rejects.toThrow('Tutor document not found');

    // Valid approval + audit log
    const approved = await service.reviewDocument(reviewerId, tutorProfileId, docId, { decision: 'APPROVED' });
    expect(approved.verificationStatus).toBe('APPROVED');
    expect(authzRepo.auditLogs.some((l) => l.action === 'TUTOR_DOCUMENT_REVIEWED')).toBe(true);

    // Private signed access descriptor
    const access = await service.getDocumentAccess(reviewerId, tutorProfileId, docId);
    expect(access.accessMode).toBe('PRIVATE_SIGNED');
    expect(access.storageReference).toBe('private/tutors/phd.pdf');
    expect(authzRepo.auditLogs.some((l) => l.action === 'TUTOR_DOCUMENT_ACCESSED')).toBe(true);
  });

  describe('HTTP RBAC Enforcement on AdminTutorsController', () => {
    let app: INestApplication;
    let jwtService: JwtService;
    let identityRepo: InMemoryIdentityRepository;
    let authzRepo: InMemoryAuthorizationRepository;
    let superToken: string;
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
        { secret: 'admin-tutors-test-secret-32-chars', expiresIn: 900 },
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
            load: [() => ({ JWT_ACCESS_SECRET: 'admin-tutors-test-secret-32-chars' })],
          }),
          ThrottlerModule.forRoot([{ ttl: 60000, limit: 100 }]),
          PassportModule,
          JwtModule.register({}),
        ],
        controllers: [AdminTutorsController],
        providers: [
          { provide: TutorsService, useValue: {} },
          { provide: AdminTutorManagementService, useValue: deps.service },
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
      studentToken = await tokenFor('student@edu.test', 'STUDENT');
    });

    afterAll(async () => {
      await app.close();
    });

    it('rejects unauthenticated (401) and STUDENT (403) callers, and allows SUPER_ADMIN (200)', async () => {
      await request(app.getHttpServer()).get('/api/v1/admin/tutors/summary').expect(401);
      await request(app.getHttpServer())
        .get('/api/v1/admin/tutors/summary')
        .set('Authorization', `Bearer ${studentToken}`)
        .expect(403);
      await request(app.getHttpServer())
        .get(`/api/v1/admin/tutors/${tutorProfileId}/documents/${docId}/access`)
        .set('Authorization', `Bearer ${studentToken}`)
        .expect(403);

      const res = await request(app.getHttpServer())
        .get('/api/v1/admin/tutors/summary')
        .set('Authorization', `Bearer ${superToken}`)
        .expect(200);
      expect(res.body.data.totalTutors).toBe(21);
    });
  });
});
