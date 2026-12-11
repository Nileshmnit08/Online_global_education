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
import { VERIFICATION_REPOSITORY } from '../interfaces/verification.interfaces';
import { VerificationController } from '../verification.controller';
import { VerificationPolicy } from '../verification.policy';
import { VerificationService } from '../verification.service';
import { InMemoryVerificationRepository } from './in-memory-verification.repository';

describe('Verification API Integration Tests', () => {
  let app: INestApplication;
  let identityRepo: InMemoryIdentityRepository;
  let emailAdapter: MockEmailAdapter;
  let smsAdapter: MockSmsAdapter;

  beforeAll(async () => {
    identityRepo = new InMemoryIdentityRepository();
    const verifRepo = new InMemoryVerificationRepository(identityRepo);
    emailAdapter = new MockEmailAdapter();
    smsAdapter = new MockSmsAdapter();

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [
            () => ({
              JWT_ACCESS_SECRET: 'verif-int-access-secret-min-32-chars',
              JWT_ACCESS_TTL_SECONDS: 900,
              JWT_REFRESH_SECRET: 'verif-int-refresh-secret-min-32-chars',
              JWT_REFRESH_TTL_SECONDS: 1209600,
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
      controllers: [IdentityController, VerificationController],
      providers: [
        IdentityService,
        JwtStrategy,
        JwtAuthGuard,
        RolesGuard,
        VerificationPolicy,
        VerificationService,
        EmailService,
        SmsService,
        { provide: IDENTITY_REPOSITORY, useValue: identityRepo },
        { provide: VERIFICATION_REPOSITORY, useValue: verifRepo },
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

  it('completes end-to-end email and mobile verification flows', async () => {
    const reg = await request(app.getHttpServer())
      .post('/api/v1/identity/register')
      .send({
        email: 'e2e.verify@example.com',
        mobileNumber: '+447911123456',
        password: 'StrongPassword#2026',
        role: 'STUDENT',
      })
      .expect(201);

    const token = reg.body.data.accessToken;

    // 1. Check initial status
    const status1 = await request(app.getHttpServer())
      .get('/api/v1/identity/verify/status')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(status1.body.data.emailStatus).toBe('PENDING');
    expect(status1.body.data.mobileStatus).toBe('PENDING');

    // 2. Send & confirm email verification
    await request(app.getHttpServer())
      .post('/api/v1/identity/verify/email/send')
      .set('Authorization', `Bearer ${token}`)
      .send({})
      .expect(200);

    const emailToken = emailAdapter.outbox[0].textBody.match(/token=([a-f0-9]+)/)![1];

    await request(app.getHttpServer())
      .post('/api/v1/identity/verify/email/confirm')
      .send({ token: emailToken })
      .expect(200);

    // 3. Send & confirm mobile OTP
    await request(app.getHttpServer())
      .post('/api/v1/identity/verify/mobile/send')
      .set('Authorization', `Bearer ${token}`)
      .send({})
      .expect(200);

    const otp = smsAdapter.outbox[0].message.match(/\b([0-9]{6})\b/)![1];

    await request(app.getHttpServer())
      .post('/api/v1/identity/verify/mobile/confirm')
      .set('Authorization', `Bearer ${token}`)
      .send({ otp })
      .expect(200);

    // 4. Verify final status
    const status2 = await request(app.getHttpServer())
      .get('/api/v1/identity/verify/status')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(status2.body.data.emailStatus).toBe('VERIFIED');
    expect(status2.body.data.mobileStatus).toBe('VERIFIED');
  });
});
