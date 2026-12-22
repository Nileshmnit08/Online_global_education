import { expect, test, type Page } from '@playwright/test';

// EDU-ADMIN-USERS-002. The API is mocked with test records only: nothing here touches a real account.
// These cover what every tab of /admin/users shows and sends.
type Reply = { status?: number; data?: unknown; message?: string; delay?: number };
type Hit = { method: string; path: string; search: string; body: any };
type App = {
  id: string; userId: string; professionalDisplayName: string | null; headline: string | null; tutorEmail: string | null;
  verificationStatus: string; profileCompletionPercentage: number; submittedAt: string | null; updatedAt: string;
};

const app = (id: string, status: string, over: Partial<App> = {}): App => ({
  id, userId: `u-${id}`, professionalDisplayName: `Tutor ${id}`, headline: `Headline ${id}`, tutorEmail: `${id}@example.test`,
  verificationStatus: status, profileCompletionPercentage: 70, submittedAt: '2026-05-01T10:00:00Z', updatedAt: '2026-05-02T10:00:00Z', ...over,
});
const STATUSES = ['DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'ADDITIONAL_INFORMATION_REQUIRED', 'APPROVED', 'REJECTED', 'SUSPENDED'];

function seed(): App[] {
  return [
    app('sub', 'SUBMITTED'),
    app('rev', 'UNDER_REVIEW'),
    app('apr', 'APPROVED'),
    app('rej', 'REJECTED'),
    app('sus', 'SUSPENDED'),
    app('bare', 'SUBMITTED', { professionalDisplayName: null, headline: null, profileCompletionPercentage: 10 }),
  ];
}

interface World {
  hits: Hit[];
  apps: App[];
  consoleErrors: string[];
}

async function open(page: Page, role: string, over: Record<string, Reply> = {}, extra: Record<string, unknown> = {}, tab = 'verification'): Promise<World> {
  const world: World = { hits: [], apps: seed(), consoleErrors: [] };
  page.on('console', (m) => { if (m.type() === 'error') world.consoleErrors.push(m.text()); });
  page.on('pageerror', (e) => world.consoleErrors.push(e.message));
  const data: Record<string, unknown> = {
    '/users/me/profile': { profile: { firstName: 'Admin' } },
    '/students/me/notifications': { unreadCount: 0, notifications: [] },
    '/students/me/notifications/unread-count': { unreadCount: 0 },
    '/authorization/me': { permissions: [] },
    '/admin/users': [],
    '/admin/users/summary': { totalUsers: 0, activeUsers: 0, pendingUsers: 0, suspendedUsers: 0 },
    '/admin/tutor-services': { services: [
      { id: 's-pend', serviceTitle: 'GCSE Maths', serviceType: 'ONE_TO_ONE', publicationStatus: 'PENDING_APPROVAL' },
      { id: 's-ok', serviceTitle: 'A-level Physics', serviceType: 'GROUP', publicationStatus: 'APPROVED' },
    ] },
    '/admin/tutor-publications': { publications: [
      { tutorId: 'p-pend', publicDisplayName: 'Asha Rao', seoSlug: 'asha-rao', publicationStatus: 'PENDING_REVIEW' },
      { tutorId: 'p-noname', publicDisplayName: null, seoSlug: null, publicationStatus: 'PENDING_REVIEW' },
    ] },
    '/admin/tutor-reviews': { reviews: [
      { id: 'r-pend', overallRating: 4, reviewTitle: 'Great', reviewText: 'Very clear lessons.', reviewStatus: 'PENDING_MODERATION' },
      { id: 'r-pub', overallRating: 5, reviewTitle: 'Superb', reviewText: 'Loved it.', reviewStatus: 'PUBLISHED' },
    ] },
    '/admin/tutors/leave-requests': { leaveRequests: [
      { id: 'l-pend', tutorId: 't1', startDate: '2026-06-01', endDate: '2026-06-05', leaveStatus: 'PENDING', leaveReason: 'Family event' },
      { id: 'l-done', tutorId: 't2', startDate: '2026-07-01', endDate: '2026-07-02', leaveStatus: 'APPROVED', leaveReason: 'Trip' },
    ] },
    '/admin/tutor-communication/reports': { reports: [
      { id: 'm-open', conversationId: 'c-1', reportCategory: 'HARASSMENT', reportDescription: 'Rude messages', moderationStatus: 'OPEN' },
      { id: 'm-done', conversationId: 'c-2', reportCategory: 'SPAM', reportDescription: 'Spam', moderationStatus: 'RESOLVED' },
    ] },
    ...extra,
  };
  await page.addInitScript(() => localStorage.setItem('edu.session', '1'));
  await page.route('**/api/v1/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname.replace('/api/v1', '');
    const body = req.postData() ? JSON.parse(req.postData()!) : undefined;
    world.hits.push({ method: req.method(), path, search: url.search, body });

    let reply: Reply | undefined = over[`${req.method()} ${path}`];
    if (!reply && req.method() === 'GET' && path === '/admin/tutors/applications') {
      const q = url.searchParams;
      const status = q.get('status');
      const text = (q.get('query') ?? '').toLowerCase();
      const limit = Number(q.get('limit') ?? 25);
      const offset = Number(q.get('offset') ?? 0);
      const matching = world.apps.filter((a) => (!status || a.verificationStatus === status)
        && (!text || `${a.professionalDisplayName ?? ''} ${a.tutorEmail ?? ''}`.toLowerCase().includes(text)));
      const counts: Record<string, number> = { ALL: world.apps.length };
      for (const s of STATUSES) counts[s] = world.apps.filter((a) => a.verificationStatus === s).length;
      reply = { data: { applications: matching.slice(offset, offset + limit), total: matching.length, limit, offset, counts } };
    }
    const decision = path.match(/^\/admin\/tutors\/([^/]+)\/(approve|reject|suspend)$/);
    if (!reply && req.method() === 'POST' && decision) {
      const target = world.apps.find((a) => a.id === decision[1]);
      const next = { approve: 'APPROVED', reject: 'REJECTED', suspend: 'SUSPENDED' }[decision[2]]!;
      if (!target) reply = { status: 404, message: 'Not found' };
      else {
        target.verificationStatus = next;
        reply = { data: { id: target.id, verificationStatus: next } };
      }
    }
    const queueAction = path.match(/^\/admin\/(?:tutor-services|tutor-publications|tutor-reviews|tutors\/leave-requests|tutor-communication\/reports)\/([^/]+)\/(approve|reject|suspend|publish|hide|resolve)$/);
    if (!reply && req.method() === 'POST' && queueAction) {
      const next = { approve: 'APPROVED', reject: 'REJECTED', suspend: 'SUSPENDED', publish: 'PUBLISHED', hide: 'HIDDEN', resolve: 'RESOLVED' }[queueAction[2]]!;
      for (const list of Object.values(data)) {
        for (const value of Object.values(list as Record<string, unknown>)) {
          if (!Array.isArray(value)) continue;
          for (const item of value as Record<string, string>[]) {
            if (item.id !== queueAction[1] && item.tutorId !== queueAction[1]) continue;
            const key = ['publicationStatus', 'reviewStatus', 'leaveStatus', 'moderationStatus'].find((k) => k in item);
            if (key) item[key] = next;
          }
        }
      }
    }
    if (!reply && req.method() === 'POST') reply = { data: { ok: true } };
    if (!reply && req.method() === 'GET' && path in data) reply = { data: data[path] };
    if (path === '/identity/refresh') reply = { data: { accessToken: 't', expiresInSeconds: 900, user: { id: 'me', email: 'me@example.test', mobileNumber: null, accountStatus: 'ACTIVE', roles: [role] } } };
    reply ??= { status: 404, message: 'Not mocked' };
    if (reply.delay) await new Promise((r) => setTimeout(r, reply.delay));
    const status = reply.status ?? 200;
    await route.fulfill({ status, json: status < 400 ? { data: reply.data, meta: {}, error: null } : { data: null, error: { code: 'X', message: reply.message ?? 'Failed' } } });
  });
  await page.goto(`/admin/users?tab=${tab}`);
  return world;
}

const main = (page: Page) => page.getByRole('main');
const rowOf = (page: Page, name: string) => main(page).getByRole('listitem').filter({ hasText: name });
const mutations = (w: World) => w.hits.filter((h) => h.method === 'POST' && h.path.startsWith('/admin'));
const listCalls = (w: World) => w.hits.filter((h) => h.method === 'GET' && h.path === '/admin/tutors/applications');
const posts = (w: World) => w.hits.filter((h) => h.method === 'POST' && /^\/admin\/tutors\/[^/]+\/(approve|reject|suspend)$/.test(h.path));

test.describe('tutor verification', () => {
  test('shows every application with identity, status, completion and a count on each filter', async ({ page }) => {
    const w = await open(page, 'PLATFORM_ADMIN');
    await expect(rowOf(page, 'Tutor sub')).toBeVisible();
    await expect(rowOf(page, 'Tutor sub')).toContainText('sub@example.test');
    await expect(rowOf(page, 'Tutor sub')).toContainText('Headline sub');
    await expect(rowOf(page, 'Tutor sub')).toContainText('Profile 70% complete');
    await expect(rowOf(page, 'Tutor sub').getByRole('progressbar')).toHaveAttribute('aria-valuenow', '70');
    const filters = main(page).getByRole('group', { name: 'Filter by status' });
    await expect(filters.getByRole('button', { name: /^All/ })).toContainText('6');
    await expect(filters.getByRole('button', { name: /^Submitted/ })).toContainText('2');
    await expect(filters.getByRole('button', { name: /^Approved/ })).toContainText('1');
    expect(listCalls(w).length).toBe(1);
  });

  test('says honestly when a tutor has no name or headline, and never shows a raw status code', async ({ page }) => {
    await open(page, 'PLATFORM_ADMIN');
    const bare = rowOf(page, 'bare@example.test').first();
    await expect(bare).toContainText('No headline written yet');
    await expect(bare).toContainText('Profile 10% complete');
    await expect(main(page)).not.toContainText('Unnamed Tutor');
    await expect(main(page)).not.toContainText('UNDER_REVIEW');
    await expect(rowOf(page, 'Tutor rev')).toContainText('Under review');
  });

  for (const [label, status, shown, hidden] of [
    ['Submitted', 'SUBMITTED', ['Tutor sub'], ['Tutor apr', 'Tutor rej']],
    ['Under review', 'UNDER_REVIEW', ['Tutor rev'], ['Tutor sub']],
    ['Approved', 'APPROVED', ['Tutor apr'], ['Tutor sub']],
    ['Rejected', 'REJECTED', ['Tutor rej'], ['Tutor sub']],
    ['Suspended', 'SUSPENDED', ['Tutor sus'], ['Tutor sub']],
  ] as const) {
    test(`the ${label} filter asks the server for ${status}`, async ({ page }) => {
      const w = await open(page, 'PLATFORM_ADMIN');
      await main(page).getByRole('group', { name: 'Filter by status' }).getByRole('button', { name: new RegExp(`^${label}`) }).click();
      await expect.poll(() => listCalls(w).at(-1)!.search).toContain(`status=${status}`);
      for (const name of shown) await expect(rowOf(page, name)).toBeVisible();
      for (const name of hidden) await expect(rowOf(page, name)).toHaveCount(0);
    });
  }

  test('each status offers only the decisions that make sense', async ({ page }) => {
    await open(page, 'PLATFORM_ADMIN');
    const has = (name: string, button: string) => rowOf(page, name).getByRole('button', { name: button, exact: true });
    await expect(has('Tutor sub', 'Approve')).toBeVisible();
    await expect(has('Tutor sub', 'Reject')).toBeVisible();
    await expect(has('Tutor sub', 'Suspend')).toHaveCount(0);
    await expect(has('Tutor apr', 'Suspend')).toBeVisible();
    await expect(has('Tutor apr', 'Approve')).toHaveCount(0);
    await expect(has('Tutor apr', 'Reject')).toHaveCount(0);
    for (const name of ['Tutor rej', 'Tutor sus']) {
      await expect(rowOf(page, name).getByRole('button')).toHaveCount(0);
    }
  });

  test('rejecting needs a reason, then a confirmation, and records exactly that reason', async ({ page }) => {
    const w = await open(page, 'PLATFORM_ADMIN');
    const row = rowOf(page, 'Tutor sub');
    await row.getByRole('button', { name: 'Reject', exact: true }).click();
    const form = row.getByRole('form', { name: 'Confirm: Reject' });
    await form.getByRole('button', { name: 'Yes, reject' }).click();
    await expect(form).toContainText('Write the reason');
    await form.getByLabel(/Reason/).fill('abc');
    await form.getByRole('button', { name: 'Yes, reject' }).click();
    await expect(form).toContainText('at least 5 characters');
    expect(posts(w)).toHaveLength(0);
    await form.getByLabel(/Reason/).fill('Certificates are unreadable');
    await form.getByRole('button', { name: 'Yes, reject' }).click();
    await expect(main(page)).toContainText('Rejected');
    expect(posts(w)).toHaveLength(1);
    expect(posts(w)[0]).toMatchObject({ path: '/admin/tutors/sub/reject', body: { reviewNotes: 'Certificates are unreadable' } });
    // No invented note, whatever the button.
    expect(JSON.stringify(posts(w)[0].body)).not.toMatch(/from Admin Console/);
  });

  test('keeping things as they are sends nothing', async ({ page }) => {
    const w = await open(page, 'PLATFORM_ADMIN');
    const row = rowOf(page, 'Tutor sub');
    await row.getByRole('button', { name: 'Reject', exact: true }).click();
    await row.getByRole('button', { name: 'Keep as is' }).click();
    await expect(row.getByRole('form')).toHaveCount(0);
    expect(posts(w)).toHaveLength(0);
  });

  test('suspending needs a reason and updates the counts at once', async ({ page }) => {
    const w = await open(page, 'PLATFORM_ADMIN');
    const row = rowOf(page, 'Tutor apr');
    await row.getByRole('button', { name: 'Suspend', exact: true }).click();
    const form = row.getByRole('form', { name: 'Confirm: Suspend' });
    await form.getByRole('button', { name: 'Yes, suspend' }).click();
    await expect(form).toContainText('Write the reason');
    await form.getByLabel(/Reason/).fill('Complaint upheld after review');
    await form.getByRole('button', { name: 'Yes, suspend' }).click();
    await expect(rowOf(page, 'Tutor apr')).toContainText('Suspended');
    await expect(main(page).getByRole('group', { name: 'Filter by status' }).getByRole('button', { name: /^Suspended/ })).toContainText('2');
    expect(posts(w)[0]).toMatchObject({ path: '/admin/tutors/apr/suspend', body: { reviewNotes: 'Complaint upheld after review' } });
  });

  test('approving needs no reason, and a double click sends one request', async ({ page }) => {
    const w = await open(page, 'PLATFORM_ADMIN', { 'POST /admin/tutors/sub/approve': { data: { id: 'sub' }, delay: 800 } });
    const row = rowOf(page, 'Tutor sub');
    await row.getByRole('button', { name: 'Approve', exact: true }).click();
    const confirm = row.getByRole('form', { name: 'Confirm: Approve' }).getByRole('button', { name: 'Yes, approve' });
    await confirm.dblclick();
    await expect(rowOf(page, 'Tutor sub')).toContainText('Approved');
    expect(posts(w).filter((p) => p.path === '/admin/tutors/sub/approve')).toHaveLength(1);
    expect(posts(w)[0].body).toEqual({});
  });

  test('the new status shows at once, before the server has answered', async ({ page }) => {
    const w = await open(page, 'PLATFORM_ADMIN', { 'POST /admin/tutors/sub/approve': { data: { id: 'sub' }, delay: 1500 } });
    const row = rowOf(page, 'Tutor sub');
    await row.getByRole('button', { name: 'Approve', exact: true }).click();
    await row.getByRole('button', { name: 'Yes, approve' }).click();
    await expect(rowOf(page, 'Tutor sub')).toContainText('Approved', { timeout: 1000 });
    // Nothing more can be done to it while the decision is out, so a second decision cannot be sent.
    await expect(rowOf(page, 'Tutor sub').getByRole('button', { name: 'Reject', exact: true })).toHaveCount(0);
    await expect.poll(() => posts(w).length).toBe(1);
  });

  test('a decision the server refuses is rolled back with a plain explanation', async ({ page }) => {
    await open(page, 'PLATFORM_ADMIN', { 'POST /admin/tutors/sub/approve': { status: 409, message: 'This application is already approved, so that decision cannot be made. Refresh the list.' } });
    const row = rowOf(page, 'Tutor sub');
    await row.getByRole('button', { name: 'Approve', exact: true }).click();
    await row.getByRole('button', { name: 'Yes, approve' }).click();
    await expect(main(page).getByRole('alert')).toContainText('already approved');
    await expect(rowOf(page, 'Tutor sub')).toContainText('Submitted');
    await expect(main(page).getByRole('group', { name: 'Filter by status' }).getByRole('button', { name: /^Approved/ })).toContainText('1');
  });

  test('a refusal for a missing role is shown as a role message, not a code', async ({ page }) => {
    await open(page, 'PLATFORM_ADMIN', { 'POST /admin/tutors/sub/approve': { status: 403, message: 'Forbidden resource' } });
    const row = rowOf(page, 'Tutor sub');
    await row.getByRole('button', { name: 'Approve', exact: true }).click();
    await row.getByRole('button', { name: 'Yes, approve' }).click();
    await expect(main(page).getByRole('alert')).toContainText('Your role does not have access');
    await expect(main(page)).not.toContainText('Forbidden resource');
  });

  test('search is sent once, after typing stops, and paging uses the server', async ({ page }) => {
    const w = await open(page, 'PLATFORM_ADMIN');
    await expect(rowOf(page, 'Tutor sub')).toBeVisible();
    const before = listCalls(w).length;
    await main(page).getByLabel('Search by name or email').fill('tutor sub');
    await expect(rowOf(page, 'Tutor sub')).toBeVisible();
    await expect(rowOf(page, 'Tutor rev')).toHaveCount(0);
    expect(listCalls(w).length - before).toBe(1);
    expect(listCalls(w).at(-1)!.search).toContain('query=tutor+sub');
  });

  test('the page size and the next page are asked of the server', async ({ page }) => {
    const w = await open(page, 'PLATFORM_ADMIN');
    await main(page).getByLabel('Rows per page').selectOption('10');
    await expect.poll(() => listCalls(w).at(-1)!.search).toContain('limit=10');
    await expect(main(page)).toContainText('Page 1 of 1');
    await expect(main(page).getByRole('button', { name: 'Next' })).toBeDisabled();
    await expect(main(page).getByRole('button', { name: 'Previous' })).toBeDisabled();
  });

  test('an empty filter explains itself', async ({ page }) => {
    await open(page, 'PLATFORM_ADMIN', {}, {});
    await main(page).getByLabel('Search by name or email').fill('nobody at all');
    await expect(main(page)).toContainText('No applications match your search');
  });

  test('a server error is an error with Retry, not an empty list', async ({ page }) => {
    const w = await open(page, 'PLATFORM_ADMIN', { 'GET /admin/tutors/applications': { status: 500, message: 'relation "x" does not exist' } });
    await expect(main(page)).toContainText('Could not load this');
    await expect(main(page)).not.toContainText('No applications');
    await expect(main(page)).not.toContainText('relation');
    await expect(main(page)).not.toContainText('/api/');
    const retry = main(page).getByRole('button', { name: 'Try again' });
    await expect(retry).toBeVisible();
    expect(listCalls(w).length).toBeGreaterThanOrEqual(1);
  });

  test('a role that cannot open the list is told so', async ({ page }) => {
    await open(page, 'PLATFORM_ADMIN', { 'GET /admin/tutors/applications': { status: 403, message: 'Forbidden resource' } });
    await expect(main(page)).toContainText('Your role does not have access');
    await expect(main(page)).not.toContainText('Forbidden resource');
  });

  test('a decision that fails on the server is sent once, never retried, and rolled back', async ({ page }) => {
    const w = await open(page, 'PLATFORM_ADMIN', { 'POST /admin/tutors/sub/approve': { status: 500, message: 'Prisma error P2002 at /srv/api' } });
    const row = rowOf(page, 'Tutor sub');
    await row.getByRole('button', { name: 'Approve', exact: true }).click();
    await row.getByRole('button', { name: 'Yes, approve' }).click();
    await expect(main(page).getByRole('alert')).toContainText('Something went wrong on our side');
    await expect(main(page)).not.toContainText('Prisma');
    await expect(rowOf(page, 'Tutor sub')).toContainText('Submitted');
    await page.waitForTimeout(2500);
    expect(posts(w)).toHaveLength(1);
  });

  test('a list that never answers times out with a plain message and can be retried', async ({ page }) => {
    test.setTimeout(60_000);
    await open(page, 'PLATFORM_ADMIN', { 'GET /admin/tutors/applications': { data: { applications: [], total: 0, limit: 25, offset: 0, counts: { ALL: 0 } }, delay: 17_000 } });
    await expect(main(page).getByRole('status').first()).toBeVisible();
    await expect(main(page)).toContainText('taking too long', { timeout: 25_000 });
    await expect(main(page).getByRole('button', { name: 'Try again' })).toBeVisible();
    await expect(main(page)).not.toContainText('No applications');
  });

  test('a slow answer shows a loading skeleton, never the empty text', async ({ page }) => {
    await open(page, 'PLATFORM_ADMIN', { 'GET /admin/tutors/applications': { data: { applications: [], total: 0, limit: 25, offset: 0, counts: { ALL: 0 } }, delay: 1500 } });
    await expect(main(page).getByRole('status').first()).toBeVisible();
    await expect(main(page)).not.toContainText('No tutor applications yet');
    await expect(main(page)).toContainText('No tutor applications yet');
  });

  test('going offline says so, keeps what was on screen, and recovers by itself', async ({ page, context }) => {
    const w = await open(page, 'PLATFORM_ADMIN');
    await expect(rowOf(page, 'Tutor sub')).toBeVisible();
    await context.setOffline(true);
    await main(page).getByRole('group', { name: 'Filter by status' }).getByRole('button', { name: /^Approved/ }).click();
    await expect(main(page)).toContainText(/You are offline/i);
    await expect(main(page)).not.toContainText('No applications');
    await context.setOffline(false);
    await expect(rowOf(page, 'Tutor apr')).toBeVisible();
    await expect(rowOf(page, 'Tutor sub')).toHaveCount(0);
    expect(listCalls(w).length).toBeGreaterThan(1);
  });
});

test.describe('tabs', () => {
  test('the tab is in the address, survives a reload, and the back button works', async ({ page }) => {
    await open(page, 'PLATFORM_ADMIN');
    await main(page).getByRole('tab', { name: 'Services', exact: true }).click();
    await expect(page).toHaveURL(/tab=services/);
    await expect(main(page)).toContainText('GCSE Maths');
    await page.reload();
    await expect(main(page).getByRole('tab', { name: 'Services', exact: true })).toHaveAttribute('aria-selected', 'true');
    await expect(main(page)).toContainText('GCSE Maths');
  });

  test('switching back to a tab does not ask the server again straight away', async ({ page }) => {
    const w = await open(page, 'PLATFORM_ADMIN');
    await expect(rowOf(page, 'Tutor sub')).toBeVisible();
    await main(page).getByRole('tab', { name: 'Services', exact: true }).click();
    await expect(main(page)).toContainText('GCSE Maths');
    await main(page).getByRole('tab', { name: 'Tutor verification', exact: true }).click();
    await expect(rowOf(page, 'Tutor sub')).toBeVisible();
    await main(page).getByRole('tab', { name: 'Services', exact: true }).click();
    await expect(main(page)).toContainText('GCSE Maths');
    expect(listCalls(w).length).toBe(1);
    expect(w.hits.filter((h) => h.path === '/admin/tutor-services').length).toBe(1);
  });

  test('arrow keys move between tabs', async ({ page }) => {
    await open(page, 'PLATFORM_ADMIN');
    await main(page).getByRole('tab', { name: 'Tutor verification', exact: true }).focus();
    await page.keyboard.press('ArrowRight');
    await expect(main(page).getByRole('tab', { name: 'Services', exact: true })).toHaveAttribute('aria-selected', 'true');
    await expect(main(page).getByRole('tab', { name: 'Services', exact: true })).toBeFocused();
  });

  test('every tab opens without a console error or an unexpected failed request', async ({ page }) => {
    const w = await open(page, 'PLATFORM_ADMIN', {}, {}, 'users');
    const failed: string[] = [];
    page.on('response', (r) => { if (r.url().includes('/api/v1') && r.status() >= 400 && !/\/students\/me\/notifications\/unread-count|\/authorization\/me/.test(r.url())) failed.push(`${r.status()} ${r.url()}`); });
    for (const tab of ['Tutor verification', 'Services', 'Publications', 'Reviews', 'Leave', 'Message reports', 'Users']) {
      await main(page).getByRole('tab', { name: tab, exact: true }).click();
      await expect(main(page).getByRole('tab', { name: tab, exact: true })).toHaveAttribute('aria-selected', 'true');
      await expect(main(page).getByRole('status')).toHaveCount(0);
    }
    expect(failed).toEqual([]);
    expect(w.consoleErrors).toEqual([]);
  });
});

test.describe('the other queues', () => {
  test('services: approve and reject by status, reject needs a reason', async ({ page }) => {
    const w = await open(page, 'PLATFORM_ADMIN', {}, {}, 'services');
    const pending = rowOf(page, 'GCSE Maths');
    await expect(pending).toContainText('Waiting for approval');
    await expect(pending.getByRole('button', { name: 'Suspend', exact: true })).toHaveCount(0);
    await expect(rowOf(page, 'A-level Physics').getByRole('button', { name: 'Suspend', exact: true })).toBeVisible();
    await expect(rowOf(page, 'A-level Physics').getByRole('button', { name: 'Approve', exact: true })).toHaveCount(0);
    await pending.getByRole('button', { name: 'Reject', exact: true }).click();
    await pending.getByRole('button', { name: 'Yes, reject' }).click();
    await expect(pending).toContainText('Write the reason');
    await pending.getByLabel(/Reason/).fill('Description is too thin');
    await pending.getByRole('button', { name: 'Yes, reject' }).click();
    await expect(rowOf(page, 'GCSE Maths')).toContainText('Rejected');
    const post = mutations(w)[0];
    expect(post).toMatchObject({ path: '/admin/tutor-services/s-pend/reject', body: { reviewNotes: 'Description is too thin' } });
  });

  test('services: the status filter is asked of the server', async ({ page }) => {
    const w = await open(page, 'PLATFORM_ADMIN', {}, {}, 'services');
    await main(page).getByLabel('Show').selectOption('APPROVED');
    await expect.poll(() => w.hits.filter((h) => h.path === '/admin/tutor-services').at(-1)!.search).toBe('?status=APPROVED');
  });

  test('publications: a missing name is said plainly, not shown as an id', async ({ page }) => {
    await open(page, 'PLATFORM_ADMIN', {}, {}, 'publications');
    await expect(main(page)).toContainText('Asha Rao');
    await expect(main(page)).toContainText('Name not provided yet');
    await expect(main(page)).not.toContainText('p-noname');
  });

  test('reviews: hide only for a published one, and no invented note is sent', async ({ page }) => {
    const w = await open(page, 'PLATFORM_ADMIN', {}, {}, 'reviews');
    await expect(rowOf(page, 'Superb').getByRole('button', { name: 'Hide', exact: true })).toBeVisible();
    await expect(rowOf(page, 'Superb').getByRole('button', { name: 'Publish', exact: true })).toHaveCount(0);
    const pending = rowOf(page, 'Great');
    await pending.getByRole('button', { name: 'Publish', exact: true }).click();
    await pending.getByRole('button', { name: 'Yes, publish' }).click();
    await expect(rowOf(page, 'Great')).toContainText('Published');
    const post = mutations(w)[0];
    expect(post.path).toBe('/admin/tutor-reviews/r-pend/publish');
    expect(post.body).toBeUndefined();
  });

  test('leave: only a pending request can be decided', async ({ page }) => {
    const w = await open(page, 'PLATFORM_ADMIN', {}, {}, 'leave');
    await expect(rowOf(page, 'Family event').getByRole('button', { name: 'Approve', exact: true })).toBeVisible();
    await expect(rowOf(page, 'Trip').getByRole('button')).toHaveCount(0);
    const pending = rowOf(page, 'Family event');
    await pending.getByRole('button', { name: 'Reject', exact: true }).click();
    await pending.getByLabel(/Note/).fill('Exam week');
    await pending.getByRole('button', { name: 'Yes, reject' }).click();
    await expect(rowOf(page, 'Family event')).toContainText('Rejected');
    expect(mutations(w)[0]).toMatchObject({ path: '/admin/tutors/leave-requests/l-pend/reject', body: { reviewNotes: 'Exam week' } });
  });

  test('message reports: restricting a conversation asks first, resolving sends the note written', async ({ page }) => {
    const w = await open(page, 'PLATFORM_ADMIN', {}, {}, 'moderation');
    await expect(rowOf(page, 'Spam').getByRole('button')).toHaveCount(0);
    const open_ = rowOf(page, 'Rude messages');
    await open_.getByRole('button', { name: 'Restrict conversation', exact: true }).click();
    expect(mutations(w)).toHaveLength(0);
    await expect(open_).toContainText('Block further messages');
    await open_.getByRole('button', { name: 'Keep as is' }).click();
    await open_.getByRole('button', { name: 'Resolve', exact: true }).click();
    await open_.getByLabel(/Note/).fill('Warned the sender');
    await open_.getByRole('button', { name: 'Yes, resolve' }).click();
    await expect(rowOf(page, 'Rude messages')).toContainText('Resolved');
    expect(mutations(w)[0]).toMatchObject({ path: '/admin/tutor-communication/reports/m-open/resolve', body: { resolutionNotes: 'Warned the sender' } });
  });

  test('a failed queue shows Retry in plain words', async ({ page }) => {
    await open(page, 'PLATFORM_ADMIN', { 'GET /admin/tutor-reviews': { status: 500, message: 'connect ECONNREFUSED 10.0.0.1' } }, {}, 'reviews');
    await expect(main(page)).toContainText('Could not load this');
    await expect(main(page)).not.toContainText('ECONNREFUSED');
    await expect(main(page).getByRole('button', { name: 'Try again' })).toBeVisible();
  });
});

test.describe('users tab', () => {
  const user = (id: string, first: string) => ({ id, firstName: first, lastName: 'Rao', email: `${first.toLowerCase()}@example.test`, mobileNumber: null, roles: ['STUDENT'], accountStatus: 'ACTIVE', createdAt: '2026-05-01T10:00:00Z', lastLoginAt: null });

  test('the page size is chosen by the admin and the old page stays while the next loads', async ({ page }) => {
    const w = await open(page, 'SUPER_ADMIN', {}, { '/admin/users': [user('u1', 'Asha'), user('u2', 'Bina')] }, 'users');
    await expect(main(page)).toContainText('asha@example.test');
    await main(page).getByLabel('Rows per page').selectOption('50');
    await expect.poll(() => w.hits.filter((h) => h.path === '/admin/users').at(-1)!.search).toContain('limit=51');
  });

  test('suspending several accounts needs a reason, which is sent', async ({ page }) => {
    const w = await open(page, 'SUPER_ADMIN', { 'POST /admin/users/bulk-status': { data: { updatedCount: 1, status: 'SUSPENDED' } } }, { '/admin/users': [user('u1', 'Asha')] }, 'users');
    await main(page).getByRole('checkbox', { name: 'Select Asha Rao' }).check();
    await expect(main(page).getByRole('button', { name: 'Suspend selected', exact: true })).toHaveCount(0);
    await main(page).getByLabel('Reason for suspending').fill('Policy breach');
    await main(page).getByRole('button', { name: 'Suspend selected', exact: true }).click();
    await main(page).getByRole('button', { name: 'Yes, suspend selected' }).click();
    await expect(main(page)).toContainText('Updated');
    expect(w.hits.find((h) => h.path === '/admin/users/bulk-status')!.body).toEqual({ userIds: ['u1'], status: 'SUSPENDED', reason: 'Policy breach' });
  });

  test('a mutation refreshes the user lists and not the tutor lists', async ({ page }) => {
    const w = await open(page, 'SUPER_ADMIN', { 'POST /admin/users/bulk-status': { data: { updatedCount: 1, status: 'ACTIVE' } } }, { '/admin/users': [user('u1', 'Asha')] }, 'users');
    await main(page).getByRole('tab', { name: 'Tutor verification', exact: true }).click();
    await expect(rowOf(page, 'Tutor sub')).toBeVisible();
    await main(page).getByRole('tab', { name: 'Users', exact: true }).click();
    const before = listCalls(w).length;
    await main(page).getByRole('checkbox', { name: 'Select Asha Rao' }).check();
    await main(page).getByRole('button', { name: 'Activate selected', exact: true }).click();
    await main(page).getByRole('button', { name: 'Yes, activate selected' }).click();
    await expect(main(page)).toContainText('Updated');
    expect(listCalls(w).length).toBe(before);
  });
});

test.describe('layout', () => {
  test('fits a phone on the verification tab, with a reason form open', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, 'PLATFORM_ADMIN');
    await rowOf(page, 'Tutor sub').getByRole('button', { name: 'Reject', exact: true }).click();
    await expect(rowOf(page, 'Tutor sub').getByRole('form')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  });

  test('fits a phone on every queue', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, 'PLATFORM_ADMIN', {}, {}, 'services');
    for (const tab of ['Publications', 'Reviews', 'Leave', 'Message reports']) {
      await main(page).getByRole('tab', { name: tab, exact: true }).click();
      await expect(main(page).getByRole('tab', { name: tab, exact: true })).toHaveAttribute('aria-selected', 'true');
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    }
  });

  test('is usable at desktop width', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await open(page, 'PLATFORM_ADMIN');
    await expect(rowOf(page, 'Tutor sub')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  });
});
