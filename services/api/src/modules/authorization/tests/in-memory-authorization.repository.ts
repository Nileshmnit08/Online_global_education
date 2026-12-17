import { randomUUID } from 'crypto';
import {
  ADMIN_PERMISSION_CATALOGUE,
  ADMIN_ROLE_CODES,
  ADMIN_ROLE_DEFAULT_PERMISSIONS,
} from '../admin-roles';
import {
  AuthorizationAuditRecord,
  IAuthorizationRepository,
  PermissionRecord,
  RoleRecord,
  RoleScopeType,
  UserRoleAssignmentRecord,
} from '../interfaces/authorization.interfaces';

export class InMemoryAuthorizationRepository implements IAuthorizationRepository {
  public roles: RoleRecord[] = [];
  public permissions: PermissionRecord[] = [];
  public rolePermissions = new Map<string, string[]>();
  public userRoles: UserRoleAssignmentRecord[] = [];
  public auditLogs: AuthorizationAuditRecord[] = [];

  constructor() {
    const seedRoles: Array<[string, string, RoleScopeType, boolean]> = [
      ['SUPER_ADMIN', 'Super Administrator', 'PLATFORM', true],
      ['OPERATIONS_ADMIN', 'Operations Administrator', 'PLATFORM', true],
      ['ACADEMIC_ADMIN', 'Academic Administrator', 'PLATFORM', true],
      ['PLATFORM_ADMIN', 'Platform Administrator', 'PLATFORM', true],
      ['STUDENT', 'Student', 'PLATFORM', true],
      ['PARENT', 'Parent', 'PLATFORM', true],
      ['TUTOR', 'Tutor', 'PLATFORM', true],
      ['INSTITUTION_ADMIN', 'Institution Administrator', 'INSTITUTION', true],
      ['FINANCE_ADMIN', 'Finance Administrator', 'PLATFORM', true],
    ];
    for (const [roleKey, roleName, scopeType, isSystem] of seedRoles) {
      this.roles.push({
        id: randomUUID(),
        roleKey,
        roleName,
        description: roleName,
        scopeType,
        isSystem,
        isActive: true,
        createdAt: new Date(),
        permissions: [],
      });
    }

    for (const perm of ADMIN_PERMISSION_CATALOGUE) {
      this.permissions.push({
        id: randomUUID(),
        permissionKey: perm.code,
        resource: perm.resource,
        action: perm.action,
        module: perm.module,
        description: perm.description,
        createdAt: new Date(),
      });
    }

    for (const roleCode of ADMIN_ROLE_CODES) {
      const role = this.roles.find((r) => r.roleKey === roleCode);
      if (role) {
        this.rolePermissions.set(role.id, [...ADMIN_ROLE_DEFAULT_PERMISSIONS[roleCode]]);
      }
    }
  }

  async listRoles(): Promise<RoleRecord[]> {
    return this.roles.map((r) => ({
      ...r,
      permissions: this.rolePermissions.get(r.id) ?? [],
      userCount: this.userRoles.filter((ur) => ur.roleId === r.id && ur.status === 'ACTIVE').length,
    }));
  }

  async findRoleById(roleId: string): Promise<RoleRecord | null> {
    const r = this.roles.find((x) => x.id === roleId);
    if (!r) return null;
    return { ...r, permissions: this.rolePermissions.get(r.id) ?? [] };
  }

  async findRoleByKey(roleKey: string): Promise<RoleRecord | null> {
    const r = this.roles.find((x) => x.roleKey === roleKey);
    if (!r) return null;
    return { ...r, permissions: this.rolePermissions.get(r.id) ?? [] };
  }

  async createRole(input: {
    roleKey: string;
    roleName: string;
    description: string | null;
    scopeType: RoleScopeType;
  }): Promise<RoleRecord> {
    const role: RoleRecord = {
      id: randomUUID(),
      roleKey: input.roleKey,
      roleName: input.roleName,
      description: input.description,
      scopeType: input.scopeType,
      isSystem: false,
      isActive: true,
      createdAt: new Date(),
      permissions: [],
    };
    this.roles.push(role);
    return role;
  }

  async updateRole(
    roleId: string,
    input: { roleName?: string; description?: string | null; isActive?: boolean },
  ): Promise<RoleRecord> {
    const r = this.roles.find((x) => x.id === roleId)!;
    if (input.roleName !== undefined) r.roleName = input.roleName;
    if (input.description !== undefined) r.description = input.description;
    if (input.isActive !== undefined) r.isActive = input.isActive;
    return { ...r, permissions: this.rolePermissions.get(r.id) ?? [] };
  }

  async listPermissions(): Promise<PermissionRecord[]> {
    return [...this.permissions];
  }

  async findPermissionsByKeys(keys: string[]): Promise<PermissionRecord[]> {
    return this.permissions.filter((p) => keys.includes(p.permissionKey));
  }

  async replaceRolePermissions(roleId: string, permissionIds: string[]): Promise<void> {
    const keys = this.permissions
      .filter((p) => permissionIds.includes(p.id))
      .map((p) => p.permissionKey);
    this.rolePermissions.set(roleId, keys);
  }

  async getUserRoles(userId: string): Promise<UserRoleAssignmentRecord[]> {
    return this.userRoles.filter((ur) => ur.userId === userId);
  }

  async getEffectivePermissionCodes(userId: string, activeRoleKey: string | null): Promise<string[]> {
    const now = new Date();
    const codes = new Set<string>();
    for (const a of this.userRoles) {
      if (a.userId !== userId || a.status !== 'ACTIVE' || (a.expiresAt && a.expiresAt <= now)) continue;
      if (activeRoleKey && a.roleKey !== activeRoleKey) continue;
      const role = this.roles.find((r) => r.id === a.roleId);
      if (!role?.isActive) continue;
      for (const code of this.rolePermissions.get(role.id) ?? []) codes.add(code);
    }
    return [...codes].sort();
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
    const role = this.roles.find((r) => r.id === input.roleId)!;
    const rec: UserRoleAssignmentRecord = {
      id: randomUUID(),
      userId: input.userId,
      roleId: input.roleId,
      roleKey: role.roleKey,
      roleName: role.roleName,
      scopeType: input.scopeType,
      institutionId: input.institutionId,
      organisationId: input.organisationId,
      status: 'ACTIVE',
      expiresAt: input.expiresAt,
      assignedAt: new Date(),
      assignedBy: input.assignedBy,
    };
    this.userRoles.push(rec);
    return rec;
  }

  async revokeUserRole(userId: string, roleId: string): Promise<boolean> {
    let changed = false;
    for (const ur of this.userRoles) {
      if (ur.userId === userId && ur.roleId === roleId && ur.status === 'ACTIVE') {
        ur.status = 'INACTIVE';
        changed = true;
      }
    }
    return changed;
  }

  async getUserIdsByRole(roleId: string): Promise<string[]> {
    return this.userRoles
      .filter((ur) => ur.roleId === roleId && ur.status === 'ACTIVE')
      .map((ur) => ur.userId);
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
    this.auditLogs.push({
      id: randomUUID(),
      ...input,
      createdAt: new Date(),
    });
  }

  async listAuditLogs(limit = 50): Promise<AuthorizationAuditRecord[]> {
    return [...this.auditLogs].reverse().slice(0, limit);
  }
}
