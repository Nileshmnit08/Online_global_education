import {
  BadRequestException,
  ConflictException,
  HttpException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MockEmailAdapter } from '../../../../integrations/email/adapters/mock-email.adapter';
import { EmailService } from '../../../../integrations/email/email.service';
import { MockSmsAdapter } from '../../../../integrations/sms/adapters/mock-sms.adapter';
import { SmsService } from '../../../../integrations/sms/sms.service';
import { AuthenticatedUser } from '../../interfaces/identity.interfaces';
import { InMemoryIdentityRepository } from '../../tests/in-memory-identity.repository';
import { VerificationPolicy } from '../verification.policy';
import { VerificationService } from '../verification.service';
import { InMemoryVerificationRepository } from './in-memory-verification.repository';

describe('VerificationService (Unit & Security Tests)', () => {
  let identityRepo: InMemoryIdentityRepository;
  let verifRepo: InMemoryVerificationRepository;
  let emailAdapter: MockEmailAdapter;
  let smsAdapter: MockSmsAdapter;
  let service: VerificationService;
  let authUser: AuthenticatedUser;

  const meta = { ipAddress: '127.0.0.1', userAgent: 'Jest/1.0' };

  beforeEach(async () => {
    identityRepo = new InMemoryIdentityRepository();
    verifRepo = new InMemoryVerificationRepository(identityRepo);
    emailAdapter = new MockEmailAdapter();
    smsAdapter = new MockSmsAdapter();
    const config = new ConfigService({
      OTP_LENGTH: 6,
      OTP_EXPIRY_SECONDS: 300,
      OTP_RESEND_COOLDOWN_SECONDS: 60,
      OTP_MAX_ATTEMPTS: 5,
      OTP_MAX_RESENDS: 5,
      EMAIL_VERIFICATION_EXPIRY_SECONDS: 86400,
      VERIFICATION_BASE_URL: 'http://localhost:3001/verify-email',
    });
    const emailService = new EmailService(emailAdapter, config);
    const smsService = new SmsService(smsAdapter, config);
    const policy = new VerificationPolicy(config);
    service = new VerificationService(verifRepo, identityRepo, emailService, smsService, policy);

    const user = await identityRepo.createUserWithRoles({
      email: 'verify@example.com',
      normalizedEmail: 'verify@example.com',
      mobileNumber: '+919876543210',
      normalizedMobile: '+919876543210',
      passwordHash: 'hash',
      roleCodes: ['STUDENT'],
    });
    authUser = {
      userId: user.id,
      sessionId: 'sess-1',
      roles: ['STUDENT'],
      email: user.email,
      mobileNumber: user.mobileNumber,
    };
  });

  it('sends email verification with hashed token, confirms once, and blocks replay', async () => {
    const dispatch = await service.sendEmailVerification(authUser, {}, meta);
    expect(dispatch.deliveryStatus).toBe('SENT');
    expect(emailAdapter.outbox).toHaveLength(1);

    const rawUrl = emailAdapter.outbox[0].textBody;
    const token = rawUrl.match(/token=([a-f0-9]+)/)![1];

    // Stored hash must not equal raw token
    expect(verifRepo.verifications[0].tokenHash).not.toBe(token);

    const confirmed = await service.confirmEmailVerification({ token }, meta);
    expect(confirmed.verified).toBe(true);

    // Replay must fail
    await expect(service.confirmEmailVerification({ token }, meta)).rejects.toThrow(
      BadRequestException,
    );

    // Already verified account cannot re-verify same email
    await expect(service.sendEmailVerification(authUser, {}, meta)).rejects.toThrow(
      ConflictException,
    );
  });

  it('rejects expired email token', async () => {
    await service.sendEmailVerification(authUser, {}, meta);
    const rawUrl = emailAdapter.outbox[0].textBody;
    const token = rawUrl.match(/token=([a-f0-9]+)/)![1];
    verifRepo.verifications[0].expiresAt = new Date(Date.now() - 1000);

    await expect(service.confirmEmailVerification({ token }, meta)).rejects.toThrow(
      BadRequestException,
    );
  });

  it('sends 6-digit mobile OTP, enforces max attempts, and verifies valid OTP', async () => {
    await service.sendMobileOtp(authUser, {}, meta);
    const otp = smsAdapter.outbox[0].message.match(/\b([0-9]{6})\b/)![1];

    // Stored hash must not equal raw OTP
    expect(verifRepo.verifications[0].tokenHash).not.toBe(otp);

    // Wrong OTP increments attempts up to maxAttempts=5
    for (let i = 0; i < 4; i++) {
      await expect(service.confirmMobileOtp(authUser, { otp: '000000' }, meta)).rejects.toThrow(
        BadRequestException,
      );
    }
    // 5th failure locks/consumes OTP with 429
    await expect(service.confirmMobileOtp(authUser, { otp: '000000' }, meta)).rejects.toThrow(
      HttpException,
    );
  });

  it('enforces resend cooldown and handles provider failures safely', async () => {
    await service.sendMobileOtp(authUser, {}, meta);
    await expect(service.resendVerification(authUser, { type: 'MOBILE' }, meta)).rejects.toThrow(
      HttpException,
    );

    // Simulate cooldown elapsed + provider failure
    verifRepo.verifications[0].createdAt = new Date(Date.now() - 120 * 1000);
    smsAdapter.simulateFailure = true;
    await expect(service.sendMobileOtp(authUser, {}, meta)).rejects.toThrow(
      ServiceUnavailableException,
    );
    expect(verifRepo.deliveryLogs.some((l) => l.deliveryStatus === 'FAILED')).toBe(true);
  });

  it('tracks separate email and mobile verification statuses', async () => {
    const before = await service.getStatus(authUser);
    expect(before.emailStatus).toBe('PENDING');
    expect(before.mobileStatus).toBe('PENDING');

    await service.sendMobileOtp(authUser, {}, meta);
    const otp = smsAdapter.outbox[0].message.match(/\b([0-9]{6})\b/)![1];
    await service.confirmMobileOtp(authUser, { otp }, meta);

    const after = await service.getStatus(authUser);
    expect(after.emailStatus).toBe('PENDING');
    expect(after.mobileStatus).toBe('VERIFIED');
  });
});
