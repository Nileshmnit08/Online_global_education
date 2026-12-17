import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ADMIN_SECTION_PERMISSION, hasAdminPermission } from '../src/lib/admin-rbac';
import { api, applyAuth } from '../src/lib/api';
import { NAV } from '../src/lib/nav';

afterEach(() => {
  applyAuth(null);
  vi.unstubAllGlobals();
});

describe('Admin Examinations navigation, RBAC & API routing', () => {
  it('enforces academic.manage permission on examinations nav and route', () => {
    expect(ADMIN_SECTION_PERMISSION.examinations).toBe('academic.manage');

    const navEntry = NAV.admin.find((item) => item.slug === 'examinations');
    expect(navEntry).toBeDefined();
    expect(navEntry?.permission).toBe('academic.manage');

    expect(hasAdminPermission(['SUPER_ADMIN'], 'academic.manage')).toBe(true);
    expect(hasAdminPermission(['ACADEMIC_ADMIN'], 'academic.manage')).toBe(true);
    expect(hasAdminPermission(['OPERATIONS_ADMIN'], 'academic.manage')).toBe(false);
    expect(hasAdminPermission(['STUDENT'], 'academic.manage')).toBe(false);
  });

  it('contains no hardcoded /api/v1/ prefix in admin-examinations components', () => {
    for (const file of [
      'AdminExaminationsDashboard.tsx',
      'AdminExaminationDetail.tsx',
      'AdminExaminationForm.tsx',
    ]) {
      const src = readFileSync(resolve(__dirname, `../src/components/admin-examinations/${file}`), 'utf8');
      expect(src).not.toContain('/api/v1/');
    }
  });

  it('calls single-prefixed examination endpoints without /api/v1/api/v1/', async () => {
    applyAuth({
      accessToken: 'tok-1',
      expiresInSeconds: 900,
      user: { id: 'a1', email: 'a@b.co', mobileNumber: null, accountStatus: 'ACTIVE', roles: ['ACADEMIC_ADMIN'] },
    });
    const urls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        urls.push(url);
        return new Response(JSON.stringify({ data: { items: [], total: 0 }, meta: {}, error: null }), { status: 200 });
      }),
    );

    await api('/admin/examinations/summary');
    await api('/admin/examinations?page=1&pageSize=15');
    await api('/question-banks');

    expect(urls).toEqual([
      '/api/v1/admin/examinations/summary',
      '/api/v1/admin/examinations?page=1&pageSize=15',
      '/api/v1/question-banks',
    ]);
  });
});
