import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'crypto';
import {
  EmailProviderInterface,
  EmailSendPayload,
  EmailSendResult,
} from '../email-provider.interface';

export interface MockSentEmail {
  to: string;
  subject: string;
  htmlBody: string;
  textBody: string;
  sentAt: Date;
}

@Injectable()
export class MockEmailAdapter implements EmailProviderInterface {
  readonly providerName = 'mock-email';
  private readonly logger = new Logger(MockEmailAdapter.name);
  public readonly outbox: MockSentEmail[] = [];
  public simulateFailure = false;

  async sendEmail(payload: EmailSendPayload): Promise<EmailSendResult> {
    if (this.simulateFailure) {
      this.logger.warn('MockEmailAdapter simulated delivery failure');
      return {
        provider: this.providerName,
        status: 'FAILED',
        providerReference: null,
        errorMessage: 'Simulated email provider failure',
      };
    }

    this.outbox.push({
      to: payload.to,
      subject: payload.subject,
      htmlBody: payload.htmlBody,
      textBody: payload.textBody,
      sentAt: new Date(),
    });

    // Never log raw verification URLs/tokens
    this.logger.log(`MockEmailAdapter queued email with subject "${payload.subject}"`);
    return {
      provider: this.providerName,
      status: 'SENT',
      providerReference: `mock-email-${randomUUID()}`,
    };
  }
}
