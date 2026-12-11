export interface SmsSendPayload {
  to: string;
  message: string;
}

export interface SmsSendResult {
  provider: string;
  status: 'QUEUED' | 'SENT' | 'FAILED';
  providerReference: string | null;
  errorMessage?: string;
}

export const SMS_PROVIDER = Symbol('SMS_PROVIDER');

export interface SmsProviderInterface {
  readonly providerName: string;
  sendSms(payload: SmsSendPayload): Promise<SmsSendResult>;
}
