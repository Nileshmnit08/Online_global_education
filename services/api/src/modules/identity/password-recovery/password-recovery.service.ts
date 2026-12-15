import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';
import * as argon2 from 'argon2';
import { createHash, randomBytes, randomInt, timingSafeEqual } from 'crypto';
import {
  normalizeEmail,
  normalizeMobile,
} from '../../../common/validators/identifier.normalizer';
import { EmailService } from '../../../integrations/email/email.service';
import { SmsService } from '../../../integrations/sms/sms.service';
import { RequestContextMeta } from '../identity.service';
import {
  AuthenticatedUser,
  IDENTITY_REPOSITORY,
  IIdentityRepository,
} from '../interfaces/identity.interfaces';
import {
  ChangePasswordDto,
  ForgotPasswordDto,
  ResetPasswordDto,
  SendRecoveryOtpDto,
  ValidateResetTokenDto,
  VerifyRecoveryOtpDto,
} from './dto/password-recovery.dto';
import {
  GenericRecoveryAckView,
  PasswordSecurityEventView,
  RecoveryOtpVerifiedView,
  ResetTokenValidationView,
} from './entities/password-recovery.entities';
import {
  IPasswordRecoveryRepository,
  PASSWORD_RECOVERY_REPOSITORY,
} from './interfaces/password-recovery.interfaces';
import { PasswordPolicyService } from './password-policy.service';
import { PasswordRecoveryPolicy } from './password-recovery.policy';

const CHANGE_WINDOW_MS = 15 * 60_000;
const CHANGE_MAX_FAILURES = 5;

const GENERIC_ACK: GenericRecoveryAckView = {
  accepted: true,
  message: 'If an eligible verified account exists, recovery instructions have been sent.',
};

@Injectable()
export class PasswordRecoveryService {
  private readonly logger = new Logger(PasswordRecoveryService.name);

  constructor(
    @Inject(PASSWORD_RECOVERY_REPOSITORY)
    private readonly recoveryRepo: IPasswordRecoveryRepository,
    @Inject(IDENTITY_REPOSITORY)
    private readonly identityRepo: IIdentityRepository,
    private readonly passwordPolicy: PasswordPolicyService,
    private readonly recoveryPolicy: PasswordRecoveryPolicy,
    private readonly emailService: EmailService,
    private readonly smsService: SmsService,
  ) {}

  private hashToken(value: string): string {
    return createHash('sha256').update(value).digest('hex');
  }

  private safeCompareHex(a: string, b: string): boolean {
    const bufA = Buffer.from(a, 'hex');
    const bufB = Buffer.from(b, 'hex');
    if (bufA.length !== bufB.length) return false;
    return timingSafeEqual(bufA, bufB);
  }

  private maskDestination(dest: string): string {
    if (dest.includes('@')) {
      const [local, domain] = dest.split('@');
      return `${local[0] ?? '*'}***@${domain}`;
    }
    return `***${dest.slice(-4)}`;
  }

  async forgotPassword(
    dto: ForgotPasswordDto,
    meta: RequestContextMeta,
  ): Promise<GenericRecoveryAckView> {
    const isEmail = dto.identifier.includes('@');
    if (isEmail) {
      const normEmail = normalizeEmail(dto.identifier);
      if (!normEmail) return GENERIC_ACK;
      const user = await this.identityRepo.findUserByNormalizedEmail(normEmail);
      if (!user || user.accountStatus !== 'ACTIVE' || !user.emailVerifiedAt) {
        return GENERIC_ACK;
      }

      await this.recoveryRepo.revokeActiveRequests(user.id, 'EMAIL');
      const rawToken = randomBytes(32).toString('hex');
      const tokenHash = this.hashToken(rawToken);
      const expiresAt = new Date(Date.now() + this.recoveryPolicy.resetExpirySeconds * 1000);

      await this.recoveryRepo.createResetRequest({
        userId: user.id,
        recoveryMethod: 'EMAIL',
        destination: this.maskDestination(normEmail),
        tokenHash,
        expiresAt,
        maxAttempts: 1,
      });

      const resetUrl = `${this.recoveryPolicy.resetBaseUrl}?token=${rawToken}`;
      const expiryMinutes = Math.max(
        1,
        Math.round(this.recoveryPolicy.resetExpirySeconds / 60),
      );
      const sendResult = await this.emailService.sendPasswordResetEmail(
        normEmail,
        resetUrl,
        expiryMinutes,
        meta.userAgent ?? undefined,
        dto.language ?? 'en',
      );

      if (sendResult.status === 'FAILED') {
        this.logger.error(
          `Password reset email failed via ${sendResult.provider}: ${sendResult.errorMessage ?? 'unknown error'}`,
        );
        await this.recoveryRepo.recordSecurityEvent({
          userId: user.id,
          eventType: 'PASSWORD_RESET_DELIVERY_FAILED',
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        });
      } else {
        await this.recoveryRepo.recordSecurityEvent({
          userId: user.id,
          eventType: 'PASSWORD_RESET_REQUESTED',
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        });
      }
      return GENERIC_ACK;
    }

    if (this.recoveryPolicy.mobileRecoveryEnabled) {
      await this.sendRecoveryOtp({ mobileNumber: dto.identifier }, meta);
    }
    return GENERIC_ACK;
  }

  async sendRecoveryOtp(
    dto: SendRecoveryOtpDto,
    meta: RequestContextMeta,
  ): Promise<GenericRecoveryAckView> {
    if (!this.recoveryPolicy.mobileRecoveryEnabled) {
      return GENERIC_ACK;
    }

    const normMobile = normalizeMobile(dto.mobileNumber);
    if (!normMobile) return GENERIC_ACK;

    const user = await this.identityRepo.findUserByNormalizedMobile(normMobile);
    if (!user || user.accountStatus !== 'ACTIVE' || !user.mobileVerifiedAt) {
      // Never allow unverified mobile numbers to recover an account or disclose existence
      return GENERIC_ACK;
    }

    const latest = await this.recoveryRepo.findLatestRequest(user.id, 'MOBILE');
    if (latest) {
      const elapsedSeconds = (Date.now() - latest.createdAt.getTime()) / 1000;
      if (elapsedSeconds < this.recoveryPolicy.otpResendCooldownSeconds) {
        const waitSeconds = Math.ceil(
          this.recoveryPolicy.otpResendCooldownSeconds - elapsedSeconds,
        );
        throw new HttpException(
          `Please wait ${waitSeconds} seconds before requesting another recovery OTP`,
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
    }

    await this.recoveryRepo.revokeActiveRequests(user.id, 'MOBILE');
    const rawOtp = randomInt(100000, 1000000).toString();
    const tokenHash = this.hashToken(rawOtp);
    const expiresAt = new Date(Date.now() + this.recoveryPolicy.resetExpirySeconds * 1000);

    await this.recoveryRepo.createResetRequest({
      userId: user.id,
      recoveryMethod: 'MOBILE',
      destination: this.maskDestination(normMobile),
      tokenHash,
      expiresAt,
      maxAttempts: this.recoveryPolicy.otpMaxAttempts,
    });

    const expiryMinutes = Math.max(
      1,
      Math.round(this.recoveryPolicy.resetExpirySeconds / 60),
    );
    await this.smsService.sendOtpSms(normMobile, rawOtp, expiryMinutes);

    await this.recoveryRepo.recordSecurityEvent({
      userId: user.id,
      eventType: 'PASSWORD_RECOVERY_OTP_SENT',
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return GENERIC_ACK;
  }

  async verifyRecoveryOtp(
    dto: VerifyRecoveryOtpDto,
    meta: RequestContextMeta,
  ): Promise<RecoveryOtpVerifiedView> {
    if (!this.recoveryPolicy.mobileRecoveryEnabled) {
      throw new BadRequestException('Mobile recovery is disabled');
    }

    const normMobile = normalizeMobile(dto.mobileNumber);
    if (!normMobile) {
      throw new BadRequestException('Invalid recovery request');
    }

    const user = await this.identityRepo.findUserByNormalizedMobile(normMobile);
    if (!user || !user.mobileVerifiedAt || user.accountStatus !== 'ACTIVE') {
      throw new BadRequestException('Invalid or expired recovery OTP');
    }

    const latest = await this.recoveryRepo.findLatestRequest(user.id, 'MOBILE');
    if (!latest || latest.consumedAt || latest.revokedAt || latest.expiresAt < new Date()) {
      throw new BadRequestException('Invalid or expired recovery OTP');
    }

    if (latest.attempts >= latest.maxAttempts) {
      throw new HttpException(
        'Maximum recovery OTP attempts exceeded',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const incomingHash = this.hashToken(dto.otp);
    if (!this.safeCompareHex(incomingHash, latest.tokenHash)) {
      const updated = await this.recoveryRepo.incrementAttempts(latest.id);
      if (updated.attempts >= updated.maxAttempts) {
        await this.recoveryRepo.revokeActiveRequests(user.id, 'MOBILE');
        if (user.email && user.emailVerifiedAt) {
          await this.emailService.sendSuspiciousRecoveryAlert(
            user.email,
            meta.userAgent ?? undefined,
          );
        }
        throw new HttpException(
          'Maximum recovery OTP attempts exceeded',
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      throw new BadRequestException('Invalid or expired recovery OTP');
    }

    // Consume OTP and issue short-lived single-use resetToken
    await this.recoveryRepo.revokeActiveRequests(user.id, 'MOBILE');
    await this.recoveryRepo.revokeActiveRequests(user.id, 'EMAIL');

    const resetToken = randomBytes(32).toString('hex');
    await this.recoveryRepo.createResetRequest({
      userId: user.id,
      recoveryMethod: 'EMAIL',
      destination: this.maskDestination(normMobile),
      tokenHash: this.hashToken(resetToken),
      expiresAt: new Date(Date.now() + this.recoveryPolicy.resetExpirySeconds * 1000),
      maxAttempts: 1,
    });

    await this.recoveryRepo.recordSecurityEvent({
      userId: user.id,
      eventType: 'PASSWORD_RECOVERY_OTP_VERIFIED',
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return { verified: true, resetToken };
  }

  async validateResetToken(dto: ValidateResetTokenDto): Promise<ResetTokenValidationView> {
    const record = await this.recoveryRepo.findActiveByTokenHash(this.hashToken(dto.token));
    if (!record || record.expiresAt < new Date()) {
      return { valid: false };
    }
    return { valid: true };
  }

  async resetPassword(
    dto: ResetPasswordDto,
    meta: RequestContextMeta,
  ): Promise<{ reset: true }> {
    if (dto.newPassword !== dto.confirmPassword) {
      throw new BadRequestException('Password and confirmation do not match');
    }

    const tokenHash = this.hashToken(dto.token);
    const record = await this.recoveryRepo.findActiveByTokenHash(tokenHash);
    if (!record || record.expiresAt < new Date()) {
      throw new BadRequestException('Invalid or expired password reset token');
    }

    const user = await this.identityRepo.findUserById(record.userId);
    // An invited account is PENDING and has never had a password; this link is what activates it.
    const invited = user?.accountStatus === 'PENDING' && !user.passwordHash;
    if (!user || (!invited && user.accountStatus !== 'ACTIVE')) {
      throw new BadRequestException('Account is unavailable for password reset');
    }

    await this.passwordPolicy.validateNewPassword(dto.newPassword, user.passwordHash);
    const newPasswordHash = await this.passwordPolicy.hashPassword(dto.newPassword);

    await this.recoveryRepo.consumeAndUpdatePassword({
      requestId: record.id,
      userId: user.id,
      newPasswordHash,
      activate: invited,
    });

    await this.recoveryRepo.recordSecurityEvent({
      userId: user.id,
      eventType: 'PASSWORD_RESET',
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    await this.identityRepo.recordAuthEvent({
      userId: user.id,
      eventType: 'PASSWORD_RESET_SESSIONS_REVOKED',
      ipAddress: meta.ipAddress,
      deviceInformation: { userAgent: meta.userAgent },
    });

    if (user.email && user.emailVerifiedAt) {
      await this.emailService.sendPasswordChangedNotification(
        user.email,
        meta.userAgent ?? undefined,
      );
    }

    return { reset: true };
  }

  /**
   * For a signed-in account. The current password is asked for again, so a borrowed session cannot take the account
   * over. The session that asked stays signed in; every other one is signed out. A wrong current password is a 400,
   * not a 401, which would tell the browser its session had ended.
   */
  async changePassword(
    authUser: AuthenticatedUser,
    dto: ChangePasswordDto,
    meta: RequestContextMeta,
  ): Promise<{ changed: true }> {
    if (dto.newPassword !== dto.confirmPassword) {
      throw new BadRequestException('Password and confirmation do not match');
    }
    const user = await this.identityRepo.findUserById(authUser.userId);
    if (!user?.passwordHash) {
      throw new BadRequestException('This account has no password to change');
    }

    const event = (eventType: string) =>
      this.recoveryRepo.recordSecurityEvent({ userId: user.id, eventType, ipAddress: meta.ipAddress, userAgent: meta.userAgent });

    // Counted per account: the request throttle sees only the proxy's address.
    const since = Date.now() - CHANGE_WINDOW_MS;
    const failures = (await this.recoveryRepo.listSecurityEvents(user.id, 20))
      .filter((e) => e.eventType === 'PASSWORD_CHANGE_FAILED' && e.createdAt.getTime() > since);
    if (failures.length >= CHANGE_MAX_FAILURES) {
      throw new HttpException('Too many incorrect attempts. Try again later.', HttpStatus.TOO_MANY_REQUESTS);
    }

    if (!(await argon2.verify(user.passwordHash, dto.currentPassword))) {
      await event('PASSWORD_CHANGE_FAILED');
      throw new BadRequestException('Your current password is not correct');
    }

    await this.passwordPolicy.validateNewPassword(dto.newPassword, user.passwordHash);
    await this.recoveryRepo.changePassword({
      userId: user.id,
      newPasswordHash: await this.passwordPolicy.hashPassword(dto.newPassword),
      keepSessionId: authUser.sessionId,
    });
    await event('PASSWORD_CHANGED');

    if (user.email && user.emailVerifiedAt) {
      await this.emailService.sendPasswordChangedNotification(user.email, meta.userAgent ?? undefined);
    }
    return { changed: true };
  }

  /**
   * For administrators: emails the account holder a single-use link. The link is never returned,
   * so whoever asked for it cannot set the password themselves. The caller authorises the request.
   */
  async sendAccountLink(
    user: { id: string; email: string },
    purpose: 'INVITE' | 'RESET',
  ): Promise<'SENT' | 'FAILED' | 'NOT_CONFIGURED'> {
    const seconds =
      purpose === 'INVITE' ? this.recoveryPolicy.inviteExpirySeconds : this.recoveryPolicy.resetExpirySeconds;
    await this.recoveryRepo.revokeActiveRequests(user.id, 'EMAIL');
    const rawToken = randomBytes(32).toString('hex');
    await this.recoveryRepo.createResetRequest({
      userId: user.id,
      recoveryMethod: 'EMAIL',
      destination: this.maskDestination(user.email),
      tokenHash: this.hashToken(rawToken),
      expiresAt: new Date(Date.now() + seconds * 1000),
      maxAttempts: 1,
    });

    const url = `${this.recoveryPolicy.resetBaseUrl}?token=${rawToken}`;
    try {
      const result =
        purpose === 'INVITE'
          ? await this.emailService.sendAccountInvitationEmail(user.email, url, Math.round(seconds / 3600))
          : await this.emailService.sendPasswordResetEmail(user.email, url, Math.round(seconds / 60));
      if (!this.emailService.deliversMail) return 'NOT_CONFIGURED';
      return result.status === 'FAILED' ? 'FAILED' : 'SENT';
    } catch {
      return 'FAILED';
    }
  }

  async getOwnSecurityEvents(
    authUser: AuthenticatedUser,
  ): Promise<PasswordSecurityEventView[]> {
    return this.recoveryRepo.listSecurityEvents(authUser.userId);
  }
}
