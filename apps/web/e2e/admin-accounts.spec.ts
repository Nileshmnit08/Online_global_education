import { expect, test, type Page } from '@playwright/test';

// EDU-WEB-027. The API is mocked: these tests cover what the Users tab shows and sends.
type Reply = { status?: number; data?: unknown; message?: string };
type Hit = { method: string; path: string; search: string; body: any };

const row = (id: string, firstName: string, roles: string[], accountStatus = 'ACTIVE') => ({
  id, firstName, lastName: 'Rao', email: `${firstName.toLowerCase()}@example.test`, mobileNumber: null, roles, accountStatus,
  createdAt: '2026-05-01T10:00:00Z', lastLoginAt: null,
});
const ASHA = row('u-asha', 'Asha', ['STUDENT']);
const BOSS = row('u-boss', 'Boss', ['SUPER_ADMIN']);
const detail = (a: typeof ASHA, over: object = {}) => ({ ...a, activeSessions: 1, invitationPending: false, linkExpiresAt: null, ...over });

async function open(page: Page, role: string, over: Record<string, Reply> = {}) {
  const hits: Hit[] = [];
  const data: Record<string, unknown> = {
    '/users/me/profile': { profile: { firstName: 'Admin' } },
    '/students/me/notifications': { unreadCount: 0, notifications: [] },
    '/admin/users': [ASHA, BOSS],
    '/admin/users/u-asha': detail(ASHA),
    '/admin/users/u-boss': detail(BOSS),
    '/admin/users/u-asha/audit-logs': [],
    '/admin/users/u-boss/audit-logs': [],
  };
  await page.addInitScript(() => localStorage.setItem('edu.session', '1'));
  await page.route('**/api/v1/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname.replace('/api/v1', '');
    hits.push({ method: req.method(), path, search: url.search, body: req.postData() ? JSON.parse(req.postData()!) : undefined });
    let reply: Reply = over[`${req.method()} ${path}`] ?? (req.method() === 'GET' && path in data ? { data: data[path] } : { status: 404, message: 'Not mocked' });
    if (path === '/identity/refresh') reply = { data: { accessToken: 't', expiresInSeconds: 900, user: { id: 'me', email: 'me@example.test', mobileNumber: null, accountStatus: 'ACTIVE', roles: [role] } } };
    const status = reply.status ?? 200;
    await route.fulfill({ status, json: status < 400 ? { data: reply.data, meta: {}, error: null } : { data: null, error: { code: 'X', message: reply.message ?? 'Failed' } } });
  });
  await page.goto('/admin/users');
  return hits;
}
const main = (page: Page) => page.getByRole('main');
const view = (page: Page, name: string) => main(page).getByRole('button', { name: `View ${name} Rao` });

test('lists accounts and asks the server to filter and group them', async ({ page }) => {
  const hits = await open(page, 'SUPER_ADMIN');
  await expect(main(page)).toContainText('asha@example.test');
  await expect(main(page)).toContainText('Super Admin');
  await main(page).getByRole('button', { name: 'Pending invitations' }).click();
  await main(page).getByLabel('Role', { exact: true }).selectOption('TUTOR');
  await main(page).getByLabel('Search by name, email or phone').fill('asha');
  await expect.poll(() => hits.filter((h) => h.path === '/admin/users').at(-1)!.search).toMatch(/group=pending/);
  await expect.poll(() => hits.filter((h) => h.path === '/admin/users').at(-1)!.search).toMatch(/query=asha/);
  expect(hits.filter((h) => h.path === '/admin/users').at(-1)!.search).toMatch(/role=TUTOR/);
});

test('an empty list and a failed list look different', async ({ page }) => {
  await open(page, 'SUPER_ADMIN', { 'GET /admin/users': { data: [] } });
  await expect(main(page)).toContainText('No accounts match');
  await open(page, 'SUPER_ADMIN', { 'GET /admin/users': { status: 500, message: 'Database is unavailable' } });
  // A server error is shown in plain words, never with the server's internal message.
  await expect(main(page)).toContainText('Could not load this');
  await expect(main(page)).not.toContainText('Database is unavailable');
  await expect(main(page)).not.toContainText('No accounts match');
});

test('creating a user sends no password and does not claim an unsent email', async ({ page }) => {
  const hits = await open(page, 'SUPER_ADMIN', { 'POST /admin/users': { status: 201, data: { delivery: 'NOT_CONFIGURED' } } });
  await main(page).getByRole('button', { name: 'Create user' }).click();
  const form = main(page).getByRole('form', { name: 'Create user' });
  await expect(form.getByLabel(/password/i)).toHaveCount(0);
  await form.getByLabel('First name').fill('New');
  await form.getByLabel('Email address').fill('new@example.test');
  await form.getByLabel('Role of the new account').selectOption('TUTOR');
  await form.getByRole('button', { name: 'Create and invite' }).click();
  await expect(main(page)).toContainText('no invitation email was sent');
  expect(hits.find((h) => h.method === 'POST' && h.path === '/admin/users')!.body).toEqual({ firstName: 'New', email: 'new@example.test', role: 'TUTOR' });
});

test('a refusal from the server is shown and the form is kept', async ({ page }) => {
  await open(page, 'SUPER_ADMIN', { 'POST /admin/users': { status: 409, message: 'An account with this email already exists' } });
  await main(page).getByRole('button', { name: 'Create user' }).click();
  const form = main(page).getByRole('form', { name: 'Create user' });
  await form.getByLabel('First name').fill('New');
  await form.getByLabel('Email address').fill('asha@example.test');
  await form.getByRole('button', { name: 'Create and invite' }).click();
  await expect(form).toContainText('An account with this email already exists');
  await expect(form.getByLabel('First name')).toHaveValue('New');
});

test('deactivating needs a reason and a confirmation', async ({ page }) => {
  const hits = await open(page, 'SUPER_ADMIN', { 'PATCH /admin/users/u-asha/status': { data: { updated: true } } });
  await view(page, 'Asha').click();
  await expect(main(page).getByRole('button', { name: 'Deactivate account' })).toHaveCount(0);
  await main(page).getByLabel('Reason for deactivating').fill('Left the course');
  await main(page).getByRole('button', { name: 'Deactivate account' }).click();
  expect(hits.some((h) => h.method === 'PATCH')).toBe(false);
  await main(page).getByRole('button', { name: 'Yes, deactivate account' }).click();
  await expect(main(page)).toContainText('Account deactivated.');
  expect(hits.find((h) => h.method === 'PATCH')!.body).toEqual({ status: 'SUSPENDED', reason: 'Left the course' });
});

test('a platform admin is offered no administrator roles and nothing on a super admin', async ({ page }) => {
  await open(page, 'PLATFORM_ADMIN');
  await view(page, 'Asha').click();
  await expect(main(page).getByLabel('Change role to').locator('option')).toHaveText(['Tutor', 'Student', 'Parent']);
  await main(page).getByRole('button', { name: 'Back to all users' }).click();
  await view(page, 'Boss').click();
  await expect(main(page)).toContainText('Only a super administrator can manage this account.');
  await expect(main(page).getByRole('button', { name: /Reset password|Deactivate|Change role/ })).toHaveCount(0);
});

test('the other tabs of the page are still there', async ({ page }) => {
  await open(page, 'SUPER_ADMIN');
  for (const tab of ['Users', 'Tutor verification', 'Services', 'Publications', 'Reviews', 'Leave', 'Message reports']) {
    await expect(main(page).getByRole('tab', { name: tab, exact: true })).toBeVisible();
  }
});

test('fits a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, 'SUPER_ADMIN');
  await expect(main(page)).toContainText('asha@example.test');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});
