import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, applyAuth, REQUEST_TIMEOUT_MS } from '@/lib/api';

afterEach(() => {
  applyAuth(null);
  vi.unstubAllGlobals();
});

describe('Tutor Assignment Creation Wizard & API Routing (EDU-TUTOR-ASSIGNMENTS-CREATE-UX-001)', () => {
  it('contains no hardcoded /api/v1/ prefix and provides 5-step flow with actionable empty states', () => {
    const src = readFileSync(resolve(__dirname, '../src/components/tutor/assignments/wizard.tsx'), 'utf8');
    expect(src).not.toContain('/api/v1/');
    expect(src).toContain('Assignment Type');
    expect(src).toContain('Subject & Course');
    expect(src).toContain('Assignment Details');
    expect(src).toContain('Students & Schedule');
    expect(src).toContain('Review & Publish');
    expect(src).toContain('Choose Another Subject');
    expect(src).toContain('View My Courses');
    expect(src).toContain('Awaiting DB Approval');
  });

  it('calls single-prefixed tutor assignment endpoints without /api/v1/api/v1/', async () => {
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
        return new Response(JSON.stringify({ data: { items: [], subjects: [], courses: [] } }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }),
    );

    await api('/tutors/me/assignments/options');
    await api('/tutors/me/assignments/eligible-students?courseId=c1');

    expect(urls).toEqual([
      '/api/v1/tutors/me/assignments/options',
      '/api/v1/tutors/me/assignments/eligible-students?courseId=c1',
    ]);
    for (const url of urls) {
      expect(url).not.toContain('/api/v1/api/v1/');
    }
  });

  it('uses bounded retry, section-level student retry, idempotent draft creation, and 25s timeout', () => {
    expect(REQUEST_TIMEOUT_MS).toBe(25_000);
    const src = readFileSync(resolve(__dirname, '../src/components/tutor/assignments/wizard.tsx'), 'utf8');
    expect(src).not.toContain("refetchOnMount: 'always'");
    expect(src).toContain('retryCount >= 3');
    expect(src).toContain('createdDraftId');
    expect(src).toContain('students.refetch()');
    expect(src).toContain('if (!save.isPending)');
  });
});
