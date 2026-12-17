import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ADMIN_SECTION_PERMISSION, hasAdminPermission } from '../src/lib/admin-rbac';
import { api, applyAuth } from '../src/lib/api';
import { NAV } from '../src/lib/nav';

afterEach(() => {
  applyAuth(null);
  vi.unstubAllGlobals();
});

describe('Admin Assignments navigation, RBAC & API routing', () => {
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

  it('contains no hardcoded /api/v1/ prefix in admin-assignments components', () => {
    for (const file of [
      'AdminAssignmentsDashboard.tsx',
      'AdminAssignmentDetail.tsx',
      'AdminSubmissionDetail.tsx',
    ]) {
      const src = readFileSync(resolve(__dirname, `../src/components/admin-assignments/${file}`), 'utf8');
      expect(src).not.toContain('/api/v1/');
    }
  });

  it('calls single-prefixed assignment endpoints without /api/v1/api/v1/', async () => {
    applyAuth({
      accessToken: 'tok-1',
      expiresInSeconds: 900,
      user: { id: 'a1', email: 'a@b.co', mobileNumber: null, accountStatus: 'ACTIVE', roles: ['ACADEMIC_ADMIN'] },
    });
    const urls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        urls.push(String(input));
        return new Response(JSON.stringify({ data: { items: [], total: 0, page: 1, pageSize: 15 } }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }),
    );

    await api('/admin/assignments/summary');
    await api('/admin/assignments?page=1&pageSize=15');
    await api('/admin/assignments/submissions?page=1&pageSize=15');
    await api('/admin/assignments/analytics');

    expect(urls).toEqual([
      '/api/v1/admin/assignments/summary',
      '/api/v1/admin/assignments?page=1&pageSize=15',
      '/api/v1/admin/assignments/submissions?page=1&pageSize=15',
      '/api/v1/admin/assignments/analytics',
    ]);
    for (const url of urls) {
      expect(url).not.toContain('/api/v1/api/v1/');
    }
  });
});
