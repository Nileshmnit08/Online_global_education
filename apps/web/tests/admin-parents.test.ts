import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { hasAdminPermission, requiredPermissionForPath } from '@/lib/admin-rbac';
import { api, applyAuth } from '@/lib/api';
import { NAV } from '@/lib/nav';

afterEach(() => {
  applyAuth(null);
  vi.unstubAllGlobals();
});

describe('Admin Parent & Guardian Management (EDU-ADMIN-006 / EDU-ADMIN-PARENTS-UX-001)', () => {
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

  it('contains no hardcoded /api/v1/ prefix and avoids unsupported Register/Invite buttons', () => {
    for (const file of ['AdminParentsDirectory.tsx', 'AdminParentProfile.tsx']) {
      const src = readFileSync(resolve(__dirname, `../src/components/admin-parents/${file}`), 'utf8');
      expect(src).not.toContain('/api/v1/');
    }
    const dirSrc = readFileSync(resolve(__dirname, '../src/components/admin-parents/AdminParentsDirectory.tsx'), 'utf8');
    expect(dirSrc).not.toContain('Register Parent');
    expect(dirSrc).not.toContain('Invite Parents');
  });

  it('calls single-prefixed parent endpoints without /api/v1/api/v1/', async () => {
    applyAuth({
      accessToken: 'tok-1',
      expiresInSeconds: 900,
      user: { id: 'a1', email: 'a@b.co', mobileNumber: null, accountStatus: 'ACTIVE', roles: ['OPERATIONS_ADMIN'] },
    });
    const urls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        urls.push(String(input));
        return new Response(JSON.stringify({ data: { items: [], total: 0, page: 1, limit: 10, totalPages: 1 } }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }),
    );

    await api('/admin/parents/summary');
    await api('/admin/parents?page=1&limit=10');
    await api('/admin/parents/relationships?accessStatus=PENDING_VERIFICATION&page=1&limit=10');
    await api('/admin/parents/requests?page=1&limit=10');

    expect(urls).toEqual([
      '/api/v1/admin/parents/summary',
      '/api/v1/admin/parents?page=1&limit=10',
      '/api/v1/admin/parents/relationships?accessStatus=PENDING_VERIFICATION&page=1&limit=10',
      '/api/v1/admin/parents/requests?page=1&limit=10',
    ]);
    for (const url of urls) {
      expect(url).not.toContain('/api/v1/api/v1/');
    }
  });
});
