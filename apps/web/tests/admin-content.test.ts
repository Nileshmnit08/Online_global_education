import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatAuditAction } from '../src/components/admin-content/AdminContentConsole';
import { ADMIN_SECTION_PERMISSION, hasAdminPermission } from '../src/lib/admin-rbac';
import { api, ApiError, applyAuth } from '../src/lib/api';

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

describe('Admin Content Console RBAC, audit formatting & API routing', () => {
  it('enforces course.manage permission on /admin/content', () => {
    expect(ADMIN_SECTION_PERMISSION.content).toBe('course.manage');
    expect(hasAdminPermission(['SUPER_ADMIN'], 'course.manage')).toBe(true);
    expect(hasAdminPermission(['ACADEMIC_ADMIN'], 'course.manage')).toBe(true);
    expect(hasAdminPermission(['OPERATIONS_ADMIN'], 'course.manage')).toBe(false);
  });

  it('maps audit action types to human-readable labels without mutating DB values', () => {
    expect(formatAuditAction('COURSE_PUBLISHED').label).toBe('Published');
    expect(formatAuditAction('APPROVE_CONTENT').label).toBe('Approved');
    expect(formatAuditAction('SUBMIT_CONTENT_REVIEW').label).toBe('Review Submitted');
    expect(formatAuditAction('TUTOR_COURSE_CREATED').label).toBe('Created');
  });

  it('never duplicates /api/v1/ in AdminContentConsole', () => {
    const src = readFileSync(
      resolve(__dirname, '../src/components/admin-content/AdminContentConsole.tsx'),
      'utf8',
    );
    expect(src).not.toContain('/api/v1/');
    expect(src).toContain('useDebounced');
  });

  it('calls single-prefixed content, course, resource, and audit endpoints', async () => {
    applyAuth(auth('tok-1'));
    const urls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        urls.push(url);
        return ok({ items: [], total: 0 });
      }),
    );

    await api('/admin/courses/summary');
    await api('/admin/courses?page=1&limit=20');
    await api('/resources?page=1&limit=20');
    await api('/content/reviews?decision=PENDING');
    await api('/content/cnt-1/approve', { method: 'POST', body: '{}' });
    await api('/content/audit-logs');

    expect(urls).toEqual([
      '/api/v1/admin/courses/summary',
      '/api/v1/admin/courses?page=1&limit=20',
      '/api/v1/resources?page=1&limit=20',
      '/api/v1/content/reviews?decision=PENDING',
      '/api/v1/content/cnt-1/approve',
      '/api/v1/content/audit-logs',
    ]);
  });

  it('surfaces 403 unauthorized errors cleanly', async () => {
    applyAuth(auth('tok-1'));
    vi.stubGlobal('fetch', vi.fn(async () => fail(403, 'FORBIDDEN', 'Forbidden')));
    await expect(api('/content/cnt-1/approve', { method: 'POST', body: '{}' })).rejects.toMatchObject({
      name: 'ApiError',
      status: 403,
    } satisfies Partial<ApiError>);
  });
});
