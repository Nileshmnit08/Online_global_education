import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ADMIN_SECTION_PERMISSION, hasAdminPermission } from '../src/lib/admin-rbac';
import { api, ApiError, applyAuth } from '../src/lib/api';
import { NAV } from '../src/lib/nav';

const auth = (token: string) => ({
  accessToken: token,
  expiresInSeconds: 900,
  user: {
    id: 'admin-1',
    email: 'admin@example.com',
    mobileNumber: null,
    accountStatus: 'ACTIVE',
    roles: ['ACADEMIC_ADMIN'],
  },
});

const ok = (data: unknown) =>
  new Response(JSON.stringify({ data, meta: {}, error: null }), { status: 200 });

const fail = (status: number, code: string, message: string) =>
  new Response(JSON.stringify({ data: null, error: { code, message } }), { status });

afterEach(() => {
  applyAuth(null);
  vi.unstubAllGlobals();
});

describe('Admin Academic Management RBAC & Navigation', () => {
  it('enforces academic.manage permission and removes preview flag from nav', () => {
    expect(ADMIN_SECTION_PERMISSION['academic-management']).toBe('academic.manage');
    const navEntry = NAV.admin.find((item) => item.slug === 'academic-management');
    expect(navEntry).toBeDefined();
    expect(navEntry?.preview).toBeUndefined();

    expect(hasAdminPermission(['SUPER_ADMIN'], 'academic.manage')).toBe(true);
    expect(hasAdminPermission(['ACADEMIC_ADMIN'], 'academic.manage')).toBe(true);
    expect(hasAdminPermission(['ACADEMIC_ADMIN'], 'academic.publish')).toBe(true);
    expect(hasAdminPermission(['OPERATIONS_ADMIN'], 'academic.manage')).toBe(false);
  });
});

describe('Admin Academic Management API routing & safety', () => {
  it('does not duplicate /api/v1/ in console source', () => {
    const src = readFileSync(
      resolve(__dirname, '../src/components/admin-academic/AdminAcademicManagementConsole.tsx'),
      'utf8',
    );
    expect(src).not.toContain('/api/v1/');
    expect(src).toContain('useDebounced');
  });

  it('calls single-prefixed academic & calendar endpoints', async () => {
    applyAuth(auth('tok-1'));
    const urls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        urls.push(url);
        return ok({ items: [], total: 0, page: 1, limit: 20 });
      }),
    );

    await api('/academic/calendars?page=1&limit=50');
    await api('/academic/curricula?page=1&limit=10');
    await api('/academic/subjects?page=1&limit=20');
    await api('/academic/courses?page=1&limit=10');
    await api('/academic/events?page=1&limit=20');
    await api('/admin/academic/curricula', { method: 'POST', body: '{}' });
    await api('/admin/academic/curricula/cur-1/publish', { method: 'PATCH' });

    expect(urls).toEqual([
      '/api/v1/academic/calendars?page=1&limit=50',
      '/api/v1/academic/curricula?page=1&limit=10',
      '/api/v1/academic/subjects?page=1&limit=20',
      '/api/v1/academic/courses?page=1&limit=10',
      '/api/v1/academic/events?page=1&limit=20',
      '/api/v1/admin/academic/curricula',
      '/api/v1/admin/academic/curricula/cur-1/publish',
    ]);
  });

  it('surfaces 403 unauthorized errors cleanly', async () => {
    applyAuth(auth('tok-1'));
    vi.stubGlobal('fetch', vi.fn(async () => fail(403, 'FORBIDDEN', 'Forbidden')));
    await expect(api('/admin/academic/curricula', { method: 'POST', body: '{}' })).rejects.toMatchObject({
      name: 'ApiError',
      status: 403,
    } satisfies Partial<ApiError>);
  });
});
