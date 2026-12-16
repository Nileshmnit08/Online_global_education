/**
 * Canonical Admin Role & Permission Matrix for the Centralized Admin Portal.
 *
 * - SUPER_ADMIN: Full platform control (*). Only role allowed to manage roles/permissions,
 *   create/modify/deactivate admin accounts, and view system-wide audit logs.
 * - OPERATIONS_ADMIN: Day-to-day platform operations (member users, tutor onboarding/leave/moderation,
 *   enrolments, classes, communications, support, reports). Cannot manage admin accounts or roles.
 * - ACADEMIC_ADMIN: Academic curriculum, courses, classes, attendance, enrolments, certificates,
 *   and academic reports. Cannot manage user accounts/roles or system settings.
 */

export const ADMIN_ROLE_CODES = [
  'SUPER_ADMIN',
  'OPERATIONS_ADMIN',
  'ACADEMIC_ADMIN',
  'PLATFORM_ADMIN',
] as const;

export type AdminRoleCode = (typeof ADMIN_ROLE_CODES)[number];

export interface PermissionSeedEntry {
  code: string;
  resource: string;
  action: string;
  module: string;
  description: string;
}

export const ADMIN_PERMISSION_CATALOGUE: readonly PermissionSeedEntry[] = [
  { code: 'dashboard.view', resource: 'dashboard', action: 'view', module: 'admin', description: 'View admin dashboard overview' },
  { code: 'user.manage', resource: 'user', action: 'manage', module: 'users', description: 'Manage member user accounts' },
  { code: 'role.manage', resource: 'role', action: 'manage', module: 'authorization', description: 'Manage RBAC roles and permissions' },
  { code: 'audit.view', resource: 'audit', action: 'view', module: 'authorization', description: 'View authorization and admin audit logs' },
  { code: 'student.view', resource: 'student', action: 'view', module: 'students', description: 'View student profiles and records' },
  { code: 'student.create', resource: 'student', action: 'create', module: 'students', description: 'Create student records' },
  { code: 'tutor.view', resource: 'tutor', action: 'view', module: 'tutors', description: 'View tutor profiles and records' },
  { code: 'tutor.manage', resource: 'tutor', action: 'manage', module: 'tutors', description: 'Verify and manage tutors' },
  { code: 'parent.view', resource: 'parent', action: 'view', module: 'parents', description: 'View parent profiles and links' },
  { code: 'course.view', resource: 'course', action: 'view', module: 'courses', description: 'View courses and curriculum' },
  { code: 'course.create', resource: 'course', action: 'create', module: 'courses', description: 'Create and edit courses' },
  { code: 'course.manage', resource: 'course', action: 'manage', module: 'courses', description: 'Publish and manage courses' },
  { code: 'class.manage', resource: 'class', action: 'manage', module: 'classes', description: 'Manage class schedules and sessions' },
  { code: 'academic.manage', resource: 'academic', action: 'manage', module: 'academic', description: 'Manage academic structure and oversight' },
  { code: 'academic.publish', resource: 'academic', action: 'publish', module: 'academic', description: 'Publish academic programs and content' },
  { code: 'enrolment.manage', resource: 'enrolment', action: 'manage', module: 'enrolments', description: 'Manage student enrolments' },
  { code: 'enrolment.approve', resource: 'enrolment', action: 'approve', module: 'enrolments', description: 'Approve or reject enrolments' },
  { code: 'attendance.view', resource: 'attendance', action: 'view', module: 'attendance', description: 'View attendance records' },
  { code: 'attendance.manage', resource: 'attendance', action: 'manage', module: 'attendance', description: 'Manage attendance records' },
  { code: 'certificate.manage', resource: 'certificate', action: 'manage', module: 'certificates', description: 'Issue and revoke certificates' },
  { code: 'communication.manage', resource: 'communication', action: 'manage', module: 'communication', description: 'Manage announcements and moderation' },
  { code: 'report.view', resource: 'report', action: 'view', module: 'reports', description: 'View analytics and operational reports' },
  { code: 'support.manage', resource: 'support', action: 'manage', module: 'support', description: 'Manage support tickets and escalations' },
  { code: 'settings.manage', resource: 'settings', action: 'manage', module: 'settings', description: 'Manage platform system settings' },
  { code: 'payment.view', resource: 'payment', action: 'view', module: 'payments', description: 'View payment records' },
];

export const ADMIN_ROLE_DEFAULT_PERMISSIONS: Record<AdminRoleCode, readonly string[]> = {
  SUPER_ADMIN: ADMIN_PERMISSION_CATALOGUE.map((p) => p.code),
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
