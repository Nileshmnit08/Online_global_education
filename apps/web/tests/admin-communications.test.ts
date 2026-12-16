import { describe, expect, it } from 'vitest';
import { ADMIN_SECTION_PERMISSION, hasAdminPermission } from '../src/lib/admin-rbac';
import { NAV } from '../src/lib/nav';

describe('Admin Communications navigation and RBAC', () => {
  it('enforces communication.manage permission on communications nav and route', () => {
    expect(ADMIN_SECTION_PERMISSION.communications).toBe('communication.manage');

    const navEntry = NAV.admin.find((item) => item.slug === 'communications');
    expect(navEntry).toBeDefined();
    expect(navEntry?.permission).toBe('communication.manage');

    expect(hasAdminPermission(['SUPER_ADMIN'], 'communication.manage')).toBe(true);
    expect(hasAdminPermission(['OPERATIONS_ADMIN'], 'communication.manage')).toBe(true);
    expect(hasAdminPermission(['ACADEMIC_ADMIN'], 'communication.manage')).toBe(false);
    expect(hasAdminPermission(['STUDENT'], 'communication.manage')).toBe(false);
  });
});
