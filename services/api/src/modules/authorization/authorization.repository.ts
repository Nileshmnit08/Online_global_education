import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import {
  AuthorizationAuditRecord,
  IAuthorizationRepository,
  PermissionRecord,
  RoleRecord,
  RoleScopeType,
  UserRoleAssignmentRecord,
} from './interfaces/authorization.interfaces';

@Injectable()
export class AuthorizationRepository implements IAuthorizationRepository {
  constructor(private readonly prisma: PrismaService) {}

  async listRoles(): Promise<RoleRecord[]> {
    const rows = await this.prisma.role.findMany({
      include: {
        rolePermissions: { include: { permission: true } },
        _count: { select: { userRoles: true } },
      },
      orderBy: { code: 'asc' },
    });

    return rows.map((r) => ({
      id: r.id,
      roleKey: r.code,
      roleName: r.name,
      description: r.description,
      scopeType: r.scopeType as RoleScopeType,
      isSystem: r.isSystem,
      isActive: r.isActive,
      createdAt: r.createdAt,
      userCount: r._count.userRoles,
      permissions: r.rolePermissions.map((rp) => rp.permission.code),
    }));
  }

  async findRoleById(roleId: string): Promise<RoleRecord | null> {
    const r = await this.prisma.role.findUnique({
      where: { id: roleId },
      include: {
        rolePermissions: { include: { permission: true } },
        _count: { select: { userRoles: true } },
      },
    });
    if (!r) return null;
    return {
      id: r.id,
      roleKey: r.code,
      roleName: r.name,
      description: r.description,
      scopeType: r.scopeType as RoleScopeType,
      isSystem: r.isSystem,
      isActive: r.isActive,
      createdAt: r.createdAt,
      userCount: r._count.userRoles,
      permissions: r.rolePermissions.map((rp) => rp.permission.code),
    };
  }

  async findRoleByKey(roleKey: string): Promise<RoleRecord | null> {
    const r = await this.prisma.role.findUnique({
      where: { code: roleKey },
      include: { rolePermissions: { include: { permission: true } } },
    });
    if (!r) return null;
    return {
      id: r.id,
      roleKey: r.code,
      roleName: r.name,
      description: r.description,
      scopeType: r.scopeType as RoleScopeType,
      isSystem: r.isSystem,
      isActive: r.isActive,
      createdAt: r.createdAt,
      permissions: r.rolePermissions.map((rp) => rp.permission.code),
    };
  }

  async createRole(input: {
    roleKey: string;
    roleName: string;
    description: string | null;
    scopeType: RoleScopeType;
  }): Promise<RoleRecord> {
    const r = await this.prisma.role.create({
      data: {
        code: input.roleKey,
        name: input.roleName,
        description: input.description,
        scopeType: input.scopeType,
        isSystem: false,
        isActive: true,
      },
    });
    return {
      id: r.id,
      roleKey: r.code,
      roleName: r.name,
      description: r.description,
      scopeType: r.scopeType as RoleScopeType,
      isSystem: r.isSystem,
      isActive: r.isActive,
      createdAt: r.createdAt,
      permissions: [],
    };
  }

  async updateRole(
    roleId: string,
    input: { roleName?: string; description?: string | null; isActive?: boolean },
  ): Promise<RoleRecord> {
    const r = await this.prisma.role.update({
      where: { id: roleId },
      data: {
        ...(input.roleName !== undefined ? { name: input.roleName } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      },
    });
    return {
      id: r.id,
      roleKey: r.code,
      roleName: r.name,
      description: r.description,
      scopeType: r.scopeType as RoleScopeType,
      isSystem: r.isSystem,
      isActive: r.isActive,
      createdAt: r.createdAt,
    };
  }

  async listPermissions(): Promise<PermissionRecord[]> {
    const rows = await this.prisma.permission.findMany({ orderBy: { code: 'asc' } });
    return rows.map((p) => ({
      id: p.id,
      permissionKey: p.code,
      resource: p.resource,
      action: p.action,
      module: p.module ?? p.resource,
      description: p.description,
      createdAt: p.createdAt,
    }));
  }

  async findPermissionsByKeys(keys: string[]): Promise<PermissionRecord[]> {
    const rows = await this.prisma.permission.findMany({
      where: { code: { in: keys } },
    });
    return rows.map((p) => ({
      id: p.id,
      permissionKey: p.code,
      resource: p.resource,
      action: p.action,
      module: p.module ?? p.resource,
      description: p.description,
      createdAt: p.createdAt,
    }));
  }

  async replaceRolePermissions(roleId: string, permissionIds: string[]): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.rolePermission.deleteMany({ where: { roleId } });
      if (permissionIds.length > 0) {
        await tx.rolePermission.createMany({
          data: permissionIds.map((permissionId) => ({ roleId, permissionId })),
        });
      }
    });
  }

  /** Assignments with their role, newest first, in one statement (the relation include took two). */
  async getUserRoles(userId: string): Promise<UserRoleAssignmentRecord[]> {
    return this.prisma.$queryRaw<UserRoleAssignmentRecord[]>(Prisma.sql`
      select ur.id::text as "id", ur.user_id::text as "userId", ur.role_id::text as "roleId", r.code as "roleKey",
             r.name as "roleName", ur.scope_type::text as "scopeType", ur.institution_id::text as "institutionId",
             ur.organisation_id::text as "organisationId", ur.status, ur.expires_at as "expiresAt",
             ur.assigned_at as "assignedAt", ur.assigned_by::text as "assignedBy"
        from user_roles ur join roles r on r.id = ur.role_id
       where ur.user_id = ${userId}::uuid
       order by ur.assigned_at desc`);
  }

  /**
   * The permission codes a user holds now, in one statement: live assignments (filtered to one role when asked)
   * of active roles. The general role listing this replaces also read every role's permissions and counted every
   * role's users, which is four round trips on each permission check the cache cannot answer.
   */
  async getEffectivePermissionCodes(userId: string, activeRoleKey: string | null): Promise<string[]> {
    const [row] = await this.prisma.$queryRaw<{ codes: string[] | null }[]>(Prisma.sql`
      select array_agg(distinct p.code order by p.code) as codes
        from user_roles ur
        join roles r on r.id = ur.role_id and r.is_active
        join role_permissions rp on rp.role_id = r.id
        join permissions p on p.id = rp.permission_id
       where ur.user_id = ${userId}::uuid and ur.status = 'ACTIVE' and (ur.expires_at is null or ur.expires_at > now())
         and (${activeRoleKey}::text is null or r.code = ${activeRoleKey}::text)`);
    return row?.codes ?? [];
  }

  async assignUserRole(input: {
    userId: string;
    roleId: string;
    scopeType: RoleScopeType;
    institutionId: string | null;
    organisationId: string | null;
    expiresAt: Date | null;
    assignedBy: string;
  }): Promise<UserRoleAssignmentRecord> {
    const data = {
      userId: input.userId,
      roleId: input.roleId,
      scopeType: input.scopeType,
      institutionId: input.institutionId,
      organisationId: input.organisationId,
      expiresAt: input.expiresAt,
      assignedBy: input.assignedBy,
      status: 'ACTIVE',
    };
    // A revoked assignment keeps its row and the table is unique on user, role and institution,
    // so assigning the same role again revives that row.
    const earlier = await this.prisma.userRole.findFirst({
      where: { userId: input.userId, roleId: input.roleId, institutionId: input.institutionId },
      select: { id: true },
    });
    const ur = earlier
      ? await this.prisma.userRole.update({
          where: { id: earlier.id },
          data: { ...data, assignedAt: new Date() },
          include: { role: true },
        })
      : await this.prisma.userRole.create({ data, include: { role: true } });
    return {
      id: ur.id,
      userId: ur.userId,
      roleId: ur.roleId,
      roleKey: ur.role.code,
      roleName: ur.role.name,
      scopeType: ur.scopeType as RoleScopeType,
      institutionId: ur.institutionId,
      organisationId: ur.organisationId,
      status: ur.status,
      expiresAt: ur.expiresAt,
      assignedAt: ur.assignedAt,
      assignedBy: ur.assignedBy,
    };
  }

  async revokeUserRole(userId: string, roleId: string): Promise<boolean> {
    const res = await this.prisma.userRole.updateMany({
      where: { userId, roleId, status: 'ACTIVE' },
      data: { status: 'INACTIVE' },
    });
    return res.count > 0;
  }

  async getUserIdsByRole(roleId: string): Promise<string[]> {
    const rows = await this.prisma.userRole.findMany({
      where: { roleId, status: 'ACTIVE' },
      select: { userId: true },
    });
    return rows.map((r) => r.userId);
  }

  async recordAuditLog(input: {
    actorUserId: string | null;
    targetUserId: string | null;
    action: string;
    resourceType: string;
    resourceId: string | null;
    oldValue: unknown;
    newValue: unknown;
  }): Promise<void> {
    await this.prisma.authorizationAuditLog.create({
      data: {
        actorUserId: input.actorUserId,
        targetUserId: input.targetUserId,
        action: input.action,
        resourceType: input.resourceType,
        resourceId: input.resourceId,
        oldValue: (input.oldValue ?? Prisma.JsonNull) as Prisma.InputJsonValue,
        newValue: (input.newValue ?? Prisma.JsonNull) as Prisma.InputJsonValue,
      },
    });
  }

  async listAuditLogs(limit = 50): Promise<AuthorizationAuditRecord[]> {
    return this.prisma.authorizationAuditLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
  }
}
