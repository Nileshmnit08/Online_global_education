import { describe, expect, it } from 'vitest';
import { hasAdminPermission, requiredPermissionForPath } from '@/lib/admin-rbac';
import { NAV } from '@/lib/nav';

describe('Admin Parent & Guardian Management (EDU-ADMIN-006)', () => {
  it('permits SUPER_ADMIN and OPERATIONS_ADMIN to view /admin/parents and denies ACADEMIC_ADMIN and STUDENT', () => {
    const perm = requiredPermissionForPath('/admin/parents');
    expect(perm).toBe('parent.view');
    expect(hasAdminPermission(['SUPER_ADMIN'], perm)).toBe(true);
    expect(hasAdminPermission(['OPERATIONS_ADMIN'], perm)).toBe(true);
    expect(hasAdminPermission(['ACADEMIC_ADMIN'], perm)).toBe(false);
    expect(hasAdminPermission(['STUDENT'], perm)).toBe(false);
  });

  it('marks Parents navigation item as live (not preview)', () => {
    const parentsNav = NAV.admin.find((n) => n.slug === 'parents');
    expect(parentsNav).toBeDefined();
    expect(parentsNav?.preview).toBeFalsy();
  });
});
