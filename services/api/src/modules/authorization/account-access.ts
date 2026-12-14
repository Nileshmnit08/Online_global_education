import { ForbiddenException } from '@nestjs/common';

/** Roles that an administrator who is not a Super Admin may manage. Every other role is reserved. */
export const MEMBER_ROLES: readonly string[] = ['STUDENT', 'PARENT', 'TUTOR', 'TEACHER'];

/**
 * A Super Admin may act on anyone. Anyone else holding `user.manage` may act only on accounts and
 * roles that are entirely member roles. The roles must come from the database, never from the request.
 */
export function assertMayManage(actor: { roles: string[] }, targetRoles: string[]): void {
  if (actor.roles.includes('SUPER_ADMIN')) return;
  if (targetRoles.every((role) => MEMBER_ROLES.includes(role))) return;
  throw new ForbiddenException(
    targetRoles.includes('SUPER_ADMIN')
      ? 'Only a super administrator can manage a super administrator.'
      : 'Only a super administrator can manage administrator accounts and roles.',
  );
}

/** A role row counts only while it is active and unexpired. */
export function isLiveRole(row: { status: string; expiresAt: Date | null }, now = new Date()): boolean {
  return row.status === 'ACTIVE' && (!row.expiresAt || row.expiresAt > now);
}
