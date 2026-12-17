import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ADMIN_SECTION_PERMISSION, hasAdminPermission } from '../src/lib/admin-rbac';
import { api, apiFile, ApiError, applyAuth } from '../src/lib/api';
import { NAV } from '../src/lib/nav';

const auth = (token: string) => ({
  accessToken: token,
  expiresInSeconds: 900,
  user: {
    id: 'admin-1',
    email: 'admin@example.com',
    mobileNumber: null,
    accountStatus: 'ACTIVE',
    roles: ['SUPER_ADMIN'],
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

describe('Admin Academic Reports API URLs & client behavior', () => {
  it('never passes a duplicate /api/v1 prefix in academic report components', () => {
    const dashboardSrc = readFileSync(
      resolve(__dirname, '../src/components/admin-academic-reports/AdminAcademicReportsDashboard.tsx'),
      'utf8',
    );
    const detailSrc = readFileSync(
      resolve(__dirname, '../src/components/admin-academic-reports/AdminStudentAcademicReportDetail.tsx'),
      'utf8',
    );

    expect(dashboardSrc).not.toContain('/api/v1/');
    expect(detailSrc).not.toContain('/api/v1/');
  });

  it('constructs single /api/v1 URLs for all five report tabs, detail, and export', async () => {
    applyAuth(auth('tok-1'));
    const requestedUrls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        requestedUrls.push(url);
        if (url.includes('/export')) {
          return new Response('id,name\n', { status: 200, headers: { 'Content-Type': 'text/csv' } });
        }
        return ok({ items: [], total: 0, page: 1, pageSize: 20 });
      }),
    );

    await api('/admin/academic-reports/overview?page=1&pageSize=20');
    await api('/admin/academic-reports/students?page=1&pageSize=20');
    await api('/admin/academic-reports/courses?page=1&pageSize=20');
    await api('/admin/academic-reports/tutors?page=1&pageSize=20');
    await api('/admin/academic-reports/at-risk-students?page=1&pageSize=20');
    await api('/admin/academic-reports/students/stu-123');
    await apiFile('/admin/academic-reports/export?page=1&pageSize=20&type=student&format=csv');

    expect(requestedUrls).toEqual([
      '/api/v1/admin/academic-reports/overview?page=1&pageSize=20',
      '/api/v1/admin/academic-reports/students?page=1&pageSize=20',
      '/api/v1/admin/academic-reports/courses?page=1&pageSize=20',
      '/api/v1/admin/academic-reports/tutors?page=1&pageSize=20',
      '/api/v1/admin/academic-reports/at-risk-students?page=1&pageSize=20',
      '/api/v1/admin/academic-reports/students/stu-123',
      '/api/v1/admin/academic-reports/export?page=1&pageSize=20&type=student&format=csv',
    ]);
    for (const url of requestedUrls) {
      expect(url).not.toContain('/api/v1/api/v1/');
    }
  });

  it('surfaces 403 unauthorized, 401 expired session, and 500 unavailable errors cleanly', async () => {
    applyAuth(auth('tok-1'));

    vi.stubGlobal('fetch', vi.fn(async () => fail(403, 'FORBIDDEN', 'Access denied')));
    await expect(api('/admin/academic-reports/overview?page=1&pageSize=20')).rejects.toMatchObject({
      name: 'ApiError',
      status: 403,
      message: 'Access denied',
    } satisfies Partial<ApiError>);

    vi.stubGlobal('fetch', vi.fn(async () => fail(401, 'UNAUTHORIZED', 'Session expired')));
    await expect(api('/admin/academic-reports/students?page=1&pageSize=20')).rejects.toMatchObject({
      name: 'ApiError',
      status: 401,
    } satisfies Partial<ApiError>);

    vi.stubGlobal('fetch', vi.fn(async () => fail(500, 'INTERNAL', 'Database error')));
    await expect(api('/admin/academic-reports/courses?page=1&pageSize=20')).rejects.toMatchObject({
      name: 'ApiError',
      status: 500,
    } satisfies Partial<ApiError>);
  });
});
