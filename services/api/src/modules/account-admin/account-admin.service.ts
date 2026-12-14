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
import { ACCOUNT_ROLES, AccountRole, CreateAccountDto, UpdateAccountDto } from './account-admin.dto';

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

  async detail(id: string) {
    const user = await this.load(id);
    const [lastLogin, activeSessions, link] = await Promise.all([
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
      createdAt: user.createdAt,
      lastLoginAt: lastLogin?.createdAt ?? null,
      activeSessions,
      invitationPending: !user.passwordHash,
      linkExpiresAt: link?.expiresAt ?? null,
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
}
