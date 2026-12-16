import { describe, expect, it } from 'vitest';
import { canAccess, portalsFor, safeNext } from '@/lib/access';
import {
  hasAdminPermission,
  primaryAdminRoleLabel,
  requiredPermissionForPath,
} from '@/lib/admin-rbac';
import { NAV } from '@/lib/nav';

describe('Admin Portal RBAC & Navigation (EDU-ADMIN-001)', () => {
  it('allows SUPER_ADMIN, OPERATIONS_ADMIN, ACADEMIC_ADMIN, and PLATFORM_ADMIN into admin portal', () => {
    for (const role of ['SUPER_ADMIN', 'OPERATIONS_ADMIN', 'ACADEMIC_ADMIN', 'PLATFORM_ADMIN']) {
      expect(canAccess('admin', [role])).toBe(true);
      expect(portalsFor([role])).toContain('admin');
      expect(safeNext('/admin/dashboard', [role])).toBe('/admin/dashboard');
    }
  });

  it('denies non-admin roles from accessing admin portal', () => {
    for (const role of ['STUDENT', 'TUTOR', 'PARENT', 'UNKNOWN']) {
      expect(canAccess('admin', [role])).toBe(false);
      expect(safeNext('/admin/dashboard', [role])).not.toBe('/admin/dashboard');
    }
  });

  it('enforces deny-by-default and distinct permissions per admin role', () => {
    expect(hasAdminPermission(['STUDENT'], 'dashboard.view')).toBe(false);
    expect(hasAdminPermission(['OPERATIONS_ADMIN'], undefined)).toBe(false);

    // SUPER_ADMIN has wildcard access
    expect(hasAdminPermission(['SUPER_ADMIN'], 'settings.manage')).toBe(true);
    expect(hasAdminPermission(['SUPER_ADMIN'], 'role.manage')).toBe(true);

    // OPERATIONS_ADMIN has users/support/tutors/parents, but not settings or academic.manage
    expect(hasAdminPermission(['OPERATIONS_ADMIN'], 'user.manage')).toBe(true);
    expect(hasAdminPermission(['OPERATIONS_ADMIN'], 'support.manage')).toBe(true);
    expect(hasAdminPermission(['OPERATIONS_ADMIN'], 'settings.manage')).toBe(false);
    expect(hasAdminPermission(['OPERATIONS_ADMIN'], 'academic.manage')).toBe(false);

    // ACADEMIC_ADMIN has academic/courses/attendance, but not users/support/settings
    expect(hasAdminPermission(['ACADEMIC_ADMIN'], 'academic.manage')).toBe(true);
    expect(hasAdminPermission(['ACADEMIC_ADMIN'], 'attendance.manage')).toBe(true);
    expect(hasAdminPermission(['ACADEMIC_ADMIN'], 'user.manage')).toBe(false);
    expect(hasAdminPermission(['ACADEMIC_ADMIN'], 'support.manage')).toBe(false);
    expect(hasAdminPermission(['ACADEMIC_ADMIN'], 'settings.manage')).toBe(false);
  });

  it('maps admin routes to required permissions and denies unknown routes', () => {
    expect(requiredPermissionForPath('/admin/dashboard')).toBe('dashboard.view');
    expect(requiredPermissionForPath('/admin/users')).toBe('user.manage');
    expect(requiredPermissionForPath('/admin/parents')).toBe('parent.view');
    expect(requiredPermissionForPath('/admin/academic-management')).toBe('academic.manage');
    expect(requiredPermissionForPath('/admin/attendance')).toBe('attendance.view');
    expect(requiredPermissionForPath('/admin/support')).toBe('support.manage');
    expect(requiredPermissionForPath('/admin/nonexistent-module')).toBeUndefined();
    expect(
      hasAdminPermission(['OPERATIONS_ADMIN'], requiredPermissionForPath('/admin/nonexistent-module')),
    ).toBe(false);
  });

  it('includes all 12 required admin navigation modules', () => {
    const slugs = NAV.admin.map((item) => item.slug);
    for (const required of [
      'dashboard',
      'users',
      'tutors',
      'students',
      'parents',
      'courses',
      'classes',
      'academic-management',
      'attendance',
      'reports',
      'support',
      'settings',
    ]) {
      expect(slugs).toContain(required);
    }
  });

  it('formats primary admin role labels cleanly', () => {
    expect(primaryAdminRoleLabel(['SUPER_ADMIN'])).toBe('Super Admin');
    expect(primaryAdminRoleLabel(['OPERATIONS_ADMIN'])).toBe('Operations Admin');
    expect(primaryAdminRoleLabel(['ACADEMIC_ADMIN'])).toBe('Academic Admin');
  });
});
