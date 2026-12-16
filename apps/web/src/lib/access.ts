// Which portal a role may open. This is for navigation only: the API enforces authorization.
export type Portal = 'student' | 'tutor' | 'parent' | 'admin';

export const PORTAL_ROLES: Record<Portal, string[]> = {
  student: ['STUDENT'],
  tutor: ['TUTOR'],
  parent: ['PARENT'],
  admin: ['SUPER_ADMIN', 'OPERATIONS_ADMIN', 'ACADEMIC_ADMIN', 'PLATFORM_ADMIN'],
};

const ORDER: Portal[] = ['admin', 'tutor', 'parent', 'student'];

export function portalsFor(roles: string[]): Portal[] {
  return ORDER.filter((p) => PORTAL_ROLES[p].some((r) => roles.includes(r)));
}

export function canAccess(portal: Portal, roles: string[]): boolean {
  return portalsFor(roles).includes(portal);
}

export function homeFor(roles: string[]): string {
  const first = portalsFor(roles)[0];
  return first ? `/${first}/dashboard` : '/no-portal';
}

/** Only follow same-site relative paths after login (no open redirect). */
export function safeNext(next: string | null, roles: string[]): string {
  const match = next?.match(/^\/(student|tutor|parent|admin)\/[a-z0-9\-/]*$/);
  return match && canAccess(match[1] as Portal, roles) ? next! : homeFor(roles);
}
