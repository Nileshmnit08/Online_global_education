import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'crypto';
import {
  EmailNotificationProviderInterface,
  PushNotificationProviderInterface,
} from '../interfaces/notifications.interfaces';

@Injectable()
export class MockPushAdapter implements PushNotificationProviderInterface {
  readonly providerName = 'MOCK_PUSH';
  private readonly logger = new Logger(MockPushAdapter.name);

  async sendPush(input: {
    deviceToken: string;
    platform: 'ANDROID' | 'IOS' | 'WEB';
    title: string;
    previewBody: string;
  }) {
    if (input.deviceToken.startsWith('INVALID_')) {
      return { success: false, invalidToken: true, error: 'Device token rejected by provider' };
    }
    if (input.deviceToken.startsWith('TIMEOUT_')) {
      return { success: false, invalidToken: false, error: 'Push provider timeout' };
    }
    this.logger.log(`MockPushAdapter dispatched ${input.platform} notification: ${input.title}`);
    return { success: true, providerMessageId: `push-${randomUUID()}` };
  }
}

@Injectable()
export class MockEmailNotificationAdapter implements EmailNotificationProviderInterface {
  readonly providerName = 'MOCK_EMAIL';
  private readonly logger = new Logger(MockEmailNotificationAdapter.name);

  async sendEmail(input: { toEmail: string; subject: string; bodyText: string }) {
    this.logger.log(`MockEmailNotificationAdapter queued email: ${input.subject}`);
    return { success: true, providerMessageId: `email-${randomUUID()}` };
  }
}
