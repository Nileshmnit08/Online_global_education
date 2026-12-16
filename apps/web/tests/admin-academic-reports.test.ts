import { describe, expect, it } from 'vitest';
import { ADMIN_SECTION_PERMISSION, hasAdminPermission } from '../src/lib/admin-rbac';
import { NAV } from '../src/lib/nav';

describe('Admin Academic Reports navigation and RBAC', () => {
  it('enforces report.view permission on academic-reports nav and route', () => {
    expect(ADMIN_SECTION_PERMISSION['academic-reports']).toBe('report.view');

    const navEntry = NAV.admin.find((item) => item.slug === 'academic-reports');
    expect(navEntry).toBeDefined();
    expect(navEntry?.permission).toBe('report.view');

    expect(hasAdminPermission(['SUPER_ADMIN'], 'report.view')).toBe(true);
    expect(hasAdminPermission(['ACADEMIC_ADMIN'], 'report.view')).toBe(true);
    expect(hasAdminPermission(['OPERATIONS_ADMIN'], 'report.view')).toBe(true);
    expect(hasAdminPermission(['STUDENT'], 'report.view')).toBe(false);
  });
});
