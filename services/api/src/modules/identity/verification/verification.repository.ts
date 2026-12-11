import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import {
  DeliveryLogRecord,
  DeliveryStatus,
  IVerificationRepository,
  VerificationChannel,
  VerificationRecord,
  VerificationType,
} from './interfaces/verification.interfaces';

@Injectable()
export class VerificationRepository implements IVerificationRepository {
  constructor(private readonly prisma: PrismaService) {}

  async invalidateActiveVerifications(userId: string, type: VerificationType): Promise<void> {
    await this.prisma.userVerification.updateMany({
      where: {
        userId,
        verificationType: type,
        consumedAt: null,
        verifiedAt: null,
      },
      data: {
        consumedAt: new Date(),
      },
    });
  }

  async countRecentVerifications(
    userId: string,
    type: VerificationType,
    since: Date,
  ): Promise<number> {
    return this.prisma.userVerification.count({
      where: {
        userId,
        verificationType: type,
        createdAt: { gte: since },
      },
    });
  }

  async findLatestVerification(
    userId: string,
    type: VerificationType,
  ): Promise<VerificationRecord | null> {
    return this.prisma.userVerification.findFirst({
      where: { userId, verificationType: type },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findActiveByTokenHash(
    type: VerificationType,
    tokenHash: string,
  ): Promise<VerificationRecord | null> {
    return this.prisma.userVerification.findFirst({
      where: {
        verificationType: type,
        tokenHash,
        consumedAt: null,
        verifiedAt: null,
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createVerification(input: {
    userId: string;
    verificationType: VerificationType;
    destination: string;
    tokenHash: string;
    expiresAt: Date;
    maxAttempts: number;
  }): Promise<VerificationRecord> {
    return this.prisma.userVerification.create({
      data: {
        userId: input.userId,
        verificationType: input.verificationType,
        destination: input.destination,
        tokenHash: input.tokenHash,
        expiresAt: input.expiresAt,
        maxAttempts: input.maxAttempts,
      },
    });
  }

  async incrementAttempts(verificationId: string): Promise<VerificationRecord> {
    return this.prisma.userVerification.update({
      where: { id: verificationId },
      data: { attempts: { increment: 1 } },
    });
  }

  async markVerifiedAndConsumed(
    verificationId: string,
    userId: string,
    type: VerificationType,
    destination: string,
  ): Promise<void> {
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.userVerification.updateMany({
        where: {
          id: verificationId,
          consumedAt: null,
          verifiedAt: null,
        },
        data: {
          verifiedAt: now,
          consumedAt: now,
        },
      });

      if (updated.count === 0) {
        throw new Error('Verification already consumed');
      }

      if (type === 'EMAIL') {
        await tx.user.update({
          where: { id: userId },
          data: {
            email: destination,
            normalizedEmail: destination.trim().toLowerCase(),
            emailVerifiedAt: now,
          },
        });
      } else {
        await tx.user.update({
          where: { id: userId },
          data: {
            mobileNumber: destination,
            normalizedMobile: destination.trim().replace(/[^0-9+]/g, ''),
            mobileVerifiedAt: now,
          },
        });
      }
    });
  }

  async createDeliveryLog(input: {
    userId: string;
    verificationId: string;
    channel: VerificationChannel;
    provider: string;
    deliveryStatus: DeliveryStatus;
    providerReference: string | null;
  }): Promise<DeliveryLogRecord> {
    return this.prisma.verificationDeliveryLog.create({
      data: input,
    });
  }
}
