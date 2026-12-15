import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

const DEFAULT_RESET_URL = 'http://localhost:3001/reset-password';

@Injectable()
export class PasswordRecoveryPolicy {
  private readonly logger = new Logger(PasswordRecoveryPolicy.name);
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
    this.resetBaseUrl = this.resolveApprovedResetBaseUrl(configService);
    this.mobileRecoveryEnabled =
      configService.get<string>('MOBILE_RECOVERY_ENABLED', 'true') === 'true';
    this.minPasswordLength = Number(configService.get<number>('PASSWORD_MIN_LENGTH', 12));
    this.maxPasswordLength = Number(configService.get<number>('PASSWORD_MAX_LENGTH', 128));
    this.otpMaxAttempts = Number(configService.get<number>('OTP_MAX_ATTEMPTS', 5));
    this.otpResendCooldownSeconds = Number(
      configService.get<number>('OTP_RESEND_COOLDOWN_SECONDS', 60),
    );
  }

  private resolveApprovedResetBaseUrl(configService: ConfigService): string {
    const raw = configService.get<string>('PASSWORD_RESET_BASE_URL', DEFAULT_RESET_URL).trim();
    const corsOrigins = configService
      .get<string>('CORS_ORIGINS', 'http://localhost:3001,http://localhost:3002')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const publicWeb = configService.get<string>('PUBLIC_WEB_URL', '').trim();
    const allowedOrigins = new Set<string>(
      [...corsOrigins, publicWeb, 'http://localhost:3001']
        .filter(Boolean)
        .map((u) => {
          try {
            return new URL(u).origin;
          } catch {
            return '';
          }
        })
        .filter(Boolean),
    );

    try {
      const parsed = new URL(raw);
      if (
        (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
        allowedOrigins.has(parsed.origin)
      ) {
        return raw.replace(/\/+$/, '');
      }
      this.logger.warn(`PASSWORD_RESET_BASE_URL origin is not in approved origins; falling back to default.`);
    } catch {
      this.logger.warn(`Invalid PASSWORD_RESET_BASE_URL; falling back to default.`);
    }

    const fallbackOrigin = publicWeb || corsOrigins[0] || 'http://localhost:3001';
    return `${fallbackOrigin.replace(/\/+$/, '')}/reset-password`;
  }
}
