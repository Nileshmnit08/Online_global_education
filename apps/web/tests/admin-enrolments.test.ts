import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ADMIN_SECTION_PERMISSION, hasAdminPermission } from '../src/lib/admin-rbac';
import { api, applyAuth } from '../src/lib/api';
import { NAV } from '../src/lib/nav';
import { OVERSIGHT, query, stateLabel } from '../src/lib/oversight';

afterEach(() => {
  applyAuth(null);
  vi.unstubAllGlobals();
});

describe('Admin Enrolments navigation, RBAC, read-only policy & API routing', () => {
  it('enforces academic.manage / enrolment permissions on enrolments nav and route', () => {
    expect(ADMIN_SECTION_PERMISSION.enrolments).toBeDefined();

    const navEntry = NAV.admin.find((item) => item.slug === 'enrolments');
    expect(navEntry).toBeDefined();

    expect(hasAdminPermission(['SUPER_ADMIN'], ADMIN_SECTION_PERMISSION.enrolments)).toBe(true);
    expect(hasAdminPermission(['ACADEMIC_ADMIN'], ADMIN_SECTION_PERMISSION.enrolments)).toBe(true);
    expect(hasAdminPermission(['STUDENT'], ADMIN_SECTION_PERMISSION.enrolments)).toBe(false);
  });

  it('contains no hardcoded /api/v1/ prefix and preserves read-only policy', () => {
    const src = readFileSync(
      resolve(__dirname, '../src/components/admin-academic/AdminEnrolmentsWorkspace.tsx'),
      'utf8',
    );
    expect(src).not.toContain('/api/v1/');
    expect(src).toContain('Read-only oversight');
    expect(src).toContain('This page is read-only. Students enrol and withdraw themselves');
    expect(src).not.toContain('New Enrolment');
    expect(src).not.toContain('Import Enrolments');
  });

  it('maps DROPPED status to Withdrawn and builds clean query URLs', () => {
    expect(stateLabel('DROPPED')).toBe('Withdrawn');
    expect(
      query(`${OVERSIGHT}/enrolments`, {
        search: 'Aarav',
        status: 'ACTIVE',
        fromDate: '2026-01-01',
        page: 1,
        limit: 10,
      }),
    ).toBe('/admin/oversight/enrolments?search=Aarav&status=ACTIVE&fromDate=2026-01-01&page=1&limit=10');
  });

  it('calls single-prefixed enrolment oversight endpoints without /api/v1/api/v1/', async () => {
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
        return new Response(JSON.stringify({ data: { items: [], total: 0, page: 1, limit: 10 } }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }),
    );

    await api(`${OVERSIGHT}/enrolments/summary`);
    await api(`${OVERSIGHT}/enrolments?page=1&limit=10`);
    await api(`${OVERSIGHT}/enrolments/transfers?page=1&limit=10`);
    await api(`${OVERSIGHT}/enrolments/requests?page=1&limit=10`);

    expect(urls).toEqual([
      '/api/v1/admin/oversight/enrolments/summary',
      '/api/v1/admin/oversight/enrolments?page=1&limit=10',
      '/api/v1/admin/oversight/enrolments/transfers?page=1&limit=10',
      '/api/v1/admin/oversight/enrolments/requests?page=1&limit=10',
    ]);
    for (const url of urls) {
      expect(url).not.toContain('/api/v1/api/v1/');
    }
  });
});
