import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class PasswordRecoveryPolicy {
  readonly resetExpirySeconds: number;
  readonly inviteExpirySeconds: number;
  readonly resetBaseUrl: string;
  readonly mobileRecoveryEnabled: boolean;
  readonly minPasswordLength: number;
  readonly maxPasswordLength: number;
  readonly otpMaxAttempts: number;
  readonly otpResendCooldownSeconds: number;

  constructor(configService: ConfigService) {
    this.resetExpirySeconds = Number(
      configService.get<number>('PASSWORD_RESET_EXPIRY_SECONDS', 900),
    );
    this.inviteExpirySeconds = Number(
      configService.get<number>('INVITE_EXPIRY_SECONDS', 259200),
    );
    this.resetBaseUrl = configService.get<string>(
      'PASSWORD_RESET_BASE_URL',
      'http://localhost:3001/reset-password',
    );
    this.mobileRecoveryEnabled =
      configService.get<string>('MOBILE_RECOVERY_ENABLED', 'true') === 'true';
    this.minPasswordLength = Number(configService.get<number>('PASSWORD_MIN_LENGTH', 12));
    this.maxPasswordLength = Number(configService.get<number>('PASSWORD_MAX_LENGTH', 128));
    this.otpMaxAttempts = Number(configService.get<number>('OTP_MAX_ATTEMPTS', 5));
    this.otpResendCooldownSeconds = Number(
      configService.get<number>('OTP_RESEND_COOLDOWN_SECONDS', 60),
    );
  }
}
