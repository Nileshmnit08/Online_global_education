import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  EMAIL_PROVIDER,
  EmailProviderInterface,
  EmailSendResult,
} from './email-provider.interface';
import {
  renderAccountInvitationEmail,
  renderPasswordChangedNotificationEmail,
  renderPasswordResetRequestEmail,
  renderSuspiciousRecoveryActivityEmail,
  renderVerificationReminderEmail,
  renderVerifyEmail,
  renderWelcomeEmail,
} from './email-templates';

@Injectable()
export class EmailService {
  private readonly fromAddress: string;
  private readonly platformName: string;
  private readonly brandColor: string;
  private readonly supportEmail: string;

  constructor(
    @Inject(EMAIL_PROVIDER) private readonly provider: EmailProviderInterface,
    configService: ConfigService,
  ) {
    this.fromAddress = configService.get<string>(
      'EMAIL_FROM_ADDRESS',
      'no-reply@globaledu.example.com',
    );
    this.platformName = configService.get<string>(
      'PLATFORM_NAME',
      'Global Education Platform',
    );
    this.brandColor = configService.get<string>('BRAND_PRIMARY_COLOR', '#1d4ed8');
    this.supportEmail = configService.get<string>(
      'SUPPORT_EMAIL',
      'support@globaledu.example.com',
    );
  }

  /** False while only the mock adapter is bound, so callers never claim that mail was delivered. */
  get deliversMail(): boolean {
    return !this.provider.providerName.startsWith('mock');
  }

  async sendAccountInvitationEmail(to: string, setupUrl: string, expiryHours: number): Promise<EmailSendResult> {
    const rendered = renderAccountInvitationEmail({
      platformName: this.platformName,
      brandPrimaryColor: this.brandColor,
      supportEmail: this.supportEmail,
      language: 'en',
      resetUrl: setupUrl,
      expiryMinutes: expiryHours * 60,
    });
    return this.provider.sendEmail({ to, from: this.fromAddress, ...rendered });
  }

  async sendVerificationEmail(
    to: string,
    verificationUrl: string,
    expiryMinutes: number,
    language = 'en',
  ): Promise<EmailSendResult> {
    const rendered = renderVerifyEmail({
      platformName: this.platformName,
      brandPrimaryColor: this.brandColor,
      language,
      verificationUrl,
      expiryMinutes,
    });
    return this.provider.sendEmail({
      to,
      from: this.fromAddress,
      ...rendered,
    });
  }

  async sendWelcomeEmail(to: string, verificationUrl?: string, language = 'en') {
    const rendered = renderWelcomeEmail({
      platformName: this.platformName,
      brandPrimaryColor: this.brandColor,
      language,
      verificationUrl,
    });
    return this.provider.sendEmail({
      to,
      from: this.fromAddress,
      ...rendered,
    });
  }

  async sendReminderEmail(to: string, verificationUrl: string, language = 'en') {
    const rendered = renderVerificationReminderEmail({
      platformName: this.platformName,
      brandPrimaryColor: this.brandColor,
      language,
      verificationUrl,
    });
    return this.provider.sendEmail({
      to,
      from: this.fromAddress,
      ...rendered,
    });
  }

  async sendPasswordResetEmail(
    to: string,
    resetUrl: string,
    expiryMinutes: number,
    deviceInfo?: string,
    language = 'en',
  ): Promise<EmailSendResult> {
    const rendered = renderPasswordResetRequestEmail({
      platformName: this.platformName,
      brandPrimaryColor: this.brandColor,
      supportEmail: this.supportEmail,
      language,
      resetUrl,
      expiryMinutes,
      deviceInfo,
    });
    return this.provider.sendEmail({ to, from: this.fromAddress, ...rendered });
  }

  async sendPasswordChangedNotification(
    to: string,
    deviceInfo?: string,
    language = 'en',
  ): Promise<EmailSendResult> {
    const rendered = renderPasswordChangedNotificationEmail({
      platformName: this.platformName,
      brandPrimaryColor: this.brandColor,
      supportEmail: this.supportEmail,
      language,
      deviceInfo,
      occurredAt: new Date().toISOString(),
    });
    return this.provider.sendEmail({ to, from: this.fromAddress, ...rendered });
  }

  async sendSuspiciousRecoveryAlert(
    to: string,
    deviceInfo?: string,
    language = 'en',
  ): Promise<EmailSendResult> {
    const rendered = renderSuspiciousRecoveryActivityEmail({
      platformName: this.platformName,
      brandPrimaryColor: this.brandColor,
      supportEmail: this.supportEmail,
      language,
      deviceInfo,
    });
    return this.provider.sendEmail({ to, from: this.fromAddress, ...rendered });
  }
}
