import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ADMIN_SECTION_PERMISSION, hasAdminPermission } from '../src/lib/admin-rbac';
import { api, ApiError, applyAuth } from '../src/lib/api';
import { API_BASE } from '../src/lib/classes';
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

describe('Admin Live Classes RBAC & Navigation', () => {
  it('enforces class.manage permission and removes preview/coming-soon flag', () => {
    expect(ADMIN_SECTION_PERMISSION['live-classes']).toBe('class.manage');
    const navEntry = NAV.admin.find((item) => item.slug === 'live-classes');
    expect(navEntry).toBeDefined();
    expect(navEntry?.preview).toBeUndefined();
    expect(navEntry?.permission).toBe('class.manage');

    expect(hasAdminPermission(['SUPER_ADMIN'], 'class.manage')).toBe(true);
    expect(hasAdminPermission(['OPERATIONS_ADMIN'], 'class.manage')).toBe(true);
    expect(hasAdminPermission(['ACADEMIC_ADMIN'], 'class.manage')).toBe(true);
    expect(hasAdminPermission(['STUDENT'], 'class.manage')).toBe(false);
  });
});

describe('Admin Live Classes API routing, safety & lifecycle', () => {
  it('does not import video/WebRTC components or duplicate /api/v1/', () => {
    const src = readFileSync(
      resolve(__dirname, '../src/components/live-classes/AdminLiveClassesDashboard.tsx'),
      'utf8',
    );
    expect(src).not.toContain('/api/v1/');
    expect(src).not.toContain('RTCPeerConnection');
    expect(src).not.toContain('getUserMedia');
    expect(src).not.toContain('setInterval');
    expect(src).toContain('No Live Classes Currently');
  });

  it('calls single-prefixed admin classes endpoints for summary, filters, list, detail, and cancel', async () => {
    applyAuth(auth('tok-1'));
    const urls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        urls.push(url);
        return ok({ items: [], total: 0, page: 1, limit: 20 });
      }),
    );

    await api(`${API_BASE.admin}/summary?timezone=UTC`);
    await api(`${API_BASE.admin}/filters`);
    await api(`${API_BASE.admin}?page=1&limit=20&timezone=UTC&tab=today`);
    await api(`${API_BASE.admin}/cls-1`);
    await api(`${API_BASE.admin}/cls-1/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason: 'Operational cancel' }),
    });

    expect(urls).toEqual([
      '/api/v1/admin/classes/summary?timezone=UTC',
      '/api/v1/admin/classes/filters',
      '/api/v1/admin/classes?page=1&limit=20&timezone=UTC&tab=today',
      '/api/v1/admin/classes/cls-1',
      '/api/v1/admin/classes/cls-1/cancel',
    ]);
    for (const u of urls) {
      expect(u).not.toContain('/api/v1/api/v1/');
    }
  });

  it('propagates 401/403 and offline errors without fabricating live sessions', async () => {
    applyAuth(auth('tok-1'));

    vi.stubGlobal('fetch', vi.fn(async () => fail(403, 'FORBIDDEN', 'Access denied')));
    await expect(api(`${API_BASE.admin}?tab=today`)).rejects.toMatchObject({
      name: 'ApiError',
      status: 403,
    } satisfies Partial<ApiError>);

    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('Offline'))));
    await expect(api(`${API_BASE.admin}/summary`)).rejects.toMatchObject({
      name: 'ApiError',
      code: 'NETWORK',
    } satisfies Partial<ApiError>);
  });
});
