import { EmailNotificationProviderInterface, PushNotificationProviderInterface } from '../interfaces/notifications.interfaces';

/**
 * Bound while no email or push service is configured. Nothing is attempted, so nothing is recorded as sent. The mock
 * adapters stay for tests, which bind them themselves.
 */
export class UnconfiguredEmailProvider implements EmailNotificationProviderInterface {
  readonly providerName = 'NONE';
  readonly available = false;
  async sendEmail() {
    return { success: false, error: 'No email provider is configured' };
  }
}

export class UnconfiguredPushProvider implements PushNotificationProviderInterface {
  readonly providerName = 'NONE';
  readonly available = false;
  async sendPush() {
    return { success: false, error: 'No push provider is configured' };
  }
}
