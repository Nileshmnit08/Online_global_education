import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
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
  ConfirmEmailVerificationDto,
  ConfirmMobileOtpDto,
  ResendVerificationDto,
  SendEmailVerificationDto,
  SendMobileOtpDto,
} from './dto/verification.dto';
import {
  VerificationDispatchView,
  VerificationStatusView,
} from './entities/verification.entities';
import {
  IVerificationRepository,
  VERIFICATION_REPOSITORY,
} from './interfaces/verification.interfaces';
import { VerificationPolicy } from './verification.policy';

@Injectable()
export class VerificationService {
  constructor(
    @Inject(VERIFICATION_REPOSITORY)
    private readonly verificationRepo: IVerificationRepository,
    @Inject(IDENTITY_REPOSITORY)
    private readonly identityRepo: IIdentityRepository,
    private readonly emailService: EmailService,
    private readonly smsService: SmsService,
    private readonly policy: VerificationPolicy,
  ) {}

  private hashSecret(value: string): string {
    return createHash('sha256').update(value).digest('hex');
  }

  private safeCompareHex(a: string, b: string): boolean {
    const bufA = Buffer.from(a, 'hex');
    const bufB = Buffer.from(b, 'hex');
    if (bufA.length !== bufB.length) return false;
    return timingSafeEqual(bufA, bufB);
  }

  private async enforceCooldownAndResendLimit(
    userId: string,
    type: 'EMAIL' | 'MOBILE',
  ): Promise<void> {
    const latest = await this.verificationRepo.findLatestVerification(userId, type);
    if (latest) {
      const elapsedSeconds = (Date.now() - latest.createdAt.getTime()) / 1000;
      if (elapsedSeconds < this.policy.otpResendCooldownSeconds) {
        const waitSeconds = Math.ceil(this.policy.otpResendCooldownSeconds - elapsedSeconds);
        throw new HttpException(
          `Please wait ${waitSeconds} seconds before requesting another verification`,
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
    }

    const oneHourAgo = new Date(Date.now() - 3600 * 1000);
    const recentCount = await this.verificationRepo.countRecentVerifications(
      userId,
      type,
      oneHourAgo,
    );
    if (recentCount >= this.policy.otpMaxResends) {
      throw new HttpException(
        'Maximum verification resend limit reached; try again later',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  async sendEmailVerification(
    authUser: AuthenticatedUser,
    dto: SendEmailVerificationDto,
    meta: RequestContextMeta,
  ): Promise<VerificationDispatchView> {
    const user = await this.identityRepo.findUserById(authUser.userId);
    if (!user) {
      throw new BadRequestException('User account not found');
    }

    const targetEmail = dto.email?.trim() ?? user.email;
    const normEmail = normalizeEmail(targetEmail);
    if (!normEmail) {
      throw new BadRequestException('A valid email address is required');
    }

    if (user.emailVerifiedAt && normalizeEmail(user.email) === normEmail) {
      throw new ConflictException('Email address is already verified');
    }

    // Prevent claiming an email owned by another user
    const existingOwner = await this.identityRepo.findUserByNormalizedEmail(normEmail);
    if (existingOwner && existingOwner.id !== user.id) {
      throw new ConflictException('Unable to use the requested email address');
    }

    await this.enforceCooldownAndResendLimit(user.id, 'EMAIL');
    await this.verificationRepo.invalidateActiveVerifications(user.id, 'EMAIL');

    const rawToken = randomBytes(32).toString('hex');
    const tokenHash = this.hashSecret(rawToken);
    const expiresAt = new Date(
      Date.now() + this.policy.emailVerificationExpirySeconds * 1000,
    );

    const record = await this.verificationRepo.createVerification({
      userId: user.id,
      verificationType: 'EMAIL',
      destination: normEmail,
      tokenHash,
      expiresAt,
      maxAttempts: 1,
    });

    const verificationUrl = `${this.policy.verificationBaseUrl}?token=${rawToken}`;
    const expiryMinutes = Math.round(this.policy.emailVerificationExpirySeconds / 60);
    const delivery = await this.emailService.sendVerificationEmail(
      normEmail,
      verificationUrl,
      expiryMinutes,
      dto.language ?? 'en',
    );

    await this.verificationRepo.createDeliveryLog({
      userId: user.id,
      verificationId: record.id,
      channel: 'EMAIL',
      provider: delivery.provider,
      deliveryStatus: delivery.status,
      providerReference: delivery.providerReference,
    });

    await this.identityRepo.recordAuthEvent({
      userId: user.id,
      eventType:
        delivery.status === 'FAILED'
          ? 'EMAIL_VERIFICATION_DELIVERY_FAILED'
          : 'EMAIL_VERIFICATION_SENT',
      ipAddress: meta.ipAddress,
      deviceInformation: { userAgent: meta.userAgent, provider: delivery.provider },
    });

    if (delivery.status === 'FAILED') {
      throw new ServiceUnavailableException('Email delivery failed; please retry later');
    }

    return {
      verificationType: 'EMAIL',
      deliveryStatus: delivery.status,
      expiresAt,
      cooldownSeconds: this.policy.otpResendCooldownSeconds,
    };
  }

  async confirmEmailVerification(
    dto: ConfirmEmailVerificationDto,
    meta: RequestContextMeta,
  ): Promise<{ verified: true }> {
    const tokenHash = this.hashSecret(dto.token);
    const record = await this.verificationRepo.findActiveByTokenHash('EMAIL', tokenHash);

    if (!record) {
      throw new BadRequestException('Invalid or already used verification token');
    }

    if (record.expiresAt < new Date()) {
      throw new BadRequestException('Verification token has expired');
    }

    await this.verificationRepo.markVerifiedAndConsumed(
      record.id,
      record.userId,
      'EMAIL',
      record.destination,
    );

    await this.identityRepo.recordAuthEvent({
      userId: record.userId,
      eventType: 'EMAIL_VERIFIED',
      ipAddress: meta.ipAddress,
      deviceInformation: { userAgent: meta.userAgent },
    });

    return { verified: true };
  }

  async sendMobileOtp(
    authUser: AuthenticatedUser,
    dto: SendMobileOtpDto,
    meta: RequestContextMeta,
  ): Promise<VerificationDispatchView> {
    const user = await this.identityRepo.findUserById(authUser.userId);
    if (!user) {
      throw new BadRequestException('User account not found');
    }

    const targetMobile = dto.mobileNumber?.trim() ?? user.mobileNumber;
    const normMobile = normalizeMobile(targetMobile);
    if (!normMobile) {
      throw new BadRequestException('A valid international mobile number is required');
    }

    if (user.mobileVerifiedAt && normalizeMobile(user.mobileNumber) === normMobile) {
      throw new ConflictException('Mobile number is already verified');
    }

    const existingOwner = await this.identityRepo.findUserByNormalizedMobile(normMobile);
    if (existingOwner && existingOwner.id !== user.id) {
      throw new ConflictException('Unable to use the requested mobile number');
    }

    await this.enforceCooldownAndResendLimit(user.id, 'MOBILE');
    await this.verificationRepo.invalidateActiveVerifications(user.id, 'MOBILE');

    const rawOtp = randomInt(100000, 1000000).toString();
    const tokenHash = this.hashSecret(rawOtp);
    const expiresAt = new Date(Date.now() + this.policy.otpExpirySeconds * 1000);

    const record = await this.verificationRepo.createVerification({
      userId: user.id,
      verificationType: 'MOBILE',
      destination: normMobile,
      tokenHash,
      expiresAt,
      maxAttempts: this.policy.otpMaxAttempts,
    });

    const expiryMinutes = Math.max(1, Math.round(this.policy.otpExpirySeconds / 60));
    const delivery = await this.smsService.sendOtpSms(normMobile, rawOtp, expiryMinutes);

    await this.verificationRepo.createDeliveryLog({
      userId: user.id,
      verificationId: record.id,
      channel: 'SMS',
      provider: delivery.provider,
      deliveryStatus: delivery.status,
      providerReference: delivery.providerReference,
    });

    await this.identityRepo.recordAuthEvent({
      userId: user.id,
      eventType:
        delivery.status === 'FAILED' ? 'MOBILE_OTP_DELIVERY_FAILED' : 'MOBILE_OTP_SENT',
      ipAddress: meta.ipAddress,
      deviceInformation: { userAgent: meta.userAgent, provider: delivery.provider },
    });

    if (delivery.status === 'FAILED') {
      throw new ServiceUnavailableException('SMS delivery failed; please retry later');
    }

    return {
      verificationType: 'MOBILE',
      deliveryStatus: delivery.status,
      expiresAt,
      cooldownSeconds: this.policy.otpResendCooldownSeconds,
    };
  }

  async confirmMobileOtp(
    authUser: AuthenticatedUser,
    dto: ConfirmMobileOtpDto,
    meta: RequestContextMeta,
  ): Promise<{ verified: true }> {
    const latest = await this.verificationRepo.findLatestVerification(
      authUser.userId,
      'MOBILE',
    );

    if (!latest || latest.consumedAt || latest.verifiedAt) {
      throw new BadRequestException('No active mobile verification request found');
    }

    if (latest.expiresAt < new Date()) {
      throw new BadRequestException('OTP has expired');
    }

    if (latest.attempts >= latest.maxAttempts) {
      throw new HttpException(
        'Maximum OTP verification attempts exceeded',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const incomingHash = this.hashSecret(dto.otp);
    if (!this.safeCompareHex(incomingHash, latest.tokenHash)) {
      const updated = await this.verificationRepo.incrementAttempts(latest.id);
      await this.identityRepo.recordAuthEvent({
        userId: authUser.userId,
        eventType: 'MOBILE_OTP_FAILED',
        ipAddress: meta.ipAddress,
        deviceInformation: {
          userAgent: meta.userAgent,
          attempts: updated.attempts,
          maxAttempts: updated.maxAttempts,
        },
      });
      if (updated.attempts >= updated.maxAttempts) {
        await this.verificationRepo.invalidateActiveVerifications(
          authUser.userId,
          'MOBILE',
        );
        throw new HttpException(
          'Maximum OTP verification attempts exceeded',
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      throw new BadRequestException('Invalid OTP code');
    }

    await this.verificationRepo.markVerifiedAndConsumed(
      latest.id,
      authUser.userId,
      'MOBILE',
      latest.destination,
    );

    await this.identityRepo.recordAuthEvent({
      userId: authUser.userId,
      eventType: 'MOBILE_VERIFIED',
      ipAddress: meta.ipAddress,
      deviceInformation: { userAgent: meta.userAgent },
    });

    return { verified: true };
  }

  async resendVerification(
    authUser: AuthenticatedUser,
    dto: ResendVerificationDto,
    meta: RequestContextMeta,
  ): Promise<VerificationDispatchView> {
    if (dto.type === 'EMAIL') {
      return this.sendEmailVerification(authUser, { language: dto.language }, meta);
    }
    return this.sendMobileOtp(authUser, {}, meta);
  }

  async getStatus(authUser: AuthenticatedUser): Promise<VerificationStatusView> {
    const user = await this.identityRepo.findUserById(authUser.userId);
    if (!user) {
      throw new BadRequestException('User account not found');
    }

    return {
      emailStatus: user.emailVerifiedAt ? 'VERIFIED' : 'PENDING',
      emailVerifiedAt: user.emailVerifiedAt,
      mobileStatus: user.mobileVerifiedAt ? 'VERIFIED' : 'PENDING',
      mobileVerifiedAt: user.mobileVerifiedAt,
    };
  }
}
