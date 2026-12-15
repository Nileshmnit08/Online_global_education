import { Injectable, Logger } from '@nestjs/common';
import {
  EmailProviderInterface,
  EmailSendPayload,
  EmailSendResult,
} from '../email-provider.interface';

/**
 * Bound when no real email provider is configured (or when mock is disallowed in production).
 * Never pretends an email was sent.
 */
@Injectable()
export class UnconfiguredEmailAdapter implements EmailProviderInterface {
  readonly providerName = 'unconfigured-email';
  private readonly logger = new Logger(UnconfiguredEmailAdapter.name);

  async sendEmail(_payload: EmailSendPayload): Promise<EmailSendResult> {
    this.logger.warn('Email delivery skipped: no email provider is configured');
    return {
      provider: this.providerName,
      status: 'FAILED',
      providerReference: null,
      errorMessage: 'No email provider is configured',
    };
  }
}
