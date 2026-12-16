import { Inject, Injectable } from '@nestjs/common';
import {
  AUTHORIZATION_REPOSITORY,
  IAuthorizationRepository,
  PermissionRecord,
} from './interfaces/authorization.interfaces';

const MAX_PERMISSION_CACHE_ENTRIES = 5000;

@Injectable()
export class PermissionService {
  private readonly userPermissionCache = new Map<string, { permissions: string[]; expiresAt: number }>();
  private readonly ttlMs = 60_000;

  private setCache(key: string, permissions: string[]) {
    if (this.userPermissionCache.size >= MAX_PERMISSION_CACHE_ENTRIES) {
      const oldestKey = this.userPermissionCache.keys().next().value;
      if (oldestKey !== undefined) {
        this.userPermissionCache.delete(oldestKey);
      }
    }
    this.userPermissionCache.set(key, {
      permissions,
      expiresAt: Date.now() + this.ttlMs,
    });
  }

  constructor(
    @Inject(AUTHORIZATION_REPOSITORY)
    private readonly repo: IAuthorizationRepository,
  ) {}

  async listAllPermissions(): Promise<PermissionRecord[]> {
    return this.repo.listPermissions();
  }

  async getEffectivePermissions(
    userId: string,
    activeRoleKey?: string | null,
  ): Promise<string[]> {
    const cacheKey = `${userId}:${activeRoleKey ?? '*'}`;
    const cached = this.userPermissionCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.permissions;
    }

    const now = new Date();
    const assignments = await this.repo.getUserRoles(userId);
    const activeAssignments = assignments.filter(
      (a) =>
        a.status === 'ACTIVE' &&
        (!a.expiresAt || a.expiresAt > now) &&
        (!activeRoleKey || a.roleKey === activeRoleKey),
    );

    if (activeAssignments.length === 0) {
      this.setCache(cacheKey, []);
      return [];
    }

    const allRoles = await this.repo.listRoles();
    const permSet = new Set<string>();

    for (const assignment of activeAssignments) {
      const role = allRoles.find((r) => r.id === assignment.roleId);
      if (!role || !role.isActive) continue;
      for (const perm of role.permissions ?? []) {
        permSet.add(perm);
      }
    }

    const permissions = Array.from(permSet);
    this.setCache(cacheKey, permissions);
    return permissions;
  }

  invalidateUser(userId: string): void {
    for (const key of this.userPermissionCache.keys()) {
      if (key.startsWith(`${userId}:`)) {
        this.userPermissionCache.delete(key);
      }
    }
  }

  invalidateAll(): void {
    this.userPermissionCache.clear();
  }
}
