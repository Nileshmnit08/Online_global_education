/**
 * Frontend Admin RBAC permission matrix and route-guard helpers.
 * Mirrors backend `admin-roles.ts` for permission-aware navigation and route guards.
 * Security enforcement always happens on the backend API.
 */

export const ADMIN_ROLE_LABELS: Record<string, string> = {
  SUPER_ADMIN: 'Super Admin',
  OPERATIONS_ADMIN: 'Operations Admin',
  ACADEMIC_ADMIN: 'Academic Admin',
  PLATFORM_ADMIN: 'Platform Admin',
};

export const ADMIN_ROLE_PERMISSIONS: Record<string, readonly string[]> = {
  SUPER_ADMIN: ['*'],
  OPERATIONS_ADMIN: [
    'dashboard.view',
    'user.manage',
    'student.view',
    'tutor.view',
    'tutor.manage',
    'parent.view',
    'course.view',
    'class.manage',
    'enrolment.manage',
    'enrolment.approve',
    'attendance.view',
    'communication.manage',
    'report.view',
    'support.manage',
  ],
  ACADEMIC_ADMIN: [
    'dashboard.view',
    'student.view',
    'tutor.view',
    'course.view',
    'course.create',
    'course.manage',
    'class.manage',
    'academic.manage',
    'academic.publish',
    'enrolment.manage',
    'enrolment.approve',
    'attendance.view',
    'attendance.manage',
    'certificate.manage',
    'report.view',
  ],
  PLATFORM_ADMIN: [
    'dashboard.view',
    'user.manage',
    'student.view',
    'tutor.view',
    'tutor.manage',
    'parent.view',
    'course.view',
    'course.create',
    'course.manage',
    'class.manage',
    'academic.manage',
    'academic.publish',
    'enrolment.manage',
    'enrolment.approve',
    'attendance.view',
    'attendance.manage',
    'certificate.manage',
    'communication.manage',
    'report.view',
    'support.manage',
  ],
};

/** Maps each `/admin/<slug>` section to the permission required to view it. */
export const ADMIN_SECTION_PERMISSION: Record<string, string> = {
  dashboard: 'dashboard.view',
  users: 'user.manage',
  tutors: 'tutor.view',
  students: 'student.view',
  parents: 'parent.view',
  courses: 'course.view',
  classes: 'class.manage',
  assignments: 'academic.manage',
  examinations: 'academic.manage',
  'live-classes': 'class.manage',
  'academic-management': 'academic.manage',
  enrolments: 'enrolment.manage',
  content: 'course.manage',
  performance: 'academic.manage',
  certificates: 'certificate.manage',
  attendance: 'attendance.view',
  communication: 'communication.manage',
  communications: 'communication.manage',
  institutions: 'settings.manage',
  reports: 'report.view',
  'academic-reports': 'report.view',
  support: 'support.manage',
  settings: 'settings.manage',
};

export function resolveEffectivePermissions(
  roles: string[],
  serverPermissions?: string[] | null,
): string[] {
  if (roles.includes('SUPER_ADMIN')) return ['*'];
  if (serverPermissions && serverPermissions.length > 0) return serverPermissions;
  const set = new Set<string>();
  for (const role of roles) {
    for (const perm of ADMIN_ROLE_PERMISSIONS[role] ?? []) {
      set.add(perm);
    }
  }
  return Array.from(set);
}

export function hasAdminPermission(
  roles: string[],
  requiredPermission: string | undefined,
  serverPermissions?: string[] | null,
): boolean {
  if (!requiredPermission) return false; // Deny-by-default
  const effective = resolveEffectivePermissions(roles, serverPermissions);
  return effective.includes('*') || effective.includes(requiredPermission);
}

export function requiredPermissionForPath(pathname: string): string | undefined {
  const match = pathname.match(/^\/admin\/([^/?#]+)/);
  if (!match) return 'dashboard.view';
  return ADMIN_SECTION_PERMISSION[match[1]];
}

export function primaryAdminRoleLabel(roles: string[]): string {
  for (const code of ['SUPER_ADMIN', 'OPERATIONS_ADMIN', 'ACADEMIC_ADMIN', 'PLATFORM_ADMIN']) {
    if (roles.includes(code)) return ADMIN_ROLE_LABELS[code];
  }
  return 'Admin';
}
