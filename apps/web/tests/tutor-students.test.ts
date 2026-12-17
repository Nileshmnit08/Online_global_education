import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, applyAuth } from '@/lib/api';
import { rosterPath } from '@/lib/students';

afterEach(() => {
  applyAuth(null);
  vi.unstubAllGlobals();
});

describe('Tutor My Students UI & API Routing (EDU-TUTOR-STUDENTS-UI-001)', () => {
  it('contains no hardcoded /api/v1/ prefix and includes Add Student + Verify Student workflows', () => {
    for (const file of ['roster.tsx', 'detail.tsx']) {
      const src = readFileSync(resolve(__dirname, `../src/components/tutor/students/${file}`), 'utf8');
      expect(src).not.toContain('/api/v1/');
    }
    const rosterSrc = readFileSync(resolve(__dirname, '../src/components/tutor/students/roster.tsx'), 'utf8');
    expect(rosterSrc).toContain('Add Student');
    expect(rosterSrc).toContain('Pending Verification');
    expect(rosterSrc).toContain('Approve Verification');
    expect(rosterSrc).not.toContain('Import Students');
  });

  it('builds single-prefixed tutor roster, add-student, and verification API URLs without /api/v1/api/v1/', async () => {
    applyAuth({
      accessToken: 'tok-1',
      expiresInSeconds: 900,
      user: { id: 't1', email: 't@b.co', mobileNumber: null, accountStatus: 'ACTIVE', roles: ['TUTOR'] },
    });
    const urls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        urls.push(String(input));
        return new Response(JSON.stringify({ data: { items: [], counts: { pending: 0, verified: 0, rejected: 0 } } }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }),
    );

    const path = rosterPath({ q: 'Aarav', courseId: '', band: 'IN_PROGRESS', attention: '', sort: 'id' }, 1);
    await api(path);
    await api('/tutors/me/students/candidates?courseId=c1');
    await api('/tutors/me/students/verifications?status=PENDING');
    await api('/analytics/tutors/me/students/stu-1');

    expect(urls[0]).toContain('/api/v1/tutors/me/students/roster');
    expect(urls[1]).toBe('/api/v1/tutors/me/students/candidates?courseId=c1');
    expect(urls[2]).toBe('/api/v1/tutors/me/students/verifications?status=PENDING');
    expect(urls[3]).toBe('/api/v1/analytics/tutors/me/students/stu-1');
    for (const url of urls) {
      expect(url).not.toContain('/api/v1/api/v1/');
    }
  });
});
