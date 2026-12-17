import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { hasAdminPermission, requiredPermissionForPath } from '@/lib/admin-rbac';
import { api, applyAuth } from '@/lib/api';

afterEach(() => {
  applyAuth(null);
  vi.unstubAllGlobals();
});

describe('Admin Student Management Access & API Routing (EDU-ADMIN-005 / EDU-ADMIN-STUDENTS-UX-001)', () => {
  it('permits SUPER_ADMIN, OPERATIONS_ADMIN, and ACADEMIC_ADMIN to view /admin/students', () => {
    const perm = requiredPermissionForPath('/admin/students');
    expect(perm).toBe('student.view');
    expect(hasAdminPermission(['SUPER_ADMIN'], perm)).toBe(true);
    expect(hasAdminPermission(['OPERATIONS_ADMIN'], perm)).toBe(true);
    expect(hasAdminPermission(['ACADEMIC_ADMIN'], perm)).toBe(true);
    expect(hasAdminPermission(['STUDENT'], perm)).toBe(false);
    expect(hasAdminPermission(['PARENT'], perm)).toBe(false);
  });

  it('contains no hardcoded /api/v1/ prefix and avoids unsupported Register/Import buttons', () => {
    const src = readFileSync(
      resolve(__dirname, '../src/components/admin-academic/AdminStudentsWorkspace.tsx'),
      'utf8',
    );
    expect(src).not.toContain('/api/v1/');
    expect(src).toContain('Self-registration');
    expect(src).not.toContain('Register Student');
    expect(src).not.toContain('Import Students');
  });

  it('calls single-prefixed student endpoints without /api/v1/api/v1/', async () => {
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
        return new Response(JSON.stringify({ data: { items: [], total: 0, page: 1, limit: 10, totalPages: 1 } }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }),
    );

    await api('/admin/students/summary');
    await api('/admin/students?page=1&limit=10');
    await api('/admin/oversight/enrolments?page=1&limit=10');
    await api('/admin/academic-reports/students?page=1&pageSize=10');

    expect(urls).toEqual([
      '/api/v1/admin/students/summary',
      '/api/v1/admin/students?page=1&limit=10',
      '/api/v1/admin/oversight/enrolments?page=1&limit=10',
      '/api/v1/admin/academic-reports/students?page=1&pageSize=10',
    ]);
    for (const url of urls) {
      expect(url).not.toContain('/api/v1/api/v1/');
    }
  });
});
