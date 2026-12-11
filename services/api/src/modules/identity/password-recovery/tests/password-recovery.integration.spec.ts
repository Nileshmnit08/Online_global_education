import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import cookieParser = require('cookie-parser');
import request = require('supertest');
import { GlobalExceptionFilter } from '../../../../common/filters/global-exception.filter';
import { ResponseEnvelopeInterceptor } from '../../../../common/interceptors/response-envelope.interceptor';
import { MockEmailAdapter } from '../../../../integrations/email/adapters/mock-email.adapter';
import { EMAIL_PROVIDER } from '../../../../integrations/email/email-provider.interface';
import { EmailService } from '../../../../integrations/email/email.service';
import { MockSmsAdapter } from '../../../../integrations/sms/adapters/mock-sms.adapter';
import { SMS_PROVIDER } from '../../../../integrations/sms/sms-provider.interface';
import { SmsService } from '../../../../integrations/sms/sms.service';
import { JwtAuthGuard } from '../../guards/jwt-auth.guard';
import { RolesGuard } from '../../guards/roles.guard';
import { IdentityController } from '../../identity.controller';
import { IdentityService } from '../../identity.service';
import { IDENTITY_REPOSITORY } from '../../interfaces/identity.interfaces';
import { JwtStrategy } from '../../strategies/jwt.strategy';
import { InMemoryIdentityRepository } from '../../tests/in-memory-identity.repository';
import { VERIFICATION_REPOSITORY } from '../../verification/interfaces/verification.interfaces';
import { InMemoryVerificationRepository } from '../../verification/tests/in-memory-verification.repository';
import { VerificationController } from '../../verification/verification.controller';
import { VerificationPolicy } from '../../verification/verification.policy';
import { VerificationService } from '../../verification/verification.service';
import { PASSWORD_RECOVERY_REPOSITORY } from '../interfaces/password-recovery.interfaces';
import { PasswordPolicyService } from '../password-policy.service';
import { PasswordRecoveryController } from '../password-recovery.controller';
import { PasswordRecoveryPolicy } from '../password-recovery.policy';
import { PasswordRecoveryService } from '../password-recovery.service';
import { InMemoryPasswordRecoveryRepository } from './in-memory-password-recovery.repository';

describe('Password Recovery API Integration & Regression Tests', () => {
  let app: INestApplication;
  let emailAdapter: MockEmailAdapter;

  beforeAll(async () => {
    const identityRepo = new InMemoryIdentityRepository();
    const verifRepo = new InMemoryVerificationRepository(identityRepo);
    const recoveryRepo = new InMemoryPasswordRecoveryRepository(identityRepo);
    emailAdapter = new MockEmailAdapter();
    const smsAdapter = new MockSmsAdapter();

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [
            () => ({
              JWT_ACCESS_SECRET: 'rec-int-access-secret-min-32-chars',
              JWT_ACCESS_TTL_SECONDS: 900,
              JWT_REFRESH_SECRET: 'rec-int-refresh-secret-min-32-chars',
              JWT_REFRESH_TTL_SECONDS: 1209600,
              PASSWORD_RESET_EXPIRY_SECONDS: 900,
              PASSWORD_RESET_BASE_URL: 'http://localhost:3001/reset-password',
              MOBILE_RECOVERY_ENABLED: 'true',
              PASSWORD_MIN_LENGTH: 12,
              PASSWORD_MAX_LENGTH: 128,
              OTP_EXPIRY_SECONDS: 300,
              OTP_RESEND_COOLDOWN_SECONDS: 60,
              OTP_MAX_ATTEMPTS: 5,
              OTP_MAX_RESENDS: 5,
              EMAIL_VERIFICATION_EXPIRY_SECONDS: 86400,
              VERIFICATION_BASE_URL: 'http://localhost:3001/verify-email',
            }),
          ],
        }),
        ThrottlerModule.forRoot([{ ttl: 60000, limit: 100 }]),
        PassportModule,
        JwtModule.register({}),
      ],
      controllers: [
        IdentityController,
        VerificationController,
        PasswordRecoveryController,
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
        EmailService,
        SmsService,
        { provide: IDENTITY_REPOSITORY, useValue: identityRepo },
        { provide: VERIFICATION_REPOSITORY, useValue: verifRepo },
        { provide: PASSWORD_RECOVERY_REPOSITORY, useValue: recoveryRepo },
        { provide: EMAIL_PROVIDER, useValue: emailAdapter },
        { provide: SMS_PROVIDER, useValue: smsAdapter },
        { provide: APP_GUARD, useClass: ThrottlerGuard },
        { provide: APP_GUARD, useClass: JwtAuthGuard },
        { provide: APP_GUARD, useClass: RolesGuard },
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
  });

  afterAll(async () => {
    await app.close();
  });

  it('completes end-to-end recovery, revokes old sessions, preserves roles, and exposes own security events', async () => {
    // 1. Register & verify email
    const reg = await request(app.getHttpServer())
      .post('/api/v1/identity/register')
      .send({
        email: 'recover.me@example.com',
        password: 'OldPassphrase#2026',
        role: 'TUTOR',
      })
      .expect(201);

    const oldAccessToken = reg.body.data.accessToken;
    const oldRefreshToken = reg.body.data.refreshToken;

    await request(app.getHttpServer())
      .post('/api/v1/identity/verify/email/send')
      .set('Authorization', `Bearer ${oldAccessToken}`)
      .send({})
      .expect(200);

    const verifyToken = emailAdapter.outbox[0].textBody.match(/token=([a-f0-9]+)/)![1];
    await request(app.getHttpServer())
      .post('/api/v1/identity/verify/email/confirm')
      .send({ token: verifyToken })
      .expect(200);

    // 2. Request forgot password
    await request(app.getHttpServer())
      .post('/api/v1/identity/password/forgot')
      .send({ identifier: 'recover.me@example.com' })
      .expect(200);

    const resetToken = emailAdapter.outbox[1].textBody.match(/token=([a-f0-9]+)/)![1];

    // 3. Validate & reset password
    const valRes = await request(app.getHttpServer())
      .post('/api/v1/identity/password/reset/validate')
      .send({ token: resetToken })
      .expect(200);
    expect(valRes.body.data.valid).toBe(true);

    await request(app.getHttpServer())
      .post('/api/v1/identity/password/reset')
      .send({
        token: resetToken,
        newPassword: 'BrandNewPassphrase#2026',
        confirmPassword: 'BrandNewPassphrase#2026',
      })
      .expect(200);

    // 4. Old access and refresh tokens must now be rejected
    await request(app.getHttpServer())
      .get('/api/v1/identity/me')
      .set('Authorization', `Bearer ${oldAccessToken}`)
      .expect(401);

    await request(app.getHttpServer())
      .post('/api/v1/identity/refresh')
      .send({ refreshToken: oldRefreshToken })
      .expect(401);

    // 5. Login with new password preserves roles & allows viewing own security events
    const loginRes = await request(app.getHttpServer())
      .post('/api/v1/identity/login')
      .send({
        identifier: 'recover.me@example.com',
        password: 'BrandNewPassphrase#2026',
      })
      .expect(200);

    expect(loginRes.body.data.user.roles).toEqual(['TUTOR']);

    const eventsRes = await request(app.getHttpServer())
      .get('/api/v1/identity/password/security-events')
      .set('Authorization', `Bearer ${loginRes.body.data.accessToken}`)
      .expect(200);

    expect(eventsRes.body.data.length).toBeGreaterThanOrEqual(2);
  });
});
