export type RoleScopeType = 'PLATFORM' | 'ORGANISATION' | 'INSTITUTION';

export interface RoleRecord {
  id: string;
  roleKey: string;
  roleName: string;
  description: string | null;
  scopeType: RoleScopeType;
  isSystem: boolean;
  isActive: boolean;
  createdAt: Date;
  userCount?: number;
  permissions?: string[];
}

export interface PermissionRecord {
  id: string;
  permissionKey: string;
  resource: string;
  action: string;
  module: string;
  description: string | null;
  createdAt: Date;
}

export interface UserRoleAssignmentRecord {
  id: string;
  userId: string;
  roleId: string;
  roleKey: string;
  roleName: string;
  scopeType: RoleScopeType;
  institutionId: string | null;
  organisationId: string | null;
  status: string;
  expiresAt: Date | null;
  assignedAt: Date;
  assignedBy: string | null;
}

export interface AuthorizationAuditRecord {
  id: string;
  actorUserId: string | null;
  targetUserId: string | null;
  action: string;
  resourceType: string;
  resourceId: string | null;
  oldValue: unknown;
  newValue: unknown;
  createdAt: Date;
}

export interface UserAccessProfile {
  userId: string;
  activeContext: {
    roleKey: string | null;
    institutionId: string | null;
    organisationId: string | null;
  };
  roles: UserRoleAssignmentRecord[];
  permissions: string[];
}

export interface ResourceAccessRequest {
  userId: string;
  roles: string[];
  permissions: string[];
  activeRoleKey?: string | null;
  actorInstitutionId?: string | null;
  targetInstitutionId?: string | null;
  targetOwnerUserId?: string | null;
  linkedStudentIds?: string[];
  assignedStudentIds?: string[];
  targetStudentId?: string | null;
}

export const AUTHORIZATION_REPOSITORY = Symbol('AUTHORIZATION_REPOSITORY');

export interface IAuthorizationRepository {
  listRoles(): Promise<RoleRecord[]>;
  findRoleById(roleId: string): Promise<RoleRecord | null>;
  findRoleByKey(roleKey: string): Promise<RoleRecord | null>;
  createRole(input: {
    roleKey: string;
    roleName: string;
    description: string | null;
    scopeType: RoleScopeType;
  }): Promise<RoleRecord>;
  updateRole(
    roleId: string,
    input: { roleName?: string; description?: string | null; isActive?: boolean },
  ): Promise<RoleRecord>;
  listPermissions(): Promise<PermissionRecord[]>;
  findPermissionsByKeys(keys: string[]): Promise<PermissionRecord[]>;
  replaceRolePermissions(roleId: string, permissionIds: string[]): Promise<void>;
  getUserRoles(userId: string): Promise<UserRoleAssignmentRecord[]>;
  /** Permission codes from the user's live assignments of active roles, limited to one role when it is given. */
  getEffectivePermissionCodes(userId: string, activeRoleKey: string | null): Promise<string[]>;
  assignUserRole(input: {
    userId: string;
    roleId: string;
    scopeType: RoleScopeType;
    institutionId: string | null;
    organisationId: string | null;
    expiresAt: Date | null;
    assignedBy: string;
  }): Promise<UserRoleAssignmentRecord>;
  revokeUserRole(userId: string, roleId: string): Promise<boolean>;
  getUserIdsByRole(roleId: string): Promise<string[]>;
  recordAuditLog(input: {
    actorUserId: string | null;
    targetUserId: string | null;
    action: string;
    resourceType: string;
    resourceId: string | null;
    oldValue: unknown;
    newValue: unknown;
  }): Promise<void>;
  listAuditLogs(limit?: number): Promise<AuthorizationAuditRecord[]>;
}
