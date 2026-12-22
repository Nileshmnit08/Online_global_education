import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { normalizeEmail, normalizeMobile } from '../../common/validators/identifier.normalizer';
import { PrismaService } from '../../database/prisma.service';
import { assertMayManage, isLiveRole } from '../authorization/account-access';
import { AuthorizationService } from '../authorization/authorization.service';
import { AUTHORIZATION_REPOSITORY, IAuthorizationRepository } from '../authorization/interfaces/authorization.interfaces';
import { AuthenticatedUser } from '../identity/interfaces/identity.interfaces';
import { PasswordRecoveryService } from '../identity/password-recovery/password-recovery.service';
import { IUsersRepository, USERS_REPOSITORY } from '../users/interfaces/users.interfaces';
import { ACCOUNT_ROLES, AccountRole, BulkAccountStatusDto, CreateAccountDto, UpdateAccountDto } from './account-admin.dto';
import { MEMBER_ROLES } from '../authorization/account-access';
import { SearchUsersQueryDto } from '../users/dto/users.dto';

function csvCell(value: string | null | undefined): string {
  const raw = value ?? '';
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

/**
 * Administration of other people's accounts, on the platform's own users, roles and reset tokens.
 * Passwords are only ever set by the account holder: nothing here reads, sets or returns one.
 */
@Injectable()
export class AccountAdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authorization: AuthorizationService,
    private readonly recovery: PasswordRecoveryService,
    @Inject(AUTHORIZATION_REPOSITORY) private readonly authzRepo: IAuthorizationRepository,
    @Inject(USERS_REPOSITORY) private readonly usersRepo: IUsersRepository,
  ) {}

  private async load(id: string) {
    const user = await this.prisma.user.findFirst({
      where: { id, deletedAt: null },
      include: { profile: true, userRoles: { include: { role: true } } },
    });
    if (!user) throw new NotFoundException('User not found');
    return { ...user, roles: user.userRoles.filter((row) => isLiveRole(row)).map((row) => row.role.code) };
  }

  private async manageable(actor: AuthenticatedUser, id: string) {
    const target = await this.load(id);
    assertMayManage(actor, target.roles);
    return target;
  }

  private audit(actor: AuthenticatedUser, targetUserId: string, action: string, detail: Record<string, unknown> = {}) {
    return this.authzRepo.recordAuditLog({
      actorUserId: actor.userId,
      targetUserId,
      action,
      resourceType: 'USER',
      resourceId: targetUserId,
      oldValue: null,
      newValue: detail,
    });
  }

  private async assertUnused(email: string | null, mobile: string | null, ownId?: string) {
    const not = ownId ? { id: { not: ownId } } : {};
    if (email && (await this.prisma.user.findFirst({ where: { normalizedEmail: email, ...not }, select: { id: true } }))) {
      throw new ConflictException('An account with this email already exists');
    }
    if (mobile && (await this.prisma.user.findFirst({ where: { normalizedMobile: mobile, ...not }, select: { id: true } }))) {
      throw new ConflictException('An account with this mobile number already exists');
    }
  }

  async summary() {
    const groups = await this.prisma.user.groupBy({
      by: ['accountStatus'],
      where: { deletedAt: null },
      _count: { _all: true },
    });
    const countOf = (status: string) => groups.find((g) => g.accountStatus === status)?._count._all ?? 0;
    const totalUsers = groups.reduce((sum, g) => sum + g._count._all, 0);
    return {
      totalUsers,
      activeUsers: countOf('ACTIVE'),
      pendingUsers: countOf('PENDING'),
      suspendedUsers: countOf('SUSPENDED') + countOf('LOCKED'),
    };
  }

  async detail(id: string) {
    const user = await this.load(id);
    const [lastLogin, activeSessions, link, activeEnrolments, tutorProfile, linkedStudents] = await Promise.all([
      this.prisma.authenticationEvent.findFirst({
        where: { userId: id, eventType: 'LOGIN_SUCCEEDED' },
        orderBy: { createdAt: 'desc' },
        select: { createdAt: true },
      }),
      this.prisma.userSession.count({ where: { userId: id, revokedAt: null, expiresAt: { gt: new Date() } } }),
      this.prisma.passwordResetRequest.findFirst({
        where: { userId: id, recoveryMethod: 'EMAIL', consumedAt: null, revokedAt: null, expiresAt: { gt: new Date() } },
        orderBy: { createdAt: 'desc' },
        select: { expiresAt: true },
      }),
      user.roles.includes('STUDENT')
        ? this.prisma.studentCourseEnrolment.count({ where: { studentId: id, status: 'ACTIVE' } })
        : Promise.resolve(0),
      user.roles.includes('TUTOR')
        ? this.prisma.tutorProfile.findUnique({ where: { userId: id }, select: { verificationStatus: true } })
        : Promise.resolve(null),
      user.roles.includes('PARENT')
        ? this.prisma.studentGuardianRelationship.count({ where: { guardianUserId: id, accessStatus: 'ACTIVE' } })
        : Promise.resolve(0),
    ]);
    // Listed field by field: the password hash must never reach a response.
    return {
      id: user.id,
      email: user.email,
      mobileNumber: user.mobileNumber,
      firstName: user.profile?.firstName ?? null,
      lastName: user.profile?.lastName ?? null,
      roles: user.roles,
      accountStatus: user.accountStatus,
      emailVerifiedAt: user.emailVerifiedAt,
      mobileVerifiedAt: user.mobileVerifiedAt,
      createdAt: user.createdAt,
      lastLoginAt: lastLogin?.createdAt ?? null,
      activeSessions,
      invitationPending: !user.passwordHash,
      linkExpiresAt: link?.expiresAt ?? null,
      relatedSummary: {
        activeEnrolments,
        tutorVerificationStatus: tutorProfile?.verificationStatus ?? null,
        linkedStudents,
      },
    };
  }

  async create(actor: AuthenticatedUser, dto: CreateAccountDto) {
    assertMayManage(actor, [dto.role]);
    const email = normalizeEmail(dto.email)!;
    const mobile = normalizeMobile(dto.mobileNumber);
    await this.assertUnused(email, mobile);

    const role = await this.prisma.role.findFirst({ where: { code: dto.role, isActive: true } });
    if (!role) throw new BadRequestException('That role is not available. Check that the database migrations are applied.');

    let id: string;
    try {
      const user = await this.prisma.user.create({
        data: {
          email: dto.email.trim(),
          normalizedEmail: email,
          mobileNumber: dto.mobileNumber?.trim() || null,
          normalizedMobile: mobile,
          passwordHash: null,
          accountStatus: 'PENDING',
          profile: { create: { firstName: dto.firstName.trim(), lastName: dto.lastName?.trim() || null } },
          userRoles: { create: { roleId: role.id, assignedBy: actor.userId } },
        },
        select: { id: true },
      });
      id = user.id;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('An account with this email or mobile number already exists');
      }
      throw error;
    }
    await this.usersRepo.ensureRoleProfile(id, dto.role);
    await this.audit(actor, id, 'USER_CREATED', { roleKey: dto.role });

    const delivery = await this.sendLink(actor, id, email, 'INVITE');
    return { user: await this.detail(id), delivery };
  }

  private async sendLink(actor: AuthenticatedUser, id: string, email: string, purpose: 'INVITE' | 'RESET') {
    const delivery = await this.recovery.sendAccountLink({ id, email }, purpose);
    await this.audit(actor, id, purpose === 'INVITE' ? 'INVITATION_SENT' : 'PASSWORD_RESET_INITIATED', { delivery });
    return delivery;
  }

  async update(actor: AuthenticatedUser, id: string, dto: UpdateAccountDto) {
    const target = await this.manageable(actor, id);
    const email = dto.email === undefined ? undefined : normalizeEmail(dto.email);
    const emailChanges = email !== undefined && email !== target.normalizedEmail;
    if (emailChanges && target.passwordHash) {
      throw new BadRequestException('The sign-in email can only be changed before the invitation is accepted.');
    }
    const mobile = dto.mobileNumber === undefined ? undefined : normalizeMobile(dto.mobileNumber);
    const mobileChanges = mobile !== undefined && mobile !== target.normalizedMobile;
    await this.assertUnused(emailChanges ? email! : null, mobileChanges ? mobile! : null, id);

    const names = {
      ...(dto.firstName !== undefined ? { firstName: dto.firstName.trim() } : {}),
      ...(dto.lastName !== undefined ? { lastName: dto.lastName.trim() || null } : {}),
    };
    await this.prisma.$transaction(async (tx) => {
      if (emailChanges || mobileChanges) {
        await tx.user.update({
          where: { id },
          data: {
            ...(emailChanges ? { email: dto.email!.trim(), normalizedEmail: email, emailVerifiedAt: null } : {}),
            ...(mobileChanges
              ? { mobileNumber: dto.mobileNumber!.trim() || null, normalizedMobile: mobile, mobileVerifiedAt: null }
              : {}),
          },
        });
      }
      if (emailChanges) {
        // A link already sent to the old address must stop working.
        await tx.passwordResetRequest.updateMany({
          where: { userId: id, consumedAt: null, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }
      if (Object.keys(names).length) {
        await tx.userProfile.upsert({
          where: { userId: id },
          create: { userId: id, firstName: target.profile?.firstName ?? 'User', ...names },
          update: names,
        });
      }
    });
    const changed = [...Object.keys(names), ...(emailChanges ? ['email'] : []), ...(mobileChanges ? ['mobileNumber'] : [])];
    if (changed.length) await this.audit(actor, id, 'USER_PROFILE_UPDATED', { fields: changed });
    return this.detail(id);
  }

  async invite(actor: AuthenticatedUser, id: string) {
    const target = await this.manageable(actor, id);
    if (target.passwordHash) {
      throw new BadRequestException('This person has already set a password. Send a password reset instead.');
    }
    if (target.accountStatus !== 'PENDING' || !target.normalizedEmail) {
      throw new BadRequestException('Only a pending account with an email address can be invited.');
    }
    return { delivery: await this.sendLink(actor, id, target.normalizedEmail, 'INVITE') };
  }

  async resetPassword(actor: AuthenticatedUser, id: string) {
    const target = await this.manageable(actor, id);
    if (!target.passwordHash) throw new BadRequestException('This person has not accepted the invitation. Resend it instead.');
    if (target.accountStatus !== 'ACTIVE') throw new BadRequestException('Activate the account before resetting its password.');
    if (!target.normalizedEmail) throw new BadRequestException('This account has no email address to send a reset link to.');
    return { delivery: await this.sendLink(actor, id, target.normalizedEmail, 'RESET') };
  }

  async revokeSessions(actor: AuthenticatedUser, id: string) {
    await this.manageable(actor, id);
    const { count } = await this.prisma.userSession.updateMany({
      where: { userId: id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await this.audit(actor, id, 'SESSIONS_REVOKED', { count });
    return { revoked: count };
  }

  /** Makes `role` the account's platform role. Custom roles are left as they are. */
  async changeRole(actor: AuthenticatedUser, id: string, role: AccountRole) {
    if (actor.userId === id) throw new ForbiddenException('You cannot change your own role.');
    const target = await this.load(id);
    assertMayManage(actor, [...target.roles, role]);
    if (target.roles.includes('SUPER_ADMIN') && role !== 'SUPER_ADMIN') {
      await this.assertNotLastActiveSuperAdmin([id]);
    }

    const wanted = await this.prisma.role.findFirst({ where: { code: role, isActive: true } });
    if (!wanted) throw new BadRequestException('That role is not available.');
    // Add before removing, so a failure part-way never leaves the account with no role.
    if (!target.roles.includes(role)) {
      await this.authorization.assignUserRole(actor, id, { roleId: wanted.id, scopeType: 'PLATFORM' });
    }
    const replaced = target.userRoles.filter(
      (row) => isLiveRole(row) && row.role.code !== role && (ACCOUNT_ROLES as readonly string[]).includes(row.role.code),
    );
    for (const roleId of new Set(replaced.map((row) => row.roleId))) {
      await this.authorization.revokeUserRole(actor, id, roleId);
    }
    await this.usersRepo.ensureRoleProfile(id, role);
    return this.detail(id);
  }

  async history(id: string) {
    await this.load(id);
    const rows = await this.prisma.authorizationAuditLog.findMany({
      where: { targetUserId: id },
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: { actorUser: { select: { email: true } } },
    });
    return rows.map((row) => ({
      id: row.id,
      action: row.action,
      actorUserId: row.actorUserId,
      actorEmail: row.actorUser?.email ?? null,
      detail: row.newValue,
      createdAt: row.createdAt,
    }));
  }

  private async assertNotLastActiveSuperAdmin(excludedUserIds: string[]) {
    const remaining = await this.prisma.user.count({
      where: {
        id: { notIn: excludedUserIds },
        deletedAt: null,
        accountStatus: 'ACTIVE',
        userRoles: { some: { status: 'ACTIVE', role: { code: 'SUPER_ADMIN', isActive: true } } },
      },
    });
    if (remaining === 0) {
      throw new ForbiddenException('The last active Super Admin account cannot be deactivated or downgraded.');
    }
  }

  async bulkUpdateStatus(actor: AuthenticatedUser, dto: BulkAccountStatusDto) {
    if (dto.userIds.includes(actor.userId)) {
      throw new ForbiddenException('You cannot change the status of your own account.');
    }

    const targets = await this.prisma.user.findMany({
      where: { id: { in: dto.userIds }, deletedAt: null },
      select: {
        id: true,
        passwordHash: true,
        accountStatus: true,
        userRoles: { include: { role: true } },
      },
    });

    if (targets.length !== dto.userIds.length) {
      throw new NotFoundException('One or more selected users were not found.');
    }

    for (const target of targets) {
      const roles = target.userRoles.filter((row) => isLiveRole(row)).map((row) => row.role.code);
      assertMayManage(actor, roles);
      if (dto.status === 'ACTIVE' && !target.passwordHash) {
        throw new BadRequestException('Cannot activate an account with a pending invitation.');
      }
    }
    if (dto.status !== 'ACTIVE') {
      const superAdmins = targets.filter((t) =>
        t.userRoles.some((row) => isLiveRole(row) && row.role.code === 'SUPER_ADMIN'),
      );
      if (superAdmins.length > 0) {
        await this.assertNotLastActiveSuperAdmin(superAdmins.map((s) => s.id));
      }
      // Taking access away is on record against each person, so it says why.
      if (!dto.reason?.trim()) throw new BadRequestException('Give a reason to deactivate these accounts.');
    }

    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      await tx.user.updateMany({
        where: { id: { in: dto.userIds }, deletedAt: null },
        data: { accountStatus: dto.status },
      });
      if (dto.status === 'SUSPENDED') {
        await tx.userSession.updateMany({
          where: { userId: { in: dto.userIds }, revokedAt: null },
          data: { revokedAt: now },
        });
      }
    });

    await this.authzRepo.recordAuditLog({
      actorUserId: actor.userId,
      targetUserId: null,
      action: 'BULK_ACCOUNT_STATUS_UPDATED',
      resourceType: 'USER',
      resourceId: null,
      oldValue: null,
      newValue: {
        count: dto.userIds.length,
        userIds: dto.userIds,
        accountStatus: dto.status,
        reason: dto.reason?.trim() ?? null,
      },
    });

    return { updatedCount: dto.userIds.length, status: dto.status };
  }

  async exportUsersCsv(actor: AuthenticatedUser, query: SearchUsersQueryDto): Promise<string> {
    const rows = await this.usersRepo.searchUsers({
      ...query,
      limit: Math.min(query.limit ?? 500, 1000),
      offset: query.offset ?? 0,
    });
    const isSuperAdmin = actor.roles.includes('SUPER_ADMIN');
    const filtered = isSuperAdmin
      ? rows
      : rows.filter((r) => r.roles.every((role) => MEMBER_ROLES.includes(role)));

    const header = ['ID', 'Name', 'Email', 'Mobile', 'Roles', 'Status', 'Registered', 'Last Sign-in']
      .map(csvCell)
      .join(',');
    const lines = filtered.map((u) =>
      [
        u.id,
        [u.firstName, u.lastName].filter(Boolean).join(' ') || 'Unnamed',
        u.email ?? '',
        u.mobileNumber ?? '',
        u.roles.join('; '),
        u.accountStatus,
        u.createdAt instanceof Date ? u.createdAt.toISOString() : String(u.createdAt),
        u.lastLoginAt ? (u.lastLoginAt instanceof Date ? u.lastLoginAt.toISOString() : String(u.lastLoginAt)) : '',
      ]
        .map(csvCell)
        .join(','),
    );
    return [header, ...lines].join('\r\n');
  }
}
