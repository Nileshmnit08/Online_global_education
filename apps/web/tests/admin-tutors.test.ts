import { describe, expect, it } from 'vitest';
import { hasAdminPermission, requiredPermissionForPath } from '@/lib/admin-rbac';

describe('Admin Tutor Management Access (EDU-ADMIN-004)', () => {
  it('permits SUPER_ADMIN, OPERATIONS_ADMIN, and ACADEMIC_ADMIN to view /admin/tutors', () => {
    const perm = requiredPermissionForPath('/admin/tutors');
    expect(perm).toBe('tutor.view');
    expect(hasAdminPermission(['SUPER_ADMIN'], perm)).toBe(true);
    expect(hasAdminPermission(['OPERATIONS_ADMIN'], perm)).toBe(true);
    expect(hasAdminPermission(['ACADEMIC_ADMIN'], perm)).toBe(true);
    expect(hasAdminPermission(['STUDENT'], perm)).toBe(false);
  });
});
