import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { isLiveRole } from '../authorization/account-access';
import {
  AuthEventInput,
  CreateUserInput,
  IIdentityRepository,
  AuthContextRecord,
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

  /**
   * Session, user and live roles in a single query. Reading them with the ordinary finders takes four
   * sequential round trips (session, user, role assignments, roles), on every authenticated request, which
   * is where most of a light request's time went on a remote database. The rules are unchanged: a role
   * counts only while active and unexpired (`isLiveRole`), and a deleted user is treated as absent.
   */
  async findAuthContext(sessionId: string, userId: string): Promise<AuthContextRecord> {
    const [row] = await this.prisma.$queryRaw<{
      session_id: string | null; expires_at: Date | null; revoked_at: Date | null;
      user_id: string | null; email: string | null; mobile_number: string | null;
      account_status: string | null; security_version: number | null; deleted_at: Date | null; roles: string[] | null;
    }[]>(Prisma.sql`
      select s.id::text as session_id, s.expires_at, s.revoked_at,
             u.id::text as user_id, u.email, u.mobile_number, u.account_status, u.security_version, u.deleted_at,
             (select coalesce(array_agg(r.code), '{}') from user_roles ur join roles r on r.id = ur.role_id
               where ur.user_id = u.id and ur.status = 'ACTIVE' and (ur.expires_at is null or ur.expires_at > now())) as roles
      from (select 1) one
      left join user_sessions s on s.id = ${sessionId}::uuid
      left join users u on u.id = ${userId}::uuid`);
    return {
      session: row?.session_id ? { id: row.session_id, expiresAt: row.expires_at as Date, revokedAt: row.revoked_at } : null,
      user: row?.user_id && !row.deleted_at
        ? { id: row.user_id, email: row.email, mobileNumber: row.mobile_number, accountStatus: row.account_status as string, securityVersion: Number(row.security_version), roles: row.roles ?? [] }
        : null,
    };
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
