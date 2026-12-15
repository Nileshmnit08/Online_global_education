import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import {
  IPasswordRecoveryRepository,
  PasswordResetRequestRecord,
  PasswordSecurityEventRecord,
  RecoveryMethod,
} from './interfaces/password-recovery.interfaces';

@Injectable()
export class PasswordRecoveryRepository implements IPasswordRecoveryRepository {
  constructor(private readonly prisma: PrismaService) {}

  async revokeActiveRequests(userId: string, method: RecoveryMethod): Promise<void> {
    await this.prisma.passwordResetRequest.updateMany({
      where: {
        userId,
        recoveryMethod: method,
        consumedAt: null,
        revokedAt: null,
      },
      data: { revokedAt: new Date() },
    });
  }

  async findLatestRequest(
    userId: string,
    method: RecoveryMethod,
  ): Promise<PasswordResetRequestRecord | null> {
    return this.prisma.passwordResetRequest.findFirst({
      where: { userId, recoveryMethod: method },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createResetRequest(input: {
    userId: string;
    recoveryMethod: RecoveryMethod;
    destination: string;
    tokenHash: string;
    expiresAt: Date;
    maxAttempts: number;
  }): Promise<PasswordResetRequestRecord> {
    return this.prisma.passwordResetRequest.create({ data: input });
  }

  async findActiveByTokenHash(tokenHash: string): Promise<PasswordResetRequestRecord | null> {
    return this.prisma.passwordResetRequest.findFirst({
      where: {
        tokenHash,
        consumedAt: null,
        revokedAt: null,
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async incrementAttempts(requestId: string): Promise<PasswordResetRequestRecord> {
    return this.prisma.passwordResetRequest.update({
      where: { id: requestId },
      data: { attempts: { increment: 1 } },
    });
  }

  async consumeAndUpdatePassword(input: {
    requestId: string;
    userId: string;
    newPasswordHash: string;
    activate?: boolean;
  }): Promise<void> {
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.passwordResetRequest.updateMany({
        where: {
          id: input.requestId,
          consumedAt: null,
          revokedAt: null,
        },
        data: { consumedAt: now },
      });

      if (updated.count === 0) {
        throw new Error('Reset token already consumed');
      }

      await tx.user.update({
        where: { id: input.userId },
        data: {
          passwordHash: input.newPasswordHash,
          passwordChangedAt: now,
          securityVersion: { increment: 1 },
          ...(input.activate ? { accountStatus: 'ACTIVE', emailVerifiedAt: now } : {}),
        },
      });

      await tx.userSession.updateMany({
        where: { userId: input.userId, revokedAt: null },
        data: { revokedAt: now },
      });
    });
  }

  async changePassword(input: { userId: string; newPasswordHash: string; keepSessionId: string }): Promise<void> {
    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id: input.userId }, data: { passwordHash: input.newPasswordHash, passwordChangedAt: now } }),
      this.prisma.userSession.updateMany({ where: { userId: input.userId, revokedAt: null, id: { not: input.keepSessionId } }, data: { revokedAt: now } }),
      // A reset link asked for before the change must not be able to undo it.
      this.prisma.passwordResetRequest.updateMany({ where: { userId: input.userId, consumedAt: null, revokedAt: null }, data: { revokedAt: now } }),
    ]);
  }

  async recordSecurityEvent(input: {
    userId: string;
    eventType: string;
    ipAddress: string | null;
    userAgent: string | null;
  }): Promise<void> {
    await this.prisma.passwordSecurityEvent.create({ data: input });
  }

  async listSecurityEvents(
    userId: string,
    limit = 20,
  ): Promise<PasswordSecurityEventRecord[]> {
    return this.prisma.passwordSecurityEvent.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
  }
}
