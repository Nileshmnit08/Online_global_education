export type VerificationType = 'EMAIL' | 'MOBILE';
export type VerificationChannel = 'EMAIL' | 'SMS';
export type DeliveryStatus = 'QUEUED' | 'SENT' | 'FAILED';

export interface VerificationRecord {
  id: string;
  userId: string;
  verificationType: VerificationType;
  destination: string;
  tokenHash: string;
  expiresAt: Date;
  attempts: number;
  maxAttempts: number;
  verifiedAt: Date | null;
  consumedAt: Date | null;
  createdAt: Date;
}

export interface DeliveryLogRecord {
  id: string;
  userId: string;
  verificationId: string;
  channel: VerificationChannel;
  provider: string;
  deliveryStatus: DeliveryStatus;
  providerReference: string | null;
  createdAt: Date;
}

export const VERIFICATION_REPOSITORY = Symbol('VERIFICATION_REPOSITORY');

export interface IVerificationRepository {
  invalidateActiveVerifications(userId: string, type: VerificationType): Promise<void>;
  countRecentVerifications(userId: string, type: VerificationType, since: Date): Promise<number>;
  findLatestVerification(userId: string, type: VerificationType): Promise<VerificationRecord | null>;
  findActiveByTokenHash(type: VerificationType, tokenHash: string): Promise<VerificationRecord | null>;
  createVerification(input: {
    userId: string;
    verificationType: VerificationType;
    destination: string;
    tokenHash: string;
    expiresAt: Date;
    maxAttempts: number;
  }): Promise<VerificationRecord>;
  incrementAttempts(verificationId: string): Promise<VerificationRecord>;
  markVerifiedAndConsumed(
    verificationId: string,
    userId: string,
    type: VerificationType,
    destination: string,
  ): Promise<void>;
  createDeliveryLog(input: {
    userId: string;
    verificationId: string;
    channel: VerificationChannel;
    provider: string;
    deliveryStatus: DeliveryStatus;
    providerReference: string | null;
  }): Promise<DeliveryLogRecord>;
}
