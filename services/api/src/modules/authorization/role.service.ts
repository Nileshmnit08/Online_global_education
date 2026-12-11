import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AssignRolePermissionsDto,
  CreateRoleDto,
  UpdateRoleDto,
} from './dto/authorization.dto';
import {
  AUTHORIZATION_REPOSITORY,
  IAuthorizationRepository,
  RoleRecord,
} from './interfaces/authorization.interfaces';
import { PermissionService } from './permission.service';

@Injectable()
export class RoleService {
  constructor(
    @Inject(AUTHORIZATION_REPOSITORY)
    private readonly repo: IAuthorizationRepository,
    private readonly permissionService: PermissionService,
  ) {}

  async listRoles(): Promise<RoleRecord[]> {
    return this.repo.listRoles();
  }

  async getRole(roleId: string): Promise<RoleRecord> {
    const role = await this.repo.findRoleById(roleId);
    if (!role) {
      throw new NotFoundException('Role not found');
    }
    return role;
  }

  async createRole(actorUserId: string, dto: CreateRoleDto): Promise<RoleRecord> {
    const existing = await this.repo.findRoleByKey(dto.roleKey);
    if (existing) {
      throw new ConflictException(`Role ${dto.roleKey} already exists`);
    }

    const created = await this.repo.createRole({
      roleKey: dto.roleKey,
      roleName: dto.roleName,
      description: dto.description ?? null,
      scopeType: dto.scopeType,
    });

    await this.repo.recordAuditLog({
      actorUserId,
      targetUserId: null,
      action: 'ROLE_CREATED',
      resourceType: 'ROLE',
      resourceId: created.id,
      oldValue: null,
      newValue: created,
    });

    return created;
  }

  async updateRole(
    actorUserId: string,
    roleId: string,
    dto: UpdateRoleDto,
  ): Promise<RoleRecord> {
    const existing = await this.getRole(roleId);
    if (existing.roleKey === 'SUPER_ADMIN' && dto.isActive === false) {
      throw new ForbiddenException('SUPER_ADMIN role cannot be deactivated');
    }

    const updated = await this.repo.updateRole(roleId, dto);
    this.permissionService.invalidateAll();

    await this.repo.recordAuditLog({
      actorUserId,
      targetUserId: null,
      action: 'ROLE_UPDATED',
      resourceType: 'ROLE',
      resourceId: roleId,
      oldValue: existing,
      newValue: updated,
    });

    return updated;
  }

  async deactivateCustomRole(actorUserId: string, roleId: string): Promise<RoleRecord> {
    const existing = await this.getRole(roleId);
    if (existing.isSystem || existing.roleKey === 'SUPER_ADMIN') {
      throw new ForbiddenException('System roles cannot be deleted or deactivated');
    }

    const updated = await this.repo.updateRole(roleId, { isActive: false });
    this.permissionService.invalidateAll();

    await this.repo.recordAuditLog({
      actorUserId,
      targetUserId: null,
      action: 'ROLE_DEACTIVATED',
      resourceType: 'ROLE',
      resourceId: roleId,
      oldValue: { isActive: existing.isActive },
      newValue: { isActive: false },
    });

    return updated;
  }

  async assignPermissions(
    actorUserId: string,
    roleId: string,
    dto: AssignRolePermissionsDto,
  ): Promise<RoleRecord> {
    const role = await this.getRole(roleId);
    if (role.roleKey === 'SUPER_ADMIN') {
      throw new ForbiddenException('SUPER_ADMIN permissions are protected');
    }

    const perms = await this.repo.findPermissionsByKeys(dto.permissionKeys);
    if (perms.length !== dto.permissionKeys.length) {
      throw new BadRequestException('One or more permission keys do not exist');
    }

    await this.repo.replaceRolePermissions(
      roleId,
      perms.map((p) => p.id),
    );
    this.permissionService.invalidateAll();

    await this.repo.recordAuditLog({
      actorUserId,
      targetUserId: null,
      action: 'ROLE_PERMISSIONS_UPDATED',
      resourceType: 'ROLE',
      resourceId: roleId,
      oldValue: { permissions: role.permissions ?? [] },
      newValue: { permissions: dto.permissionKeys },
    });

    return this.getRole(roleId);
  }
}
