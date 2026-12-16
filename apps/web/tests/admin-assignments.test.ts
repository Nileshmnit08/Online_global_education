import { describe, expect, it } from 'vitest';
import { ADMIN_SECTION_PERMISSION, hasAdminPermission } from '../src/lib/admin-rbac';
import { NAV } from '../src/lib/nav';

describe('Admin Assignments navigation and RBAC', () => {
  it('enforces academic.manage permission on assignments nav and route', () => {
    expect(ADMIN_SECTION_PERMISSION.assignments).toBe('academic.manage');

    const navEntry = NAV.admin.find((item) => item.slug === 'assignments');
    expect(navEntry).toBeDefined();
    expect(navEntry?.permission).toBe('academic.manage');

    expect(hasAdminPermission(['SUPER_ADMIN'], 'academic.manage')).toBe(true);
    expect(hasAdminPermission(['ACADEMIC_ADMIN'], 'academic.manage')).toBe(true);
    expect(hasAdminPermission(['OPERATIONS_ADMIN'], 'academic.manage')).toBe(false);
    expect(hasAdminPermission(['STUDENT'], 'academic.manage')).toBe(false);
  });
});
