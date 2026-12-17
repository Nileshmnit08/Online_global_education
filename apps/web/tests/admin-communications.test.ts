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
    roles: ['OPERATIONS_ADMIN'],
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

describe('Admin Communications navigation and RBAC', () => {
  it('enforces communication.manage permission on communications nav and route', () => {
    expect(ADMIN_SECTION_PERMISSION.communications).toBe('communication.manage');

    const navEntry = NAV.admin.find((item) => item.slug === 'communications');
    expect(navEntry).toBeDefined();
    expect(navEntry?.permission).toBe('communication.manage');

    expect(hasAdminPermission(['SUPER_ADMIN'], 'communication.manage')).toBe(true);
    expect(hasAdminPermission(['OPERATIONS_ADMIN'], 'communication.manage')).toBe(true);
    expect(hasAdminPermission(['ACADEMIC_ADMIN'], 'communication.manage')).toBe(false);
    expect(hasAdminPermission(['STUDENT'], 'communication.manage')).toBe(false);
  });
});

describe('Admin Communications API URLs, contracts & error handling', () => {
  it('never passes a duplicate /api/v1 prefix in communications components', () => {
    const centerSrc = readFileSync(
      resolve(__dirname, '../src/components/admin-communications/AdminCommunicationsCenter.tsx'),
      'utf8',
    );
    const composerSrc = readFileSync(
      resolve(__dirname, '../src/components/admin-communications/AdminAnnouncementComposer.tsx'),
      'utf8',
    );
    const templateSrc = readFileSync(
      resolve(__dirname, '../src/components/admin-communications/AdminTemplateLibrary.tsx'),
      'utf8',
    );

    expect(centerSrc).not.toContain('/api/v1/');
    expect(composerSrc).not.toContain('/api/v1/');
    expect(templateSrc).not.toContain('/api/v1/');
    expect(centerSrc).toContain('useDebounced');
    expect(templateSrc).toContain('/admin/communications/templates/validate');
  });

  it('constructs single /api/v1 URLs for all seven tabs and actions', async () => {
    applyAuth(auth('tok-1'));
    const requestedUrls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        requestedUrls.push(url);
        return ok({ items: [], total: 0, page: 1, pageSize: 20, attempts: [], unsent: [] });
      }),
    );

    await api('/admin/communications/summary');
    await api('/admin/communications/notifications?page=1&pageSize=20&q=exam');
    await api('/admin/communications/messages?page=1&pageSize=20');
    await api('/admin/communications/templates');
    await api('/admin/communications/templates/validate', {
      method: 'POST',
      body: JSON.stringify({ templateKey: 'WELCOME', variables: { recipientName: 'Rahul', role: 'Student' } }),
    });
    await api('/admin/communications/delivery-reports');
    await api('/admin/communications/scheduled');
    await api('/admin/communications/history?page=2&pageSize=20');
    await api('/admin/communications/delivery-reports/retry', { method: 'POST' });
    await api('/admin/announcements/audience?targetType=ALL_STUDENTS');
    await api('/admin/announcements', { method: 'POST', body: '{}' });
    await api('/admin/announcements/ann-1/publish', { method: 'POST', body: '{}' });
    await api('/admin/announcements/ann-1/cancel', { method: 'POST' });

    expect(requestedUrls).toEqual([
      '/api/v1/admin/communications/summary',
      '/api/v1/admin/communications/notifications?page=1&pageSize=20&q=exam',
      '/api/v1/admin/communications/messages?page=1&pageSize=20',
      '/api/v1/admin/communications/templates',
      '/api/v1/admin/communications/templates/validate',
      '/api/v1/admin/communications/delivery-reports',
      '/api/v1/admin/communications/scheduled',
      '/api/v1/admin/communications/history?page=2&pageSize=20',
      '/api/v1/admin/communications/delivery-reports/retry',
      '/api/v1/admin/announcements/audience?targetType=ALL_STUDENTS',
      '/api/v1/admin/announcements',
      '/api/v1/admin/announcements/ann-1/publish',
      '/api/v1/admin/announcements/ann-1/cancel',
    ]);
    for (const url of requestedUrls) {
      expect(url).not.toContain('/api/v1/api/v1/');
    }
  });

  it('surfaces unauthorized, expired session, and network/server errors cleanly', async () => {
    applyAuth(auth('tok-1'));

    vi.stubGlobal('fetch', vi.fn(async () => fail(403, 'FORBIDDEN', 'Access denied')));
    await expect(api('/admin/communications/summary')).rejects.toMatchObject({
      name: 'ApiError',
      status: 403,
    } satisfies Partial<ApiError>);

    vi.stubGlobal('fetch', vi.fn(async () => fail(401, 'UNAUTHORIZED', 'Session expired')));
    await expect(api('/admin/communications/notifications?page=1&pageSize=20')).rejects.toMatchObject({
      name: 'ApiError',
      status: 401,
    } satisfies Partial<ApiError>);

    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))));
    await expect(api('/admin/communications/templates')).rejects.toMatchObject({
      name: 'ApiError',
      code: 'NETWORK',
    } satisfies Partial<ApiError>);
  });
});
