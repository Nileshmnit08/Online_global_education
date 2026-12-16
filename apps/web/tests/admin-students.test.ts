import { describe, expect, it } from 'vitest';
import { hasAdminPermission, requiredPermissionForPath } from '@/lib/admin-rbac';

describe('Admin Student Management Access (EDU-ADMIN-005)', () => {
  it('permits SUPER_ADMIN, OPERATIONS_ADMIN, and ACADEMIC_ADMIN to view /admin/students', () => {
    const perm = requiredPermissionForPath('/admin/students');
    expect(perm).toBe('student.view');
    expect(hasAdminPermission(['SUPER_ADMIN'], perm)).toBe(true);
    expect(hasAdminPermission(['OPERATIONS_ADMIN'], perm)).toBe(true);
    expect(hasAdminPermission(['ACADEMIC_ADMIN'], perm)).toBe(true);
    expect(hasAdminPermission(['STUDENT'], perm)).toBe(false);
    expect(hasAdminPermission(['PARENT'], perm)).toBe(false);
  });
});
