import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'crypto';
import {
  SmsProviderInterface,
  SmsSendPayload,
  SmsSendResult,
} from '../sms-provider.interface';

export interface MockSentSms {
  to: string;
  message: string;
  sentAt: Date;
}

@Injectable()
export class MockSmsAdapter implements SmsProviderInterface {
  readonly providerName = 'mock-sms';
  private readonly logger = new Logger(MockSmsAdapter.name);
  public readonly outbox: MockSentSms[] = [];
  public simulateFailure = false;

  async sendSms(payload: SmsSendPayload): Promise<SmsSendResult> {
    if (this.simulateFailure) {
      this.logger.warn('MockSmsAdapter simulated delivery failure');
      return {
        provider: this.providerName,
        status: 'FAILED',
        providerReference: null,
        errorMessage: 'Simulated SMS provider failure',
      };
    }

    this.outbox.push({
      to: payload.to,
      message: payload.message,
      sentAt: new Date(),
    });

    // Never log raw OTPs or full mobile numbers
    this.logger.log('MockSmsAdapter dispatched verification SMS');
    return {
      provider: this.providerName,
      status: 'SENT',
      providerReference: `mock-sms-${randomUUID()}`,
    };
  }
}
