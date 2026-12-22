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
import { GROUPS_REPOSITORY } from '../../../academic/groups/groups.interfaces';
import { InMemoryGroupsRepository } from '../../../academic/groups/tests/in-memory-groups.repository';
import { AUTHORIZATION_REPOSITORY } from '../../../authorization/interfaces/authorization.interfaces';
import { PermissionGuard } from '../../../authorization/permission.guard';
import { PermissionService } from '../../../authorization/permission.service';
import { PolicyGuard } from '../../../authorization/policy.guard';
import { ResourcePolicyEvaluator } from '../../../authorization/policies/resource-policy.evaluator';
import { InMemoryAuthorizationRepository } from '../../../authorization/tests/in-memory-authorization.repository';
import { ENROLMENT_REPOSITORY } from '../../../enrolments/interfaces/enrolment.interfaces';
import { InMemoryEnrolmentRepository } from '../../../enrolments/tests/in-memory-enrolment.repository';
import { JwtAuthGuard } from '../../../identity/guards/jwt-auth.guard';
import { RolesGuard } from '../../../identity/guards/roles.guard';
import { IDENTITY_REPOSITORY } from '../../../identity/interfaces/identity.interfaces';
import { JwtStrategy } from '../../../identity/strategies/jwt.strategy';
import { InMemoryIdentityRepository } from '../../../identity/tests/in-memory-identity.repository';
import {
  MockEmailNotificationAdapter,
  MockPushAdapter,
} from '../../../notifications/adapters/mock-notification-providers';
import {
  EMAIL_NOTIFICATION_PROVIDER,
  NOTIFICATIONS_REPOSITORY,
  PUSH_NOTIFICATION_PROVIDER,
} from '../../../notifications/interfaces/notifications.interfaces';
import { NotificationsService } from '../../../notifications/notifications.service';
import { InMemoryNotificationsRepository } from '../../../notifications/tests/in-memory-notifications.repository';
import { PARENTS_REPOSITORY } from '../../../parents/interfaces/parents.interfaces';
import { InMemoryParentsRepository } from '../../../parents/tests/in-memory-parents.repository';
import { InMemoryTutorDiscoveryRepository } from '../../discovery/tests/in-memory-tutor-discovery.repository';
import { TUTOR_DISCOVERY_REPOSITORY } from '../../discovery/tutor-discovery.interfaces';
import { TUTORS_REPOSITORY } from '../../interfaces/tutors.interfaces';
import { InMemoryTutorsRepository } from '../../tests/in-memory-tutors.repository';
import {
  AdminTutorCommunicationController,
  ParentTutorEnquiriesController,
  StudentTutorEnquiriesController,
  TutorConsultationsController,
  TutorEnquiriesInboxController,
} from '../tutor-communication.controller';
import { TUTOR_COMMUNICATION_REPOSITORY } from '../tutor-communication.interfaces';
import { StudentTutorAccess } from '../ask-tutor/student-tutor-access';
import { TutorCommunicationService } from '../tutor-communication.service';
import { InMemoryTutorCommunicationRepository } from './in-memory-tutor-communication.repository';

describe('EDU-029: Tutor Enquiries, Messaging & Moderation API Integration Tests', () => {
  let app: INestApplication;
  let studentToken: string;
  let otherStudentToken: string;
  let tutorToken: string;
  let adminToken: string;
  let tutorId: string;

  beforeAll(async () => {
    const identityRepo = new InMemoryIdentityRepository();
    const authzRepo = new InMemoryAuthorizationRepository();
    const tutorsRepo = new InMemoryTutorsRepository();
    const discoveryRepo = new InMemoryTutorDiscoveryRepository();
    const parentsRepo = new InMemoryParentsRepository();
    const commRepo = new InMemoryTutorCommunicationRepository();

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [() => ({ JWT_ACCESS_SECRET: 'edu029-int-access-secret-min-32-chars' })],
        }),
        ThrottlerModule.forRoot([{ ttl: 60000, limit: 100 }]),
        PassportModule,
        JwtModule.register({}),
      ],
      controllers: [
        StudentTutorEnquiriesController,
        ParentTutorEnquiriesController,
        TutorEnquiriesInboxController,
        TutorConsultationsController,
        AdminTutorCommunicationController,
      ],
      providers: [
        TutorCommunicationService,
        { provide: StudentTutorAccess, useValue: { authorizedPairs: async () => [{ subjectId: null }] } },
        NotificationsService,
        JwtStrategy,
        PermissionService,
        ResourcePolicyEvaluator,
        { provide: IDENTITY_REPOSITORY, useValue: identityRepo },
        { provide: AUTHORIZATION_REPOSITORY, useValue: authzRepo },
        { provide: ENROLMENT_REPOSITORY, useClass: InMemoryEnrolmentRepository },
        { provide: GROUPS_REPOSITORY, useClass: InMemoryGroupsRepository },
        { provide: NOTIFICATIONS_REPOSITORY, useClass: InMemoryNotificationsRepository },
        { provide: PUSH_NOTIFICATION_PROVIDER, useClass: MockPushAdapter },
        { provide: EMAIL_NOTIFICATION_PROVIDER, useClass: MockEmailNotificationAdapter },
        { provide: PARENTS_REPOSITORY, useValue: parentsRepo },
        { provide: TUTORS_REPOSITORY, useValue: tutorsRepo },
        { provide: TUTOR_DISCOVERY_REPOSITORY, useValue: discoveryRepo },
        { provide: TUTOR_COMMUNICATION_REPOSITORY, useValue: commRepo },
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
      email: 'edu029.tut@example.com',
      normalizedEmail: 'edu029.tut@example.com',
      mobileNumber: null,
      normalizedMobile: null,
      passwordHash: 'hash',
      roleCodes: ['TUTOR'],
    });
    const profile = await tutorsRepo.upsertProfile(tut.id, {
      verificationStatus: 'APPROVED',
      professionalDisplayName: 'Dr. Nair',
    });
    tutorId = profile.id;
    await discoveryRepo.upsertPublicSettings(tutorId, {
      publicationStatus: 'PUBLISHED',
      seoSlug: 'dr-nair',
    });

    const s1 = await identityRepo.createUserWithRoles({
      email: 'edu029.s1@example.com',
      normalizedEmail: 'edu029.s1@example.com',
      mobileNumber: null,
      normalizedMobile: null,
      passwordHash: 'hash',
      roleCodes: ['STUDENT'],
    });
    const s2 = await identityRepo.createUserWithRoles({
      email: 'edu029.s2@example.com',
      normalizedEmail: 'edu029.s2@example.com',
      mobileNumber: null,
      normalizedMobile: null,
      passwordHash: 'hash',
      roleCodes: ['STUDENT'],
    });
    const adm = await identityRepo.createUserWithRoles({
      email: 'edu029.adm@example.com',
      normalizedEmail: 'edu029.adm@example.com',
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
        { secret: 'edu029-int-access-secret-min-32-chars', expiresIn: 900 },
      );
    };

    tutorToken = await sign(tut.id, ['TUTOR']);
    studentToken = await sign(s1.id, ['STUDENT']);
    otherStudentToken = await sign(s2.id, ['STUDENT']);
    adminToken = await sign(adm.id, ['PLATFORM_ADMIN']);
  });

  afterAll(async () => {
    await app.close();
  });

  it('runs student enquiry, tutor reply, consultation request, reporting, and moderation restriction', async () => {
    const enqRes = await request(app.getHttpServer())
      .post('/api/v1/students/me/tutor-enquiries')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        tutorId,
        enquiryCategory: 'SUBJECT_SUPPORT',
        message: 'Need help with Dairy Nutrition',
      })
      .expect(201);
    const enquiryId = enqRes.body.data.enquiry.id;
    const conversationId = enqRes.body.data.conversation.id;

    // Other student blocked
    await request(app.getHttpServer())
      .get(`/api/v1/students/me/tutor-enquiries/${enquiryId}/messages`)
      .set('Authorization', `Bearer ${otherStudentToken}`)
      .expect(403);

    // Tutor responds
    await request(app.getHttpServer())
      .post(`/api/v1/tutors/me/enquiries/${enquiryId}/messages`)
      .set('Authorization', `Bearer ${tutorToken}`)
      .send({ messageText: 'Happy to help! Let us schedule a consultation.' })
      .expect(201);

    // Consultation request + accept
    const consultRes = await request(app.getHttpServer())
      .post('/api/v1/tutor-consultations')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        enquiryId,
        preferredStartAt: '2026-12-20T09:00:00Z',
        preferredEndAt: '2026-12-20T09:20:00Z',
        timezone: 'Asia/Kolkata',
      })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/tutor-consultations/${consultRes.body.data.id}/accept`)
      .set('Authorization', `Bearer ${tutorToken}`)
      .send({ tutorResponse: 'Confirmed for consultation' })
      .expect(201);

    // Report & admin restrict -> blocks subsequent messages
    const repRes = await request(app.getHttpServer())
      .post(`/api/v1/students/me/tutor-enquiries/${enquiryId}/report`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ reportCategory: 'SPAM', reportDescription: 'Test report' })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/admin/tutor-communication/conversations/${conversationId}/restrict`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/admin/tutor-communication/reports/${repRes.body.data.id}/resolve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ resolutionNotes: 'Conversation restricted' })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/students/me/tutor-enquiries/${enquiryId}/messages`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ messageText: 'Should be blocked' })
      .expect(403);
  });
});
