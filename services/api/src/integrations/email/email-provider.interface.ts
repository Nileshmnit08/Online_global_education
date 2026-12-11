export interface EmailSendPayload {
  to: string;
  from: string;
  subject: string;
  htmlBody: string;
  textBody: string;
}

export interface EmailSendResult {
  provider: string;
  status: 'QUEUED' | 'SENT' | 'FAILED';
  providerReference: string | null;
  errorMessage?: string;
}

export const EMAIL_PROVIDER = Symbol('EMAIL_PROVIDER');

export interface EmailProviderInterface {
  readonly providerName: string;
  sendEmail(payload: EmailSendPayload): Promise<EmailSendResult>;
}
