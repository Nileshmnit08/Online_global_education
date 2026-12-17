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

describe('Admin Attendance RBAC & Navigation', () => {
  it('enforces attendance.view permission and removes preview flag from nav', () => {
    expect(ADMIN_SECTION_PERMISSION.attendance).toBe('attendance.view');
    const navEntry = NAV.admin.find((item) => item.slug === 'attendance');
    expect(navEntry).toBeDefined();
    expect(navEntry?.preview).toBeUndefined();

    expect(hasAdminPermission(['SUPER_ADMIN'], 'attendance.manage')).toBe(true);
    expect(hasAdminPermission(['ACADEMIC_ADMIN'], 'attendance.manage')).toBe(true);
    expect(hasAdminPermission(['OPERATIONS_ADMIN'], 'attendance.view')).toBe(true);
    expect(hasAdminPermission(['OPERATIONS_ADMIN'], 'attendance.manage')).toBe(false);
  });
});

describe('Admin Attendance API routing & safety', () => {
  it('never duplicates /api/v1/ in AdminAttendanceConsole', () => {
    const src = readFileSync(
      resolve(__dirname, '../src/components/admin-attendance/AdminAttendanceConsole.tsx'),
      'utf8',
    );
    expect(src).not.toContain('/api/v1/');
    expect(src).toContain('useDebounced');
  });

  it('calls single-prefixed attendance endpoints for summary, register, detail, correction, and reports', async () => {
    applyAuth(auth('tok-1'));
    const urls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        urls.push(url);
        return ok({ items: [], total: 0, page: 1, limit: 20 });
      }),
    );

    await api('/admin/attendance/summary');
    await api('/admin/attendance/sessions?page=1&limit=25');
    await api('/admin/attendance/classes/cls-1');
    await api('/admin/attendance/classes/cls-1/submit', {
      method: 'POST',
      body: JSON.stringify({ entries: [{ studentId: 'stu-1', status: 'PRESENT' }] }),
    });
    await api('/admin/attendance/records?page=1&limit=20');
    await api('/admin/attendance/records/rec-1');
    await api('/admin/attendance/records/rec-1', {
      method: 'PATCH',
      body: JSON.stringify({ newStatus: 'EXCUSED', reason: 'Medical certificate', version: 1 }),
    });
    await api('/admin/attendance/corrections?page=1&limit=20');
    await api('/admin/attendance/reports');

    expect(urls).toEqual([
      '/api/v1/admin/attendance/summary',
      '/api/v1/admin/attendance/sessions?page=1&limit=25',
      '/api/v1/admin/attendance/classes/cls-1',
      '/api/v1/admin/attendance/classes/cls-1/submit',
      '/api/v1/admin/attendance/records?page=1&limit=20',
      '/api/v1/admin/attendance/records/rec-1',
      '/api/v1/admin/attendance/records/rec-1',
      '/api/v1/admin/attendance/corrections?page=1&limit=20',
      '/api/v1/admin/attendance/reports',
    ]);
  });

  it('surfaces 403 unauthorized errors cleanly', async () => {
    applyAuth(auth('tok-1'));
    vi.stubGlobal('fetch', vi.fn(async () => fail(403, 'FORBIDDEN', 'Forbidden')));
    await expect(
      api('/admin/attendance/records/rec-1', {
        method: 'PATCH',
        body: JSON.stringify({ newStatus: 'EXCUSED', reason: 'Test', version: 1 }),
      }),
    ).rejects.toMatchObject({ name: 'ApiError', status: 403 } satisfies Partial<ApiError>);
  });
});
