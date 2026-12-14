import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { isLiveRole } from '../authorization/account-access';
import {
  AuthEventInput,
  CreateUserInput,
  IIdentityRepository,
  SessionRecord,
  UserWithRoles,
} from './interfaces/identity.interfaces';

@Injectable()
export class IdentityRepository implements IIdentityRepository {
  constructor(private readonly prisma: PrismaService) {}

  private mapUser(
    row: Prisma.UserGetPayload<{
      include: { userRoles: { include: { role: true } } };
    }> | null,
  ): UserWithRoles | null {
    if (!row || row.deletedAt) return null;
    return {
      id: row.id,
      email: row.email,
      normalizedEmail: row.normalizedEmail,
      mobileNumber: row.mobileNumber,
      normalizedMobile: row.normalizedMobile,
      passwordHash: row.passwordHash,
      accountStatus: row.accountStatus,
      emailVerifiedAt: row.emailVerifiedAt,
      mobileVerifiedAt: row.mobileVerifiedAt,
      securityVersion: row.securityVersion,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      // Revoked and expired assignments stay in the table for history but grant nothing.
      roles: row.userRoles.filter((ur) => isLiveRole(ur)).map((ur) => ur.role.code),
    };
  }

  async findUserByNormalizedEmail(normalizedEmail: string): Promise<UserWithRoles | null> {
    const user = await this.prisma.user.findFirst({
      where: { normalizedEmail, deletedAt: null },
      include: { userRoles: { include: { role: true } } },
    });
    return this.mapUser(user);
  }

  async findUserByNormalizedMobile(normalizedMobile: string): Promise<UserWithRoles | null> {
    const user = await this.prisma.user.findFirst({
      where: { normalizedMobile, deletedAt: null },
      include: { userRoles: { include: { role: true } } },
    });
    return this.mapUser(user);
  }

  async findUserById(userId: string): Promise<UserWithRoles | null> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { userRoles: { include: { role: true } } },
    });
    return this.mapUser(user);
  }

  async createUserWithRoles(input: CreateUserInput): Promise<UserWithRoles> {
    const created = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: input.email,
          normalizedEmail: input.normalizedEmail,
          mobileNumber: input.mobileNumber,
          normalizedMobile: input.normalizedMobile,
          passwordHash: input.passwordHash,
          accountStatus: 'ACTIVE',
        },
      });

      const roles = await tx.role.findMany({
        where: { code: { in: input.roleCodes } },
      });

      if (roles.length !== input.roleCodes.length) {
        throw new Error('One or more requested roles do not exist');
      }

      await tx.userRole.createMany({
        data: roles.map((r) => ({
          userId: user.id,
          roleId: r.id,
        })),
      });

      return tx.user.findUniqueOrThrow({
        where: { id: user.id },
        include: { userRoles: { include: { role: true } } },
      });
    });

    return this.mapUser(created)!;
  }

  async createSession(input: {
    userId: string;
    refreshTokenHash: string;
    deviceId: string | null;
    ipAddress: string | null;
    expiresAt: Date;
  }): Promise<SessionRecord> {
    return this.prisma.userSession.create({
      data: {
        userId: input.userId,
        refreshTokenHash: input.refreshTokenHash,
        deviceId: input.deviceId,
        ipAddress: input.ipAddress,
        expiresAt: input.expiresAt,
      },
    });
  }

  async findSessionById(sessionId: string): Promise<SessionRecord | null> {
    return this.prisma.userSession.findUnique({ where: { id: sessionId } });
  }

  async rotateSessionToken(
    sessionId: string,
    newRefreshTokenHash: string,
    newExpiresAt: Date,
  ): Promise<void> {
    await this.prisma.userSession.update({
      where: { id: sessionId },
      data: {
        refreshTokenHash: newRefreshTokenHash,
        expiresAt: newExpiresAt,
      },
    });
  }

  async revokeSession(sessionId: string): Promise<void> {
    await this.prisma.userSession.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async revokeAllUserSessions(userId: string): Promise<void> {
    await this.prisma.userSession.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async recordAuthEvent(event: AuthEventInput): Promise<void> {
    await this.prisma.authenticationEvent.create({
      data: {
        userId: event.userId,
        eventType: event.eventType,
        ipAddress: event.ipAddress,
        deviceInformation: event.deviceInformation as Prisma.InputJsonValue,
      },
    });
  }
}
