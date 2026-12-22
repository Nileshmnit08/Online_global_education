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
import { GROUPS_REPOSITORY } from '../../academic/groups/groups.interfaces';
import { InMemoryGroupsRepository } from '../../academic/groups/tests/in-memory-groups.repository';
import { ACADEMIC_REPOSITORY } from '../../academic/interfaces/academic.interfaces';
import { InMemoryAcademicRepository } from '../../academic/tests/in-memory-academic.repository';
import { AUTHORIZATION_REPOSITORY } from '../../authorization/interfaces/authorization.interfaces';
import { PermissionGuard } from '../../authorization/permission.guard';
import { PermissionService } from '../../authorization/permission.service';
import { PolicyGuard } from '../../authorization/policy.guard';
import { ResourcePolicyEvaluator } from '../../authorization/policies/resource-policy.evaluator';
import { InMemoryAuthorizationRepository } from '../../authorization/tests/in-memory-authorization.repository';
import { ENROLMENT_REPOSITORY } from '../../enrolments/interfaces/enrolment.interfaces';
import { InMemoryEnrolmentRepository } from '../../enrolments/tests/in-memory-enrolment.repository';
import { JwtAuthGuard } from '../../identity/guards/jwt-auth.guard';
import { RolesGuard } from '../../identity/guards/roles.guard';
import { IDENTITY_REPOSITORY } from '../../identity/interfaces/identity.interfaces';
import { JwtStrategy } from '../../identity/strategies/jwt.strategy';
import { InMemoryIdentityRepository } from '../../identity/tests/in-memory-identity.repository';
import {
  MockEmailNotificationAdapter,
  MockPushAdapter,
} from '../../notifications/adapters/mock-notification-providers';
import {
  EMAIL_NOTIFICATION_PROVIDER,
  NOTIFICATIONS_REPOSITORY,
  PUSH_NOTIFICATION_PROVIDER,
} from '../../notifications/interfaces/notifications.interfaces';
import { NotificationsService } from '../../notifications/notifications.service';
import { InMemoryNotificationsRepository } from '../../notifications/tests/in-memory-notifications.repository';
import { TUTORS_REPOSITORY } from '../interfaces/tutors.interfaces';
import { AdminTutorsController, TutorsController } from '../tutors.controller';
import { TutorsService } from '../tutors.service';
import { InMemoryTutorsRepository } from './in-memory-tutors.repository';

describe('EDU-025: Tutor Onboarding & Admin Verification API Integration Tests', () => {
  let app: INestApplication;
  let tutorToken: string;
  let adminToken: string;
  let pathwayId: string;
  let subjectId: string;

  beforeAll(async () => {
    const identityRepo = new InMemoryIdentityRepository();
    const authzRepo = new InMemoryAuthorizationRepository();
    const academicRepo = new InMemoryAcademicRepository();
    const tutorsRepo = new InMemoryTutorsRepository();

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [() => ({ JWT_ACCESS_SECRET: 'edu025-int-access-secret-min-32-chars' })],
        }),
        ThrottlerModule.forRoot([{ ttl: 60000, limit: 100 }]),
        PassportModule,
        JwtModule.register({}),
      ],
      controllers: [TutorsController, AdminTutorsController],
      providers: [
        TutorsService,
        NotificationsService,
        JwtStrategy,
        PermissionService,
        ResourcePolicyEvaluator,
        { provide: IDENTITY_REPOSITORY, useValue: identityRepo },
        { provide: AUTHORIZATION_REPOSITORY, useValue: authzRepo },
        { provide: ACADEMIC_REPOSITORY, useValue: academicRepo },
        { provide: ENROLMENT_REPOSITORY, useClass: InMemoryEnrolmentRepository },
        { provide: GROUPS_REPOSITORY, useClass: InMemoryGroupsRepository },
        { provide: NOTIFICATIONS_REPOSITORY, useClass: InMemoryNotificationsRepository },
        { provide: PUSH_NOTIFICATION_PROVIDER, useClass: MockPushAdapter },
        { provide: EMAIL_NOTIFICATION_PROVIDER, useClass: MockEmailNotificationAdapter },
        { provide: TUTORS_REPOSITORY, useValue: tutorsRepo },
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

    const pathway = await academicRepo.createPathway({
      pathwayCode: 'DAIRY',
      pathwayName: 'Dairy Education',
      pathwayType: 'PROFESSIONAL',
      description: null,
      progressionModel: 'LEVEL',
      isActive: true,
    });
    const subject = await academicRepo.createSubject({
      code: 'NUTR',
      name: 'Animal Nutrition',
      subjectCategory: 'DAIRY',
      description: null,
      isActive: true,
    });
    pathwayId = pathway.id;
    subjectId = subject.id;

    const tut = await identityRepo.createUserWithRoles({
      email: 'edu025.tutor@example.com',
      normalizedEmail: 'edu025.tutor@example.com',
      mobileNumber: null,
      normalizedMobile: null,
      passwordHash: 'hash',
      roleCodes: ['TUTOR'],
    });
    const adm = await identityRepo.createUserWithRoles({
      email: 'edu025.admin@example.com',
      normalizedEmail: 'edu025.admin@example.com',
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
        { secret: 'edu025-int-access-secret-min-32-chars', expiresIn: 900 },
      );
    };

    tutorToken = await sign(tut.id, ['TUTOR']);
    adminToken = await sign(adm.id, ['PLATFORM_ADMIN']);
  });

  afterAll(async () => {
    await app.close();
  });

  it('runs end-to-end tutor onboarding, blocks tutor self-approval, and supports admin review', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/tutors/me/onboarding')
      .set('Authorization', `Bearer ${tutorToken}`)
      .send({ categoryCodes: ['DAIRY_EXPERT'] })
      .expect(201);

    const profileRes = await request(app.getHttpServer())
      .put('/api/v1/tutors/me/profile')
      .set('Authorization', `Bearer ${tutorToken}`)
      .send({ professionalDisplayName: 'Dr. Anand Kulkarni', headline: 'Dairy Specialist' })
      .expect(200);
    const ownTutorId: string = profileRes.body.data.profile.id;

    await request(app.getHttpServer())
      .post('/api/v1/tutors/me/qualifications')
      .set('Authorization', `Bearer ${tutorToken}`)
      .send({ qualificationName: 'MVSc', institutionName: 'NDRI Karnal', completionYear: 2015 })
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/v1/tutors/me/expertise')
      .set('Authorization', `Bearer ${tutorToken}`)
      .send({ educationPathwayId: pathwayId, subjectId, experienceYears: 7 })
      .expect(201);

    await request(app.getHttpServer())
      .put('/api/v1/tutors/me/languages')
      .set('Authorization', `Bearer ${tutorToken}`)
      .send({ languages: [{ languageCode: 'en', proficiencyLevel: 'FLUENT', isPrimary: true }] })
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/v1/tutors/me/documents')
      .set('Authorization', `Bearer ${tutorToken}`)
      .send({
        documentType: 'DEGREE_CERTIFICATE',
        documentName: 'mvsc.pdf',
        storageReference: `private/tutors/${ownTutorId}/mvsc.pdf`,
        mimeType: 'application/pdf',
        fileSize: 2048,
      })
      .expect(201);

    const submitRes = await request(app.getHttpServer())
      .post('/api/v1/tutors/me/submit')
      .set('Authorization', `Bearer ${tutorToken}`)
      .send({ declarationAccepted: true })
      .expect(201);
    const tutorId = submitRes.body.data.tutorId;

    // Tutor cannot call admin approve endpoint
    await request(app.getHttpServer())
      .post(`/api/v1/admin/tutors/${tutorId}/approve`)
      .set('Authorization', `Bearer ${tutorToken}`)
      .send({})
      .expect(403);

    // Admin approves
    const approveRes = await request(app.getHttpServer())
      .post(`/api/v1/admin/tutors/${tutorId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reviewNotes: 'Credentials verified' })
      .expect(201);
    expect(approveRes.body.data.verificationStatus).toBe('APPROVED');

    const histRes = await request(app.getHttpServer())
      .get(`/api/v1/admin/tutors/${tutorId}/verification-history`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(histRes.body.data.reviews).toHaveLength(1);
  });

  // EDU-ADMIN-USERS-002. Runs after the test above, which leaves the tutor approved.
  describe('admin review list and decisions over HTTP', () => {
    const asAdmin = (req: request.Test) => req.set('Authorization', `Bearer ${adminToken}`);
    const list = (query = '') => asAdmin(request(app.getHttpServer()).get(`/api/v1/admin/tutors/applications${query}`));
    const decide = (id: string, action: string, body: object) =>
      asAdmin(request(app.getHttpServer()).post(`/api/v1/admin/tutors/${id}/${action}`)).send(body);

    it('is closed to anonymous callers and to tutors', async () => {
      await request(app.getHttpServer()).get('/api/v1/admin/tutors/applications').expect(401);
      await request(app.getHttpServer()).get('/api/v1/admin/tutors/applications').set('Authorization', `Bearer ${tutorToken}`).expect(403);
      await request(app.getHttpServer()).post(`/api/v1/admin/tutors/${randomUuid()}/reject`).set('Authorization', `Bearer ${tutorToken}`).send({ reviewNotes: 'A valid reason' }).expect(403);
    });

    it('pages the list, rejects unbounded page sizes and unknown statuses, and returns counts', async () => {
      const page = await list('?limit=1&offset=0').expect(200);
      expect(page.body.data).toMatchObject({ limit: 1, offset: 0, total: 1 });
      expect(page.body.data.applications).toHaveLength(1);
      expect(page.body.data.counts).toMatchObject({ ALL: 1, APPROVED: 1, SUBMITTED: 0 });
      expect(page.body.data.applications[0]).toMatchObject({ professionalDisplayName: 'Dr. Anand Kulkarni', headline: 'Dairy Specialist', verificationStatus: 'APPROVED' });
      await list('?limit=1000').expect(400);
      await list('?limit=0').expect(400);
      await list('?offset=-1').expect(400);
      await list('?status=NOPE').expect(400);
      const none = await list('?status=REJECTED').expect(200);
      expect(none.body.data).toMatchObject({ total: 0, applications: [] });
    });

    it('refuses reject and suspend without a reason, and decisions the status does not allow', async () => {
      const id = (await list().expect(200)).body.data.applications[0].id;
      await decide(id, 'reject', {}).expect(400);
      await decide(id, 'reject', { reviewNotes: '   ' }).expect(400);
      await decide(id, 'suspend', {}).expect(400);
      // Already approved: approving or rejecting again is a conflict, not a second decision.
      await decide(id, 'approve', {}).expect(409);
      await decide(id, 'reject', { reviewNotes: 'A valid reason' }).expect(409);
      const history = await asAdmin(request(app.getHttpServer()).get(`/api/v1/admin/tutors/${id}/verification-history`)).expect(200);
      expect(history.body.data.reviews).toHaveLength(1); // none of the refused attempts left a trace
    });

    it('suspends an approved tutor with a reason, once, and records it', async () => {
      const id = (await list().expect(200)).body.data.applications[0].id;
      const ok = await decide(id, 'suspend', { reviewNotes: 'Policy breach confirmed' }).expect(201);
      expect(ok.body.data.verificationStatus).toBe('SUSPENDED');
      await decide(id, 'suspend', { reviewNotes: 'Policy breach confirmed' }).expect(409);
      const history = await asAdmin(request(app.getHttpServer()).get(`/api/v1/admin/tutors/${id}/verification-history`)).expect(200);
      expect(history.body.data.reviews).toHaveLength(2);
      expect(history.body.data.reviews[0]).toMatchObject({ reviewStatus: 'SUSPENDED', reviewNotes: 'Policy breach confirmed' });
      expect((await list('?status=SUSPENDED').expect(200)).body.data.total).toBe(1);
    });
  });
});

function randomUuid() {
  return '8d0b5c1e-5b0e-4c1b-9d0e-0a1b2c3d4e5f';
}
