import { randomUUID } from 'crypto';
import { InMemoryIdentityRepository } from '../../tests/in-memory-identity.repository';
import {
  DeliveryLogRecord,
  DeliveryStatus,
  IVerificationRepository,
  VerificationChannel,
  VerificationRecord,
  VerificationType,
} from '../interfaces/verification.interfaces';

export class InMemoryVerificationRepository implements IVerificationRepository {
  public verifications: VerificationRecord[] = [];
  public deliveryLogs: DeliveryLogRecord[] = [];

  constructor(private readonly identityRepo: InMemoryIdentityRepository) {}

  async invalidateActiveVerifications(userId: string, type: VerificationType): Promise<void> {
    const now = new Date();
    for (const v of this.verifications) {
      if (
        v.userId === userId &&
        v.verificationType === type &&
        !v.consumedAt &&
        !v.verifiedAt
      ) {
        v.consumedAt = now;
      }
    }
  }

  async countRecentVerifications(
    userId: string,
    type: VerificationType,
    since: Date,
  ): Promise<number> {
    return this.verifications.filter(
      (v) => v.userId === userId && v.verificationType === type && v.createdAt >= since,
    ).length;
  }

  async findLatestVerification(
    userId: string,
    type: VerificationType,
  ): Promise<VerificationRecord | null> {
    const matches = this.verifications
      .filter((v) => v.userId === userId && v.verificationType === type)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    return matches[0] ?? null;
  }

  async findActiveByTokenHash(
    type: VerificationType,
    tokenHash: string,
  ): Promise<VerificationRecord | null> {
    return (
      this.verifications.find(
        (v) =>
          v.verificationType === type &&
          v.tokenHash === tokenHash &&
          !v.consumedAt &&
          !v.verifiedAt,
      ) ?? null
    );
  }

  async createVerification(input: {
    userId: string;
    verificationType: VerificationType;
    destination: string;
    tokenHash: string;
    expiresAt: Date;
    maxAttempts: number;
  }): Promise<VerificationRecord> {
    const record: VerificationRecord = {
      id: randomUUID(),
      userId: input.userId,
      verificationType: input.verificationType,
      destination: input.destination,
      tokenHash: input.tokenHash,
      expiresAt: input.expiresAt,
      attempts: 0,
      maxAttempts: input.maxAttempts,
      verifiedAt: null,
      consumedAt: null,
      createdAt: new Date(),
    };
    this.verifications.push(record);
    return record;
  }

  async incrementAttempts(verificationId: string): Promise<VerificationRecord> {
    const record = this.verifications.find((v) => v.id === verificationId);
    if (!record) throw new Error('Verification record not found');
    record.attempts += 1;
    return record;
  }

  async markVerifiedAndConsumed(
    verificationId: string,
    userId: string,
    type: VerificationType,
    destination: string,
  ): Promise<void> {
    const now = new Date();
    const record = this.verifications.find((v) => v.id === verificationId);
    if (!record || record.consumedAt || record.verifiedAt) {
      throw new Error('Verification already consumed');
    }
    record.verifiedAt = now;
    record.consumedAt = now;

    const user = this.identityRepo.users.find((u) => u.id === userId);
    if (user) {
      if (type === 'EMAIL') {
        user.email = destination;
        user.normalizedEmail = destination.trim().toLowerCase();
        user.emailVerifiedAt = now;
      } else {
        user.mobileNumber = destination;
        user.normalizedMobile = destination.trim().replace(/[^0-9+]/g, '');
        user.mobileVerifiedAt = now;
      }
    }
  }

  async createDeliveryLog(input: {
    userId: string;
    verificationId: string;
    channel: VerificationChannel;
    provider: string;
    deliveryStatus: DeliveryStatus;
    providerReference: string | null;
  }): Promise<DeliveryLogRecord> {
    const log: DeliveryLogRecord = {
      id: randomUUID(),
      ...input,
      createdAt: new Date(),
    };
    this.deliveryLogs.push(log);
    return log;
  }
}
