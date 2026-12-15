import { randomUUID } from 'crypto';
import { InMemoryIdentityRepository } from '../../tests/in-memory-identity.repository';
import {
  IPasswordRecoveryRepository,
  PasswordResetRequestRecord,
  PasswordSecurityEventRecord,
  RecoveryMethod,
} from '../interfaces/password-recovery.interfaces';

export class InMemoryPasswordRecoveryRepository implements IPasswordRecoveryRepository {
  public requests: PasswordResetRequestRecord[] = [];
  public securityEvents: PasswordSecurityEventRecord[] = [];

  constructor(private readonly identityRepo: InMemoryIdentityRepository) {}

  async revokeActiveRequests(userId: string, method: RecoveryMethod): Promise<void> {
    const now = new Date();
    for (const r of this.requests) {
      if (r.userId === userId && r.recoveryMethod === method && !r.consumedAt && !r.revokedAt) {
        r.revokedAt = now;
      }
    }
  }

  async findLatestRequest(
    userId: string,
    method: RecoveryMethod,
  ): Promise<PasswordResetRequestRecord | null> {
    const list = this.requests
      .filter((r) => r.userId === userId && r.recoveryMethod === method)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    return list[0] ?? null;
  }

  async createResetRequest(input: {
    userId: string;
    recoveryMethod: RecoveryMethod;
    destination: string;
    tokenHash: string;
    expiresAt: Date;
    maxAttempts: number;
  }): Promise<PasswordResetRequestRecord> {
    const record: PasswordResetRequestRecord = {
      id: randomUUID(),
      userId: input.userId,
      recoveryMethod: input.recoveryMethod,
      destination: input.destination,
      tokenHash: input.tokenHash,
      expiresAt: input.expiresAt,
      attempts: 0,
      maxAttempts: input.maxAttempts,
      consumedAt: null,
      revokedAt: null,
      createdAt: new Date(),
    };
    this.requests.push(record);
    return record;
  }

  async findActiveByTokenHash(tokenHash: string): Promise<PasswordResetRequestRecord | null> {
    return (
      this.requests.find(
        (r) => r.tokenHash === tokenHash && !r.consumedAt && !r.revokedAt,
      ) ?? null
    );
  }

  async incrementAttempts(requestId: string): Promise<PasswordResetRequestRecord> {
    const rec = this.requests.find((r) => r.id === requestId);
    if (!rec) throw new Error('Request not found');
    rec.attempts += 1;
    return rec;
  }

  async consumeAndUpdatePassword(input: {
    requestId: string;
    userId: string;
    newPasswordHash: string;
  }): Promise<void> {
    const now = new Date();
    const rec = this.requests.find((r) => r.id === input.requestId);
    if (!rec || rec.consumedAt || rec.revokedAt) {
      throw new Error('Reset token already consumed');
    }
    rec.consumedAt = now;

    const user = this.identityRepo.users.find((u) => u.id === input.userId);
    if (user) {
      user.passwordHash = input.newPasswordHash;
      user.securityVersion += 1;
    }

    await this.identityRepo.revokeAllUserSessions(input.userId);
  }

  async changePassword(input: { userId: string; newPasswordHash: string; keepSessionId: string }): Promise<void> {
    const user = this.identityRepo.users.find((u) => u.id === input.userId);
    if (user) user.passwordHash = input.newPasswordHash;
    for (const s of this.identityRepo.sessions) {
      if (s.userId === input.userId && s.id !== input.keepSessionId && !s.revokedAt) s.revokedAt = new Date();
    }
    await this.revokeActiveRequests(input.userId, 'EMAIL');
    await this.revokeActiveRequests(input.userId, 'MOBILE');
  }

  async recordSecurityEvent(input: {
    userId: string;
    eventType: string;
    ipAddress: string | null;
    userAgent: string | null;
  }): Promise<void> {
    this.securityEvents.push({
      id: randomUUID(),
      userId: input.userId,
      eventType: input.eventType,
      ipAddress: input.ipAddress,
      userAgent: input.userAgent,
      createdAt: new Date(),
    });
  }

  async listSecurityEvents(
    userId: string,
    limit = 20,
  ): Promise<PasswordSecurityEventRecord[]> {
    return this.securityEvents
      .filter((e) => e.userId === userId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, limit);
  }
}
