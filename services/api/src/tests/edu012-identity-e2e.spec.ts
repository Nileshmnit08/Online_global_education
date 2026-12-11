import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import cookieParser = require('cookie-parser');
import request = require('supertest');
import { GlobalExceptionFilter } from '../common/filters/global-exception.filter';
import { ResponseEnvelopeInterceptor } from '../common/interceptors/response-envelope.interceptor';
import { MockEmailAdapter } from '../integrations/email/adapters/mock-email.adapter';
import { EMAIL_PROVIDER } from '../integrations/email/email-provider.interface';
import { EmailService } from '../integrations/email/email.service';
import { MockSmsAdapter } from '../integrations/sms/adapters/mock-sms.adapter';
import { SMS_PROVIDER } from '../integrations/sms/sms-provider.interface';
import { SmsService } from '../integrations/sms/sms.service';
import { MockStorageAdapter } from '../integrations/storage/mock-storage.adapter';
import { STORAGE_PROVIDER } from '../integrations/storage/storage-provider.interface';
import { AuthorizationController } from '../modules/authorization/authorization.controller';
import { AuthorizationService } from '../modules/authorization/authorization.service';
import { AUTHORIZATION_REPOSITORY } from '../modules/authorization/interfaces/authorization.interfaces';
import { PermissionGuard } from '../modules/authorization/permission.guard';
import { PermissionService } from '../modules/authorization/permission.service';
import { PolicyGuard } from '../modules/authorization/policy.guard';
import { ResourcePolicyEvaluator } from '../modules/authorization/policies/resource-policy.evaluator';
import { RoleService } from '../modules/authorization/role.service';
import { InMemoryAuthorizationRepository } from '../modules/authorization/tests/in-memory-authorization.repository';
import { JwtAuthGuard } from '../modules/identity/guards/jwt-auth.guard';
import { RolesGuard } from '../modules/identity/guards/roles.guard';
import { IdentityController } from '../modules/identity/identity.controller';
import { IdentityService } from '../modules/identity/identity.service';
import { IDENTITY_REPOSITORY } from '../modules/identity/interfaces/identity.interfaces';
import { PASSWORD_RECOVERY_REPOSITORY } from '../modules/identity/password-recovery/interfaces/password-recovery.interfaces';
import { PasswordPolicyService } from '../modules/identity/password-recovery/password-policy.service';
import { PasswordRecoveryController } from '../modules/identity/password-recovery/password-recovery.controller';
import { PasswordRecoveryPolicy } from '../modules/identity/password-recovery/password-recovery.policy';
import { PasswordRecoveryService } from '../modules/identity/password-recovery/password-recovery.service';
import { InMemoryPasswordRecoveryRepository } from '../modules/identity/password-recovery/tests/in-memory-password-recovery.repository';
import { JwtStrategy } from '../modules/identity/strategies/jwt.strategy';
import { InMemoryIdentityRepository } from '../modules/identity/tests/in-memory-identity.repository';
import { VERIFICATION_REPOSITORY } from '../modules/identity/verification/interfaces/verification.interfaces';
import { InMemoryVerificationRepository } from '../modules/identity/verification/tests/in-memory-verification.repository';
import { VerificationController } from '../modules/identity/verification/verification.controller';
import { VerificationPolicy } from '../modules/identity/verification/verification.policy';
import { VerificationService } from '../modules/identity/verification/verification.service';
import { AdminUsersController } from '../modules/users/admin-users.controller';
import { USERS_REPOSITORY } from '../modules/users/interfaces/users.interfaces';
import { ProfileCompletionService } from '../modules/users/profile-completion.service';
import { InMemoryUsersRepository } from '../modules/users/tests/in-memory-users.repository';
import { UsersController } from '../modules/users/users.controller';
import { UsersService } from '../modules/users/users.service';

describe('EDU-012: Integrated Identity End-to-End Journeys (A–E)', () => {
  let app: INestApplication;
  let identityRepo: InMemoryIdentityRepository;
  let authzRepo: InMemoryAuthorizationRepository;
  let emailAdapter: MockEmailAdapter;
  let smsAdapter: MockSmsAdapter;
  let superAdminToken: string;

  beforeAll(async () => {
    identityRepo = new InMemoryIdentityRepository();
    const verifRepo = new InMemoryVerificationRepository(identityRepo);
    const recoveryRepo = new InMemoryPasswordRecoveryRepository(identityRepo);
    authzRepo = new InMemoryAuthorizationRepository();
    const usersRepo = new InMemoryUsersRepository(identityRepo);
    emailAdapter = new MockEmailAdapter();
    smsAdapter = new MockSmsAdapter();

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [
            () => ({
              JWT_ACCESS_SECRET: 'edu012-e2e-access-secret-min-32-chars',
              JWT_ACCESS_TTL_SECONDS: 900,
              JWT_REFRESH_SECRET: 'edu012-e2e-refresh-secret-min-32-chars',
              JWT_REFRESH_TTL_SECONDS: 1209600,
              OTP_EXPIRY_SECONDS: 300,
              OTP_RESEND_COOLDOWN_SECONDS: 60,
              OTP_MAX_ATTEMPTS: 5,
              OTP_MAX_RESENDS: 5,
              EMAIL_VERIFICATION_EXPIRY_SECONDS: 86400,
              VERIFICATION_BASE_URL: 'http://localhost:3001/verify-email',
              PASSWORD_RESET_EXPIRY_SECONDS: 900,
              PASSWORD_RESET_BASE_URL: 'http://localhost:3001/reset-password',
              MOBILE_RECOVERY_ENABLED: 'true',
              PASSWORD_MIN_LENGTH: 12,
              PASSWORD_MAX_LENGTH: 128,
            }),
          ],
        }),
        ThrottlerModule.forRoot([{ ttl: 60000, limit: 200 }]),
        PassportModule,
        JwtModule.register({}),
      ],
      controllers: [
        IdentityController,
        VerificationController,
        PasswordRecoveryController,
        AuthorizationController,
        UsersController,
        AdminUsersController,
      ],
      providers: [
        IdentityService,
        JwtStrategy,
        JwtAuthGuard,
        RolesGuard,
        VerificationPolicy,
        VerificationService,
        PasswordRecoveryPolicy,
        PasswordPolicyService,
        PasswordRecoveryService,
        PermissionService,
        RoleService,
        AuthorizationService,
        ResourcePolicyEvaluator,
        PermissionGuard,
        PolicyGuard,
        ProfileCompletionService,
        UsersService,
        EmailService,
        SmsService,
        { provide: IDENTITY_REPOSITORY, useValue: identityRepo },
        { provide: VERIFICATION_REPOSITORY, useValue: verifRepo },
        { provide: PASSWORD_RECOVERY_REPOSITORY, useValue: recoveryRepo },
        { provide: AUTHORIZATION_REPOSITORY, useValue: authzRepo },
        { provide: USERS_REPOSITORY, useValue: usersRepo },
        { provide: EMAIL_PROVIDER, useValue: emailAdapter },
        { provide: SMS_PROVIDER, useValue: smsAdapter },
        { provide: STORAGE_PROVIDER, useClass: MockStorageAdapter },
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
    app.use(cookieParser());
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await app.init();

    const jwtService = moduleRef.get(JwtService);
    const admin = await identityRepo.createUserWithRoles({
      email: 'super.e2e@example.com',
      normalizedEmail: 'super.e2e@example.com',
      mobileNumber: null,
      normalizedMobile: null,
      passwordHash: 'hash',
      roleCodes: ['SUPER_ADMIN'],
    });
    const adminSess = await identityRepo.createSession({
      userId: admin.id,
      refreshTokenHash: 'h-admin',
      deviceId: null,
      ipAddress: '127.0.0.1',
      expiresAt: new Date(Date.now() + 60000),
    });
    superAdminToken = await jwtService.signAsync(
      { sub: admin.id, sid: adminSess.id, roles: ['SUPER_ADMIN'], type: 'access' },
      { secret: 'edu012-e2e-access-secret-min-32-chars', expiresIn: 900 },
    );
  });

  afterAll(async () => {
    await app.close();
  });

  it('Journey A & B: Student registration -> verification -> profile -> blocked from other student/admin', async () => {
    const reg = await request(app.getHttpServer())
      .post('/api/v1/identity/register')
      .send({
        email: 'journey.student@example.com',
        mobileNumber: '+919800000001',
        password: 'StudentPassphrase#2026',
        role: 'STUDENT',
      })
      .expect(201);

    const token = reg.body.data.accessToken;
    const studentUserId = reg.body.data.user.id;

    // Email & mobile verification
    await request(app.getHttpServer())
      .post('/api/v1/identity/verify/email/send')
      .set('Authorization', `Bearer ${token}`)
      .send({})
      .expect(200);
    const emailTok = emailAdapter.outbox.at(-1)!.textBody.match(/token=([a-f0-9]+)/)![1];
    await request(app.getHttpServer())
      .post('/api/v1/identity/verify/email/confirm')
      .send({ token: emailTok })
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/v1/identity/verify/mobile/send')
      .set('Authorization', `Bearer ${token}`)
      .send({})
      .expect(200);
    const otp = smsAdapter.outbox.at(-1)!.message.match(/\b([0-9]{6})\b/)![1];
    await request(app.getHttpServer())
      .post('/api/v1/identity/verify/mobile/confirm')
      .set('Authorization', `Bearer ${token}`)
      .send({ otp })
      .expect(200);

    // Profile setup & role profile creation
    await request(app.getHttpServer())
      .put('/api/v1/users/me/profile')
      .set('Authorization', `Bearer ${token}`)
      .send({ firstName: 'Ananya', lastName: 'Rao', countryCode: 'IN', city: 'Chennai' })
      .expect(200);

    const rolesRes = await request(app.getHttpServer())
      .get('/api/v1/users/me/roles')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(rolesRes.body.data.studentProfile.academicStatus).toBe('ACTIVE');

    // Register Parent (Journey B) -> cannot access unrelated student's profile
    const parentReg = await request(app.getHttpServer())
      .post('/api/v1/identity/register')
      .send({
        email: 'journey.parent@example.com',
        password: 'ParentPassphrase#2026',
        role: 'PARENT',
      })
      .expect(201);

    await request(app.getHttpServer())
      .get(`/api/v1/users/${studentUserId}/profile`)
      .set('Authorization', `Bearer ${parentReg.body.data.accessToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/admin/users')
      .set('Authorization', `Bearer ${token}`)
      .expect(403);
  });

  it('Journey C & D: Tutor verification status & Multi-role assignment + context switching', async () => {
    const tutorReg = await request(app.getHttpServer())
      .post('/api/v1/identity/register')
      .send({
        email: 'journey.tutor@example.com',
        password: 'TutorPassphrase#2026',
        role: 'TUTOR',
      })
      .expect(201);

    const tutorId = tutorReg.body.data.user.id;
    const tutorToken = tutorReg.body.data.accessToken;

    const tutorRoles = await request(app.getHttpServer())
      .get('/api/v1/users/me/roles')
      .set('Authorization', `Bearer ${tutorToken}`)
      .expect(200);
    expect(tutorRoles.body.data.tutorProfile.verificationStatus).toBe('PENDING');

    // Assign additional PARENT & TUTOR RBAC roles to same user (Journey D)
    const parentRole = (await authzRepo.findRoleByKey('PARENT'))!;
    const tutorRole = (await authzRepo.findRoleByKey('TUTOR'))!;
    await authzRepo.replaceRolePermissions(
      parentRole.id,
      [(await authzRepo.findPermissionsByKeys(['student.view']))[0].id],
    );
    await authzRepo.replaceRolePermissions(
      tutorRole.id,
      [(await authzRepo.findPermissionsByKeys(['course.create']))[0].id],
    );

    await request(app.getHttpServer())
      .post(`/api/v1/authorization/users/${tutorId}/roles`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ roleId: parentRole.id, scopeType: 'PLATFORM' })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/authorization/users/${tutorId}/roles`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ roleId: tutorRole.id, scopeType: 'PLATFORM' })
      .expect(201);

    const ctxParent = await request(app.getHttpServer())
      .get('/api/v1/authorization/me')
      .set('Authorization', `Bearer ${tutorToken}`)
      .set('x-active-role', 'PARENT')
      .expect(200);
    expect(ctxParent.body.data.permissions).toEqual(['student.view']);

    const ctxTutor = await request(app.getHttpServer())
      .get('/api/v1/authorization/me')
      .set('Authorization', `Bearer ${tutorToken}`)
      .set('x-active-role', 'TUTOR')
      .expect(200);
    expect(ctxTutor.body.data.permissions).toEqual(['course.create']);
  });

  it('Journey E: Password recovery revokes previous tokens and allows fresh login', async () => {
    const reg = await request(app.getHttpServer())
      .post('/api/v1/identity/register')
      .send({
        email: 'journey.recover@example.com',
        password: 'InitialPassphrase#2026',
        role: 'STUDENT',
      })
      .expect(201);

    const oldAccess = reg.body.data.accessToken;
    const oldRefresh = reg.body.data.refreshToken;

    await request(app.getHttpServer())
      .post('/api/v1/identity/verify/email/send')
      .set('Authorization', `Bearer ${oldAccess}`)
      .send({})
      .expect(200);
    const verifyTok = emailAdapter.outbox.at(-1)!.textBody.match(/token=([a-f0-9]+)/)![1];
    await request(app.getHttpServer())
      .post('/api/v1/identity/verify/email/confirm')
      .send({ token: verifyTok })
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/v1/identity/password/forgot')
      .send({ identifier: 'journey.recover@example.com' })
      .expect(200);
    const resetTok = emailAdapter.outbox.at(-1)!.textBody.match(/token=([a-f0-9]+)/)![1];

    await request(app.getHttpServer())
      .post('/api/v1/identity/password/reset')
      .send({
        token: resetTok,
        newPassword: 'RecoveredPassphrase#2026',
        confirmPassword: 'RecoveredPassphrase#2026',
      })
      .expect(200);

    // Previous access and refresh tokens must be rejected
    await request(app.getHttpServer())
      .get('/api/v1/identity/me')
      .set('Authorization', `Bearer ${oldAccess}`)
      .expect(401);

    await request(app.getHttpServer())
      .post('/api/v1/identity/refresh')
      .send({ refreshToken: oldRefresh })
      .expect(401);

    // Fresh login succeeds
    await request(app.getHttpServer())
      .post('/api/v1/identity/login')
      .send({
        identifier: 'journey.recover@example.com',
        password: 'RecoveredPassphrase#2026',
      })
      .expect(200);
  });
});
