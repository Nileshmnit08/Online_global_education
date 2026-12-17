import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { hasAdminPermission, requiredPermissionForPath } from '@/lib/admin-rbac';
import { api, applyAuth } from '@/lib/api';

afterEach(() => {
  applyAuth(null);
  vi.unstubAllGlobals();
});

describe('Admin Tutor Management Access & API Routing (EDU-ADMIN-004 / EDU-ADMIN-TUTORS-UX-001)', () => {
  it('permits SUPER_ADMIN, OPERATIONS_ADMIN, and ACADEMIC_ADMIN to view /admin/tutors', () => {
    const perm = requiredPermissionForPath('/admin/tutors');
    expect(perm).toBe('tutor.view');
    expect(hasAdminPermission(['SUPER_ADMIN'], perm)).toBe(true);
    expect(hasAdminPermission(['OPERATIONS_ADMIN'], perm)).toBe(true);
    expect(hasAdminPermission(['ACADEMIC_ADMIN'], perm)).toBe(true);
    expect(hasAdminPermission(['STUDENT'], perm)).toBe(false);
  });

  it('contains no hardcoded /api/v1/ prefix and avoids unsupported Register Tutor button', () => {
    const src = readFileSync(
      resolve(__dirname, '../src/components/admin-academic/AdminTutorsWorkspace.tsx'),
      'utf8',
    );
    expect(src).not.toContain('/api/v1/');
    expect(src).not.toContain('Register Tutor');
  });

  it('calls single-prefixed tutor endpoints without /api/v1/api/v1/', async () => {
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
        return new Response(JSON.stringify({ data: { items: [], total: 0, page: 1, limit: 10 } }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }),
    );

    await api('/admin/tutors/summary');
    await api('/admin/oversight/tutors?page=1&limit=10');

    expect(urls).toEqual([
      '/api/v1/admin/tutors/summary',
      '/api/v1/admin/oversight/tutors?page=1&limit=10',
    ]);
    for (const url of urls) {
      expect(url).not.toContain('/api/v1/api/v1/');
    }
  });
});
