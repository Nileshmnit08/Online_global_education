import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { isLiveRole } from '../authorization/account-access';
import {
  AuthContextRecord,
  AuthEventInput,
  AuthenticationProviderRecord,
  CreateGoogleUserInput,
  CreateUserInput,
  IIdentityRepository,
  RotateRefreshInput,
  SessionRecord,
  UserWithRoles,
} from './interfaces/identity.interfaces';

interface UserRow {
  id: string; email: string | null; normalized_email: string | null; mobile_number: string | null; normalized_mobile: string | null;
  password_hash: string | null; account_status: string; email_verified_at: Date | null; mobile_verified_at: Date | null;
  security_version: number; created_at: Date; updated_at: Date; roles: string[] | null;
}

/** The columns of `UserWithRoles`, for a query over `users u`. Roles: live assignments only (see `isLiveRole`). */
const USER_COLUMNS = Prisma.sql`
  u.id::text as id, u.email, u.normalized_email, u.mobile_number, u.normalized_mobile, u.password_hash, u.account_status,
  u.email_verified_at, u.mobile_verified_at, u.security_version, u.created_at, u.updated_at,
  (select coalesce(array_agg(r.code order by ur.assigned_at, ur.id), '{}') from user_roles ur join roles r on r.id = ur.role_id
    where ur.user_id = u.id and ur.status = 'ACTIVE' and (ur.expires_at is null or ur.expires_at > now())) as roles`;

const userFromRow = (row: UserRow): UserWithRoles => ({
  id: row.id,
  email: row.email,
  normalizedEmail: row.normalized_email,
  mobileNumber: row.mobile_number,
  normalizedMobile: row.normalized_mobile,
  passwordHash: row.password_hash,
  accountStatus: row.account_status,
  emailVerifiedAt: row.email_verified_at,
  mobileVerifiedAt: row.mobile_verified_at,
  securityVersion: Number(row.security_version),
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  roles: row.roles ?? [],
});

// Google sign-up runs a dozen or more round trips inside one interactive transaction. With the database
// in another region that passes Prisma's 5 s default, which rolls the new account back (P2028).
export const GOOGLE_SIGNUP_TRANSACTION_OPTIONS = { maxWait: 10_000, timeout: 20_000 };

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

  /**
   * One user that is not deleted, with its live roles, in a single statement. The ordinary finder with the roles
   * included takes three sequential round trips (user, role assignments, roles), and these lookups sit on login,
   * session refresh and profile reads. Same rules as `mapUser`: a role counts only while `isLiveRole` holds.
   */
  private async findUserWhere(condition: Prisma.Sql): Promise<UserWithRoles | null> {
    const [row] = await this.prisma.$queryRaw<UserRow[]>(Prisma.sql`
      select ${USER_COLUMNS} from users u where ${condition} and u.deleted_at is null limit 1`);
    return row ? userFromRow(row) : null;
  }

  async findUserByNormalizedEmail(normalizedEmail: string): Promise<UserWithRoles | null> {
    return this.findUserWhere(Prisma.sql`u.normalized_email = ${normalizedEmail}`);
  }

  async findUserByNormalizedMobile(normalizedMobile: string): Promise<UserWithRoles | null> {
    return this.findUserWhere(Prisma.sql`u.normalized_mobile = ${normalizedMobile}`);
  }

  async findUserById(userId: string): Promise<UserWithRoles | null> {
    return this.findUserWhere(Prisma.sql`u.id = ${userId}::uuid`);
  }

  /**
   * Session refresh in one statement: the session is rotated only if it is the one named, still holds the presented
   * token, is neither revoked nor expired and belongs to an active, undeleted user; the refresh is recorded in the
   * same statement, and the user comes back with its live roles. Null means nothing was rotated, and the caller
   * works out why. Because the stored token is part of the condition, two requests presenting the same token can
   * no longer both succeed.
   */
  async rotateRefreshSession(input: RotateRefreshInput): Promise<UserWithRoles | null> {
    const [row] = await this.prisma.$queryRaw<UserRow[]>(Prisma.sql`
      with rotated as (
        update user_sessions s
           set refresh_token_hash = ${input.newRefreshTokenHash}, expires_at = ${input.newExpiresAt}
         where s.id = ${input.sessionId}::uuid
           and s.user_id = ${input.userId}::uuid
           and s.refresh_token_hash = ${input.presentedRefreshTokenHash}
           and s.revoked_at is null
           and s.expires_at > ${input.now}
           and exists (select 1 from users a where a.id = s.user_id and a.deleted_at is null and a.account_status = 'ACTIVE')
        returning s.user_id
      ), recorded as (
        insert into authentication_events (user_id, event_type, ip_address, device_information)
        select user_id, ${input.event.eventType}, ${input.event.ipAddress}::inet, ${JSON.stringify(input.event.deviceInformation)}::jsonb
          from rotated
      )
      select ${USER_COLUMNS} from rotated join users u on u.id = rotated.user_id`);
    return row ? userFromRow(row) : null;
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

  async revokeSessionAndRecordEvent(sessionId: string, event: AuthEventInput): Promise<void> {
    // One statement: the data-modifying CTE runs whether or not the session was still active (a repeat logout is
    // idempotent and still audited), and the revoke and the audit row commit together or not at all.
    await this.prisma.$executeRaw(Prisma.sql`WITH revoked AS (
      UPDATE user_sessions SET revoked_at = now() WHERE id = ${sessionId}::uuid AND revoked_at IS NULL RETURNING id
    )
    INSERT INTO authentication_events (user_id, event_type, ip_address, device_information)
    VALUES (${event.userId}::uuid, ${event.eventType}, ${event.ipAddress}::inet, ${JSON.stringify(event.deviceInformation)}::jsonb)`);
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

  async findProviderLink(
    providerCode: string,
    providerSubject: string,
  ): Promise<{ link: AuthenticationProviderRecord; user: UserWithRoles } | null> {
    const link = await this.prisma.authenticationProvider.findUnique({
      where: {
        providerCode_providerSubject: { providerCode, providerSubject },
      },
    });
    if (!link) return null;
    const user = await this.findUserById(link.userId);
    if (!user) return null;
    return {
      link: {
        id: link.id,
        userId: link.userId,
        providerCode: link.providerCode,
        providerSubject: link.providerSubject,
        providerEmail: link.providerEmail,
        emailVerified: link.emailVerified,
        linkedAt: link.linkedAt,
      },
      user,
    };
  }

  async findUserProviderLink(
    userId: string,
    providerCode: string,
  ): Promise<AuthenticationProviderRecord | null> {
    const link = await this.prisma.authenticationProvider.findUnique({
      where: {
        userId_providerCode: { userId, providerCode },
      },
    });
    if (!link) return null;
    return {
      id: link.id,
      userId: link.userId,
      providerCode: link.providerCode,
      providerSubject: link.providerSubject,
      providerEmail: link.providerEmail,
      emailVerified: link.emailVerified,
      linkedAt: link.linkedAt,
    };
  }

  async linkProviderAccount(input: {
    userId: string;
    providerCode: string;
    providerSubject: string;
    providerEmail: string | null;
    emailVerified: boolean;
  }): Promise<AuthenticationProviderRecord> {
    const row = await this.prisma.authenticationProvider.create({
      data: {
        userId: input.userId,
        providerCode: input.providerCode,
        providerSubject: input.providerSubject,
        providerEmail: input.providerEmail,
        emailVerified: input.emailVerified,
      },
    });
    return {
      id: row.id,
      userId: row.userId,
      providerCode: row.providerCode,
      providerSubject: row.providerSubject,
      providerEmail: row.providerEmail,
      emailVerified: row.emailVerified,
      linkedAt: row.linkedAt,
    };
  }

  async createGoogleUserWithProvider(input: CreateGoogleUserInput): Promise<UserWithRoles> {
    return this.prisma.$transaction(async (tx) => {
      // Prevent concurrent duplicate user creation for the same Google subject or email
      await tx.$executeRaw(Prisma.sql`select pg_advisory_xact_lock(hashtext(${`${input.providerCode}:${input.providerSubject}`}))`);
      await tx.$executeRaw(Prisma.sql`select pg_advisory_xact_lock(hashtext(${input.normalizedEmail}))`);

      const existingLink = await tx.authenticationProvider.findUnique({
        where: {
          providerCode_providerSubject: {
            providerCode: input.providerCode,
            providerSubject: input.providerSubject,
          },
        },
      });
      if (existingLink) {
        const found = await tx.user.findUnique({
          where: { id: existingLink.userId },
          include: { userRoles: { include: { role: true } } },
        });
        const mapped = this.mapUser(found);
        if (mapped) return mapped;
      }

      const roles = await tx.role.findMany({
        where: { code: { in: input.roleCodes }, isActive: true },
      });
      const user = await tx.user.create({
        data: {
          email: input.email,
          normalizedEmail: input.normalizedEmail,
          passwordHash: null,
          accountStatus: 'ACTIVE',
          emailVerifiedAt: input.emailVerified ? new Date() : null,
          userRoles: {
            create: roles.map((role) => ({
              roleId: role.id,
              scopeType: 'PLATFORM',
              status: 'ACTIVE',
            })),
          },
          profile: {
            create: {
              firstName: input.firstName || 'User',
              lastName: input.lastName,
              displayName: input.displayName,
            },
          },
          authenticationProviders: {
            create: {
              providerCode: input.providerCode,
              providerSubject: input.providerSubject,
              providerEmail: input.normalizedEmail,
              emailVerified: input.emailVerified,
            },
          },
        },
        include: {
          userRoles: { include: { role: true } },
        },
      });

      return this.mapUser(user)!;
    }, GOOGLE_SIGNUP_TRANSACTION_OPTIONS);
  }
}
