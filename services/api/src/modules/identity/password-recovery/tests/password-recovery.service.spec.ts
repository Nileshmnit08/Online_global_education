import { BadRequestException, HttpException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MockEmailAdapter } from '../../../../integrations/email/adapters/mock-email.adapter';
import { EmailService } from '../../../../integrations/email/email.service';
import { MockSmsAdapter } from '../../../../integrations/sms/adapters/mock-sms.adapter';
import { SmsService } from '../../../../integrations/sms/sms.service';
import { InMemoryIdentityRepository } from '../../tests/in-memory-identity.repository';
import { PasswordPolicyService } from '../password-policy.service';
import { PasswordRecoveryPolicy } from '../password-recovery.policy';
import { PasswordRecoveryService } from '../password-recovery.service';
import { InMemoryPasswordRecoveryRepository } from './in-memory-password-recovery.repository';

describe('PasswordRecoveryService (Unit & Security Tests)', () => {
  let identityRepo: InMemoryIdentityRepository;
  let recoveryRepo: InMemoryPasswordRecoveryRepository;
  let emailAdapter: MockEmailAdapter;
  let smsAdapter: MockSmsAdapter;
  let passwordPolicy: PasswordPolicyService;
  let service: PasswordRecoveryService;

  const meta = { ipAddress: '127.0.0.1', userAgent: 'Jest/1.0' };

  beforeEach(async () => {
    identityRepo = new InMemoryIdentityRepository();
    recoveryRepo = new InMemoryPasswordRecoveryRepository(identityRepo);
    emailAdapter = new MockEmailAdapter();
    smsAdapter = new MockSmsAdapter();
    const config = new ConfigService({
      PASSWORD_RESET_EXPIRY_SECONDS: 900,
      PASSWORD_RESET_BASE_URL: 'http://localhost:3001/reset-password',
      MOBILE_RECOVERY_ENABLED: 'true',
      PASSWORD_MIN_LENGTH: 12,
      PASSWORD_MAX_LENGTH: 128,
      OTP_MAX_ATTEMPTS: 5,
      OTP_RESEND_COOLDOWN_SECONDS: 60,
    });
    const recoveryPolicy = new PasswordRecoveryPolicy(config);
    passwordPolicy = new PasswordPolicyService(recoveryPolicy);
    service = new PasswordRecoveryService(
      recoveryRepo,
      identityRepo,
      passwordPolicy,
      recoveryPolicy,
      new EmailService(emailAdapter, config),
      new SmsService(smsAdapter, config),
    );
  });

  it('returns identical generic acknowledgement for unknown and unverified accounts', async () => {
    const unknown = await service.forgotPassword({ identifier: 'unknown@example.com' }, meta);
    expect(unknown.accepted).toBe(true);
    expect(emailAdapter.outbox).toHaveLength(0);

    // Unverified email user
    await identityRepo.createUserWithRoles({
      email: 'unverified@example.com',
      normalizedEmail: 'unverified@example.com',
      mobileNumber: '+919876543210',
      normalizedMobile: '+919876543210',
      passwordHash: await passwordPolicy.hashPassword('InitialPassphrase#2026'),
      roleCodes: ['STUDENT'],
    });
    const unverified = await service.forgotPassword(
      { identifier: 'unverified@example.com' },
      meta,
    );
    expect(unverified).toEqual(unknown);
    expect(emailAdapter.outbox).toHaveLength(0);
  });

  it('resets password via verified email, revokes sessions, and blocks token replay', async () => {
    const user = await identityRepo.createUserWithRoles({
      email: 'verified@example.com',
      normalizedEmail: 'verified@example.com',
      mobileNumber: null,
      normalizedMobile: null,
      passwordHash: await passwordPolicy.hashPassword('InitialPassphrase#2026'),
      roleCodes: ['STUDENT'],
    });
    user.emailVerifiedAt = new Date();

    await identityRepo.createSession({
      userId: user.id,
      refreshTokenHash: 'sess-hash',
      deviceId: null,
      ipAddress: '127.0.0.1',
      expiresAt: new Date(Date.now() + 60000),
    });

    await service.forgotPassword({ identifier: 'verified@example.com' }, meta);
    expect(emailAdapter.outbox).toHaveLength(1);
    const token = emailAdapter.outbox[0].textBody.match(/token=([a-f0-9]+)/)![1];

    expect((await service.validateResetToken({ token })).valid).toBe(true);

    // Reject common password & password reuse
    await expect(
      service.resetPassword(
        { token, newPassword: 'password1234', confirmPassword: 'password1234' },
        meta,
      ),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.resetPassword(
        {
          token,
          newPassword: 'InitialPassphrase#2026',
          confirmPassword: 'InitialPassphrase#2026',
        },
        meta,
      ),
    ).rejects.toThrow(BadRequestException);

    // Valid reset
    await service.resetPassword(
      {
        token,
        newPassword: 'NewStrongPassphrase#2026',
        confirmPassword: 'NewStrongPassphrase#2026',
      },
      meta,
    );

    expect(identityRepo.sessions[0].revokedAt).not.toBeNull();
    expect(user.securityVersion).toBe(2);
    expect(emailAdapter.outbox).toHaveLength(2); // reset request + password changed notification

    // Token replay must fail
    await expect(
      service.resetPassword(
        {
          token,
          newPassword: 'AnotherStrongPassphrase#2026',
          confirmPassword: 'AnotherStrongPassphrase#2026',
        },
        meta,
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('supports verified mobile OTP recovery and rejects unverified mobile numbers', async () => {
    const user = await identityRepo.createUserWithRoles({
      email: 'mob@example.com',
      normalizedEmail: 'mob@example.com',
      mobileNumber: '+919876543210',
      normalizedMobile: '+919876543210',
      passwordHash: await passwordPolicy.hashPassword('InitialPassphrase#2026'),
      roleCodes: ['TUTOR'],
    });

    // Unverified mobile -> no SMS sent
    await service.sendRecoveryOtp({ mobileNumber: '+919876543210' }, meta);
    expect(smsAdapter.outbox).toHaveLength(0);

    // Verify mobile
    user.mobileVerifiedAt = new Date();
    await service.sendRecoveryOtp({ mobileNumber: '+919876543210' }, meta);
    expect(smsAdapter.outbox).toHaveLength(1);
    const otp = smsAdapter.outbox[0].message.match(/\b([0-9]{6})\b/)![1];

    // Cooldown enforced on immediate resend
    await expect(
      service.sendRecoveryOtp({ mobileNumber: '+919876543210' }, meta),
    ).rejects.toThrow(HttpException);

    const verified = await service.verifyRecoveryOtp(
      { mobileNumber: '+919876543210', otp },
      meta,
    );
    expect(verified.verified).toBe(true);
    expect(verified.resetToken).toBeDefined();
  });
});
