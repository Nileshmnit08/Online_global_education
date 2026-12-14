import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuthenticatedUser } from '../identity/interfaces/identity.interfaces';
import { assertMayManage, isLiveRole } from './account-access';
import { AssignUserRoleDto } from './dto/authorization.dto';
import {
  AUTHORIZATION_REPOSITORY,
  AuthorizationAuditRecord,
  IAuthorizationRepository,
  UserAccessProfile,
  UserRoleAssignmentRecord,
} from './interfaces/authorization.interfaces';
import { PermissionService } from './permission.service';

@Injectable()
export class AuthorizationService {
  constructor(
    @Inject(AUTHORIZATION_REPOSITORY)
    private readonly repo: IAuthorizationRepository,
    private readonly permissionService: PermissionService,
  ) {}

  async getUserRoles(userId: string): Promise<UserRoleAssignmentRecord[]> {
    return this.repo.getUserRoles(userId);
  }

  private async assertMayManageTarget(actor: AuthenticatedUser, targetUserId: string, roleKey: string) {
    const held = (await this.repo.getUserRoles(targetUserId)).filter((a) => isLiveRole(a));
    assertMayManage(actor, [roleKey, ...held.map((a) => a.roleKey)]);
  }

  async assignUserRole(
    actor: AuthenticatedUser,
    targetUserId: string,
    dto: AssignUserRoleDto,
  ): Promise<UserRoleAssignmentRecord> {
    const role = await this.repo.findRoleById(dto.roleId);
    if (!role || !role.isActive) {
      throw new NotFoundException('Active role not found');
    }

    // Prevent self-promotion unless already SUPER_ADMIN
    if (actor.userId === targetUserId && !actor.roles.includes('SUPER_ADMIN')) {
      throw new ForbiddenException('Users cannot assign roles to themselves');
    }

    // Only SUPER_ADMIN can assign SUPER_ADMIN
    if (role.roleKey === 'SUPER_ADMIN' && !actor.roles.includes('SUPER_ADMIN')) {
      throw new ForbiddenException('Only SUPER_ADMIN can assign SUPER_ADMIN');
    }

    await this.assertMayManageTarget(actor, targetUserId, role.roleKey);

    if (dto.scopeType === 'INSTITUTION' && !dto.institutionId) {
      throw new BadRequestException('institutionId is required for INSTITUTION scope');
    }

    if (dto.scopeType === 'ORGANISATION' && !dto.organisationId) {
      throw new BadRequestException('organisationId is required for ORGANISATION scope');
    }

    const assignment = await this.repo.assignUserRole({
      userId: targetUserId,
      roleId: dto.roleId,
      scopeType: dto.scopeType,
      institutionId: dto.institutionId ?? null,
      organisationId: dto.organisationId ?? null,
      expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : null,
      assignedBy: actor.userId,
    });

    this.permissionService.invalidateUser(targetUserId);

    await this.repo.recordAuditLog({
      actorUserId: actor.userId,
      targetUserId,
      action: 'USER_ROLE_ASSIGNED',
      resourceType: 'USER_ROLE',
      resourceId: assignment.id,
      oldValue: null,
      newValue: {
        roleKey: role.roleKey,
        scopeType: dto.scopeType,
        institutionId: dto.institutionId ?? null,
      },
    });

    return assignment;
  }

  async revokeUserRole(
    actor: AuthenticatedUser,
    targetUserId: string,
    roleId: string,
  ): Promise<{ revoked: boolean }> {
    const role = await this.repo.findRoleById(roleId);
    if (role?.roleKey === 'SUPER_ADMIN' && actor.userId === targetUserId) {
      throw new ForbiddenException('SUPER_ADMIN cannot revoke their own SUPER_ADMIN role');
    }
    await this.assertMayManageTarget(actor, targetUserId, role?.roleKey ?? 'UNKNOWN');

    const revoked = await this.repo.revokeUserRole(targetUserId, roleId);
    if (!revoked) {
      throw new NotFoundException('Active user role assignment not found');
    }

    this.permissionService.invalidateUser(targetUserId);

    await this.repo.recordAuditLog({
      actorUserId: actor.userId,
      targetUserId,
      action: 'USER_ROLE_REVOKED',
      resourceType: 'USER_ROLE',
      resourceId: roleId,
      oldValue: { roleKey: role?.roleKey ?? roleId, status: 'ACTIVE' },
      newValue: { status: 'INACTIVE' },
    });

    return { revoked: true };
  }

  async getMyAccessProfile(
    authUser: AuthenticatedUser,
    requestedRoleKey?: string | null,
  ): Promise<UserAccessProfile> {
    const now = new Date();
    const allAssignments = await this.repo.getUserRoles(authUser.userId);
    const activeAssignments = allAssignments.filter(
      (a) => a.status === 'ACTIVE' && (!a.expiresAt || a.expiresAt > now),
    );

    let activeContextRole: UserRoleAssignmentRecord | undefined;
    if (requestedRoleKey) {
      activeContextRole = activeAssignments.find((a) => a.roleKey === requestedRoleKey);
      if (!activeContextRole) {
        throw new ForbiddenException('Requested role context is not assigned to this user');
      }
    }

    const permissions = await this.permissionService.getEffectivePermissions(
      authUser.userId,
      activeContextRole?.roleKey ?? null,
    );

    return {
      userId: authUser.userId,
      activeContext: {
        roleKey: activeContextRole?.roleKey ?? null,
        institutionId: activeContextRole?.institutionId ?? null,
        organisationId: activeContextRole?.organisationId ?? null,
      },
      roles: activeAssignments,
      permissions,
    };
  }

  async listAuditLogs(limit = 50): Promise<AuthorizationAuditRecord[]> {
    return this.repo.listAuditLogs(limit);
  }
}
