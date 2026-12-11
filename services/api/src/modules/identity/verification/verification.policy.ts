import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class VerificationPolicy {
  readonly otpLength: number;
  readonly otpExpirySeconds: number;
  readonly otpResendCooldownSeconds: number;
  readonly otpMaxAttempts: number;
  readonly otpMaxResends: number;
  readonly emailVerificationExpirySeconds: number;
  readonly verificationBaseUrl: string;

  constructor(configService: ConfigService) {
    this.otpLength = Number(configService.get<number>('OTP_LENGTH', 6));
    this.otpExpirySeconds = Number(configService.get<number>('OTP_EXPIRY_SECONDS', 300));
    this.otpResendCooldownSeconds = Number(
      configService.get<number>('OTP_RESEND_COOLDOWN_SECONDS', 60),
    );
    this.otpMaxAttempts = Number(configService.get<number>('OTP_MAX_ATTEMPTS', 5));
    this.otpMaxResends = Number(configService.get<number>('OTP_MAX_RESENDS', 5));
    this.emailVerificationExpirySeconds = Number(
      configService.get<number>('EMAIL_VERIFICATION_EXPIRY_SECONDS', 86400),
    );
    this.verificationBaseUrl = configService.get<string>(
      'VERIFICATION_BASE_URL',
      'http://localhost:3001/verify-email',
    );
  }
}
