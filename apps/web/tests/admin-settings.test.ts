import { describe, expect, it } from 'vitest';
import { ADMIN_SECTION_PERMISSION, hasAdminPermission } from '../src/lib/admin-rbac';
import { NAV } from '../src/lib/nav';

describe('Admin Settings navigation and RBAC', () => {
  it('enforces settings.manage permission on settings nav and route', () => {
    expect(ADMIN_SECTION_PERMISSION.settings).toBe('settings.manage');

    const navEntry = NAV.admin.find((item) => item.slug === 'settings');
    expect(navEntry).toBeDefined();
    expect(navEntry?.permission).toBe('settings.manage');

    expect(hasAdminPermission(['SUPER_ADMIN'], 'settings.manage')).toBe(true);
    expect(hasAdminPermission(['ACADEMIC_ADMIN'], 'settings.manage')).toBe(false);
    expect(hasAdminPermission(['OPERATIONS_ADMIN'], 'settings.manage')).toBe(false);
    expect(hasAdminPermission(['STUDENT'], 'settings.manage')).toBe(false);
  });
});
