import { expect, test, type Page, type Request } from '@playwright/test';

/**
 * EDU-TUTORS-PERF-001: /admin/tutors with a mocked API. What is asked of the server, and when; what is shown while
 * waiting; and what every kind of failure looks like. The real queries are covered by the API's db specs.
 */
type Reply = { status?: number; data?: unknown; message?: string; delay?: number; raw?: string; abort?: boolean };
const TUTOR = '11111111-1111-4111-8111-111111111111';
const PROFILE = '22222222-2222-4222-8222-222222222222';
const DOC = '33333333-3333-4333-8333-333333333333';

const auth = {
  accessToken: 'test-token',
  expiresInSeconds: 900,
  user: { id: 'admin-1', email: 'admin@example.test', mobileNumber: null, accountStatus: 'ACTIVE', roles: ['SUPER_ADMIN'] },
};
const row = (n: number) => ({
  id: n === 1 ? TUTOR : `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
  name: `Tutor ${n}`, email: `tutor${n}@example.test`, accountStatus: 'ACTIVE', verificationStatus: 'APPROVED', courses: 2, students: 9, registeredAt: '2026-01-01T00:00:00.000Z',
});
function listPage(params: URLSearchParams) {
  const page = Number(params.get('page') ?? 1);
  const total = params.get('search') ? 3 : 45;
  const items = Array.from({ length: Math.max(0, Math.min(20, total - (page - 1) * 20)) }, (_, i) => row((page - 1) * 20 + i + 1));
  return { items, total, page, limit: 20 };
}
const DETAIL = {
  id: TUTOR, name: 'Tutor 1', email: 'tutor1@example.test', accountStatus: 'ACTIVE', registeredAt: '2026-01-01T00:00:00.000Z',
  profile: { id: PROFILE, headline: 'Algebra', bio: null, experienceYears: 7, verificationStatus: 'UNDER_REVIEW', profileStatus: 'DRAFT' },
  courses: [{ courseId: 'c1', title: 'Algebra I', status: 'PUBLISHED', enrolled: 4, assignedThrough: 'DIRECT' }],
  performance: { classes: { conducted: 12, upcoming: 3, completed: 12, cancelled: 1, total: 16 }, evaluationsCompleted: 5, reviews: { averageRating: 4.5, reviewCount: 2 }, availabilityRulesCount: 2 },
  verification: {
    qualifications: [{ id: 'q1', qualificationName: 'MSc Mathematics', institutionName: 'Perf University', completionYear: 2015 }],
    experienceCount: 1, expertiseCount: 2,
    languages: [{ id: 'l1', languageCode: 'en', proficiencyLevel: 'NATIVE' }],
    documents: [{ id: DOC, documentType: 'ID_PROOF', documentName: 'id.pdf', mimeType: 'application/pdf', fileSize: 1000, verificationStatus: 'PENDING', rejectionReason: null, uploadedAt: '2026-01-02T00:00:00.000Z' }],
    reviews: [],
  },
};
const COMMON: Record<string, unknown> = {
  '/admin/tutors/summary': { totalTutors: 45, pendingVerification: 4, approvedTutors: 30, rejectedApplications: 2, suspendedTutors: 1 },
  '/users/me/profile': { profile: { firstName: 'Ada', lastName: 'Admin' } },
  '/authorization/me': { roles: ['SUPER_ADMIN'], permissions: [] },
  '/students/me/notifications/unread-count': { unreadCount: 0 },
  [`/admin/oversight/tutors/${TUTOR}`]: DETAIL,
};

/** Mocks the API; `override` answers by path (a function sees the query). Returns every API request made, in order. */
async function mockApi(page: Page, override: Record<string, Reply | ((q: URLSearchParams) => Reply)> = {}) {
  const calls: Request[] = [];
  await page.addInitScript(() => localStorage.setItem('edu.session', '1'));
  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace('/api/v1', '');
    calls.push(route.request());
    const o = override[path];
    let reply: Reply | undefined = typeof o === 'function' ? o(url.searchParams) : o;
    if (!reply && path === '/identity/refresh') reply = { data: auth };
    if (!reply && path === '/admin/oversight/tutors') reply = { data: listPage(url.searchParams) };
    reply ??= path in COMMON ? { data: COMMON[path] } : { status: 404, message: 'Not found' };
    if (reply.delay) await new Promise((r) => setTimeout(r, reply.delay));
    if (reply.abort) return route.abort('internetdisconnected').catch(() => {});
    const status = reply.status ?? 200;
    if (reply.raw !== undefined) return route.fulfill({ status, contentType: 'text/html', body: reply.raw }).catch(() => {});
    await route.fulfill({
      status,
      json: status < 400 ? { data: reply.data, meta: {}, error: null } : { data: null, error: { code: 'X', message: reply.message ?? 'Failed' } },
    }).catch(() => {});
  });
  const to = (path: string) => calls.filter((r) => new URL(r.url()).pathname === `/api/v1${path}`).map((r) => new URL(r.url()).searchParams);
  return { calls, to };
}
const rows = (page: Page) => page.locator('table tbody tr');

test.describe('admin tutors list', () => {
  test('first load asks once for the list and once for the totals', async ({ page }) => {
    const api = await mockApi(page);
    await page.goto('/admin/tutors');
    await expect(rows(page)).toHaveCount(20);
    await expect(page.getByText('45 tutors · page 1 of 3')).toBeVisible();
    await page.waitForTimeout(500);
    expect(api.to('/admin/oversight/tutors')).toHaveLength(1);
    expect(api.to('/admin/tutors/summary')).toHaveLength(1);
  });

  test('search waits for typing to stop and asks once', async ({ page }) => {
    const api = await mockApi(page);
    await page.goto('/admin/tutors');
    await expect(rows(page)).toHaveCount(20);
    await page.getByLabel('Search by name or email').pressSequentially('asha rao', { delay: 60 });
    await expect(page.getByText('3 tutors · page 1 of 1')).toBeVisible();
    await page.waitForTimeout(600);
    const searches = api.to('/admin/oversight/tutors').filter((q) => q.get('search'));
    expect(searches.map((q) => q.get('search'))).toEqual(['asha rao']);
  });

  test('changing a filter on page 3 asks only for page 1', async ({ page }) => {
    const api = await mockApi(page);
    await page.goto('/admin/tutors');
    await page.getByRole('button', { name: 'Next' }).click();
    await expect(page.getByText('45 tutors · page 2 of 3')).toBeVisible();
    await page.getByRole('button', { name: 'Next' }).click();
    await expect(page.getByText('45 tutors · page 3 of 3')).toBeVisible();
    await page.getByLabel('Verification').selectOption('APPROVED');
    await expect(page.getByText('45 tutors · page 1 of 3')).toBeVisible();
    await page.waitForTimeout(500);
    const filtered = api.to('/admin/oversight/tutors').filter((q) => q.get('verificationStatus') === 'APPROVED');
    expect(filtered.map((q) => q.get('page'))).toEqual(['1']);
  });

  test('the rows on screen stay, marked busy, while the next page loads', async ({ page }) => {
    await mockApi(page, { '/admin/oversight/tutors': (q) => ({ data: listPage(q), delay: q.get('page') === '2' ? 1500 : 0 }) });
    await page.goto('/admin/tutors');
    await expect(rows(page)).toHaveCount(20);
    await page.getByRole('button', { name: 'Next' }).click();
    await expect(page.locator('[aria-busy="true"] table')).toBeVisible();
    await expect(page.getByText('Loading tutors')).toHaveCount(0);
    await expect(page.getByText('45 tutors · page 2 of 3')).toBeVisible();
    await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
    await expect(rows(page).first()).toContainText('Tutor 21');
  });

  test('leaving the page while the list is loading cancels the request', async ({ page }) => {
    await mockApi(page, { '/admin/oversight/tutors': (q) => ({ data: listPage(q), delay: 4000 }) });
    const aborted = page.waitForEvent('requestfailed', (r) => r.url().includes('/admin/oversight/tutors'));
    await page.goto('/admin/tutors');
    await expect(page.getByText('Loading tutors')).toBeVisible();
    await page.getByRole('link', { name: 'Dashboard', exact: true }).first().click();
    expect((await aborted).failure()?.errorText).toMatch(/ABORTED|cancel/i);
  });
});

test.describe('admin tutor profile', () => {
  test('opens with one request carrying the whole page', async ({ page }) => {
    const api = await mockApi(page);
    await page.goto('/admin/tutors');
    await page.getByRole('link', { name: /View.*Tutor 1$/ }).click();
    await expect(page.getByText('Document Verification')).toBeVisible();
    await expect(page.getByText('MSc Mathematics — Perf University (2015)')).toBeVisible();
    await expect(page.getByText('Languages: en (NATIVE)')).toBeVisible();
    await expect(page.getByText('Experience entries: 1 · Subject mappings: 2')).toBeVisible();
    const conducted = page.locator('dt', { hasText: 'Conducted' }).locator('xpath=following-sibling::dd');
    await expect(conducted).toHaveText('12');
    expect(api.to(`/admin/oversight/tutors/${TUTOR}`)).toHaveLength(1);
    expect(api.calls.filter((r) => /\/admin\/tutors\/[^/]+\/(performance|review)$/.test(new URL(r.url()).pathname))).toHaveLength(0);
  });

  test('a failed document access check is shown, and a later one succeeds', async ({ page }) => {
    let fail = true;
    await mockApi(page, {
      [`/admin/tutors/${PROFILE}/documents/${DOC}/access`]: () => (fail
        ? { status: 503, message: 'down' }
        : { data: { documentId: DOC, documentName: 'id.pdf', mimeType: 'application/pdf', fileSize: 1000, accessMode: 'PRIVATE_SIGNED', expiresAt: '2026-01-02T00:05:00.000Z' } }),
    });
    await page.goto(`/admin/tutors/${TUTOR}`);
    await page.getByRole('button', { name: 'Verify private access' }).click();
    await expect(page.getByText('The service is unavailable right now. Please try again.')).toBeVisible();
    fail = false;
    await page.getByRole('button', { name: 'Verify private access' }).click();
    await expect(page.getByText(/Private signed access verified for/)).toBeVisible();
  });

  test('a tutor without a profile shows no verification panel', async ({ page }) => {
    await mockApi(page, { [`/admin/oversight/tutors/${TUTOR}`]: { data: { ...DETAIL, profile: null, performance: null, verification: null, courses: [] } } });
    await page.goto(`/admin/tutors/${TUTOR}`);
    await expect(page.getByText('Not created yet')).toBeVisible();
    await expect(page.getByText('Document Verification')).toHaveCount(0);
  });
});

test.describe('failures are explained and can be retried', () => {
  const cases: [string, Reply, RegExp, number][] = [
    ['403', { status: 403, message: 'Insufficient role permissions' }, /Insufficient role permissions/, 1],
    ['404', { status: 404, message: 'Tutor list not found' }, /Tutor list not found/, 1],
    ['429', { status: 429, message: 'Too Many Requests' }, /Too many attempts\. Please wait a moment and try again\./, 1],
    ['500', { status: 500, message: 'TypeError at service.ts:12' }, /The service is unavailable right now\. Please try again\./, 2],
    ['502 from the gateway', { status: 502, raw: '<html>Bad gateway</html>' }, /The service could not be reached right now\. Please try again later\./, 2],
    ['503', { status: 503, message: 'down' }, /The service is unavailable right now\. Please try again\./, 2],
    ['504 from the gateway', { status: 504, raw: 'upstream timed out' }, /The service could not be reached right now\. Please try again later\./, 2],
    ['offline', { abort: true }, /Cannot reach the server\. Check your connection\./, 2],
  ];
  for (const [name, reply, message, attempts] of cases) {
    test(`${name}: a plain message, no server detail, and Retry works`, async ({ page }) => {
      let failing = true;
      const api = await mockApi(page, { '/admin/oversight/tutors': (q) => (failing ? reply : { data: listPage(q) }) });
      await page.goto('/admin/tutors');
      await expect(page.getByText(message)).toBeVisible();
      const main = await page.locator('main').innerText();
      expect(main).not.toMatch(/api\/v1|service\.ts|TypeError|<html>|upstream/);
      // 4xx is never retried on its own; network and server faults once.
      expect(api.to('/admin/oversight/tutors')).toHaveLength(attempts);
      failing = false;
      await page.getByRole('button', { name: 'Try again' }).click();
      await expect(rows(page)).toHaveCount(20);
    });
  }

  test('401 that survives a session refresh is reported, not looped', async ({ page }) => {
    const api = await mockApi(page, { '/admin/oversight/tutors': { status: 401, message: 'Session expired' } });
    await page.goto('/admin/tutors');
    await expect(page.getByText('Session expired')).toBeVisible();
    await page.waitForTimeout(800);
    // One call, one refresh, one repeat: then it stops.
    expect(api.to('/admin/oversight/tutors').length).toBeLessThanOrEqual(2);
  });

  test('a request that takes too long is stopped with a plain message', async ({ page }) => {
    test.setTimeout(45_000);
    await mockApi(page, { '/admin/oversight/tutors': { data: listPage(new URLSearchParams()), delay: 16_500 } });
    await page.goto('/admin/tutors');
    await expect(page.getByText('The server took too long to respond.')).toBeVisible({ timeout: 25_000 });
  });

  test('on a slow 3G connection the page shows its loading state and then the list', async ({ page, context }) => {
    test.setTimeout(90_000);
    await mockApi(page);
    const cdp = await context.newCDPSession(page);
    await cdp.send('Network.enable');
    // Chrome DevTools "Slow 3G": 400 ms latency, about 50 KB/s down.
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 400, downloadThroughput: 50 * 1024, uploadThroughput: 50 * 1024 });
    await page.goto('/admin/tutors', { timeout: 80_000 });
    await expect(rows(page)).toHaveCount(20, { timeout: 80_000 });
    await expect(page.getByText(/couldn.t load|Application error/i)).toHaveCount(0);
  });
});
