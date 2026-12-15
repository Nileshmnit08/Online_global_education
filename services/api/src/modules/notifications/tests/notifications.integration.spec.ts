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
} from '../adapters/mock-notification-providers';
import {
  EMAIL_NOTIFICATION_PROVIDER,
  NOTIFICATIONS_REPOSITORY,
  PUSH_NOTIFICATION_PROVIDER,
} from '../interfaces/notifications.interfaces';
import {
  AdminAnnouncementsController,
  StudentNotificationsController,
} from '../notifications.controller';
import { PrismaService } from '../../../database/prisma.service';
import { AnnouncementAccessService } from '../announcement-access.service';
import { NotificationSyncService } from '../notification-sync.service';
import { NotificationsService } from '../notifications.service';
import { InMemoryNotificationsRepository } from './in-memory-notifications.repository';

describe('EDU-023: Student Notifications & Announcements API Integration Tests', () => {
  let app: INestApplication;
  let studentAToken: string;
  let studentBToken: string;
  let adminToken: string;
  let notificationsService: NotificationsService;
  let studentAId: string;

  beforeAll(async () => {
    const identityRepo = new InMemoryIdentityRepository();
    const authzRepo = new InMemoryAuthorizationRepository();
    const enrolmentRepo = new InMemoryEnrolmentRepository();
    const groupsRepo = new InMemoryGroupsRepository();
    const notificationsRepo = new InMemoryNotificationsRepository();

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [() => ({ JWT_ACCESS_SECRET: 'edu023-int-access-secret-min-32-chars' })],
        }),
        ThrottlerModule.forRoot([{ ttl: 60000, limit: 100 }]),
        PassportModule,
        JwtModule.register({}),
      ],
      controllers: [StudentNotificationsController, AdminAnnouncementsController],
      providers: [
        NotificationsService,
        AnnouncementAccessService,
        NotificationSyncService,
        // No database here: event sources fail safely and announcement reach has no rows.
        { provide: PrismaService, useValue: { notification: { findMany: async () => [] } } },
        JwtStrategy,
        PermissionService,
        ResourcePolicyEvaluator,
        { provide: IDENTITY_REPOSITORY, useValue: identityRepo },
        { provide: AUTHORIZATION_REPOSITORY, useValue: authzRepo },
        { provide: ENROLMENT_REPOSITORY, useValue: enrolmentRepo },
        { provide: GROUPS_REPOSITORY, useValue: groupsRepo },
        { provide: NOTIFICATIONS_REPOSITORY, useValue: notificationsRepo },
        { provide: PUSH_NOTIFICATION_PROVIDER, useClass: MockPushAdapter },
        { provide: EMAIL_NOTIFICATION_PROVIDER, useClass: MockEmailNotificationAdapter },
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

    notificationsService = moduleRef.get(NotificationsService);

    const sA = await identityRepo.createUserWithRoles({
      email: 'edu023.a@example.com',
      normalizedEmail: 'edu023.a@example.com',
      mobileNumber: null,
      normalizedMobile: null,
      passwordHash: 'hash',
      roleCodes: ['STUDENT'],
    });
    const sB = await identityRepo.createUserWithRoles({
      email: 'edu023.b@example.com',
      normalizedEmail: 'edu023.b@example.com',
      mobileNumber: null,
      normalizedMobile: null,
      passwordHash: 'hash',
      roleCodes: ['STUDENT'],
    });
    const adm = await identityRepo.createUserWithRoles({
      email: 'edu023.adm@example.com',
      normalizedEmail: 'edu023.adm@example.com',
      mobileNumber: null,
      normalizedMobile: null,
      passwordHash: 'hash',
      roleCodes: ['PLATFORM_ADMIN'],
    });
    studentAId = sA.id;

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
        { secret: 'edu023-int-access-secret-min-32-chars', expiresIn: 900 },
      );
    };

    studentAToken = await sign(sA.id, ['STUDENT']);
    studentBToken = await sign(sB.id, ['STUDENT']);
    adminToken = await sign(adm.id, ['PLATFORM_ADMIN']);
  });

  afterAll(async () => {
    await app.close();
  });

  it('supports student inbox, device registration, admin announcements, and security isolation', async () => {
    // Student cannot create admin announcement
    await request(app.getHttpServer())
      .post('/api/v1/admin/announcements')
      .set('Authorization', `Bearer ${studentAToken}`)
      .send({ title: 'Unauthorized', message: 'Blocked', targetType: 'ALL_STUDENTS' })
      .expect(403);

    // Admin creates & publishes announcement
    const annRes = await request(app.getHttpServer())
      .post('/api/v1/admin/announcements')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Academic Calendar Published',
        message: 'Check term dates',
        targetType: 'ALL_STUDENTS',
      })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/admin/announcements/${annRes.body.data.id}/publish`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(201);

    const feedRes = await request(app.getHttpServer())
      .get('/api/v1/students/me/announcements')
      .set('Authorization', `Bearer ${studentAToken}`)
      .expect(200);
    expect(feedRes.body.data.announcements).toHaveLength(1);

    // Register device without exposing token
    const devRes = await request(app.getHttpServer())
      .post('/api/v1/students/me/devices')
      .set('Authorization', `Bearer ${studentAToken}`)
      .send({
        deviceId: 'pixel-9',
        platform: 'ANDROID',
        deviceToken: 'valid-fcm-token-123456',
      })
      .expect(201);
    expect(devRes.body.data.deviceToken).toBeUndefined();

    // Dispatch notification and verify inbox + cross-student isolation
    const { notification } = await notificationsService.dispatchNotification({
      recipientUserId: studentAId,
      notificationType: 'EXAM_SCHEDULE',
      category: 'EXAMINATION',
      title: 'Physics Exam Scheduled',
      message: 'Friday at 10 AM',
      sourceModule: 'EXAMINATIONS',
    });

    const unreadRes = await request(app.getHttpServer())
      .get('/api/v1/students/me/notifications/unread-count')
      .set('Authorization', `Bearer ${studentAToken}`)
      .expect(200);
    expect(unreadRes.body.data.unreadCount).toBe(1);

    await request(app.getHttpServer())
      .get(`/api/v1/students/me/notifications/${notification.id}`)
      .set('Authorization', `Bearer ${studentBToken}`)
      .expect(404); // the same answer as for one that does not exist

    await request(app.getHttpServer())
      .post(`/api/v1/students/me/notifications/${notification.id}/read`)
      .set('Authorization', `Bearer ${studentAToken}`)
      .expect(201);

    const afterRead = await request(app.getHttpServer())
      .get('/api/v1/students/me/notifications/unread-count')
      .set('Authorization', `Bearer ${studentAToken}`)
      .expect(200);
    expect(afterRead.body.data.unreadCount).toBe(0);
  });
});
