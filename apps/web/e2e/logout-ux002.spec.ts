import { expect, test, type Page } from '@playwright/test';

// EDU-PLATFORM-UX-002. Browser checks of sign-out in all four portals against a MOCKED API:
// they prove the front end (immediate local sign-out, single request, redirect, back navigation, stale refresh),
// not server-side revocation. Server behaviour is covered by the API specs and the throwaway-database run.

const PORTALS = ['student', 'tutor', 'parent', 'admin'] as const;
const ROLE = { student: 'STUDENT', tutor: 'TUTOR', parent: 'PARENT', admin: 'SUPER_ADMIN' } as const;
const loginOf = (p: string) => (p === 'admin' ? '/admin/login' : '/login');

interface Server { logouts: number; refreshes: number; logoutAuth: string[]; revoked: boolean }

async function server(page: Page, role: string, opts: { logoutDelayMs?: number; logoutFails?: boolean } = {}): Promise<Server> {
  const s: Server = { logouts: 0, refreshes: 0, logoutAuth: [], revoked: false };
  await page.addInitScript(() => localStorage.setItem('edu.session', '1'));
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '');
    const json = (status: number, data: unknown, message = 'Failed') =>
      route.fulfill({ status, json: status < 400 ? { data, meta: {}, error: null } : { data: null, error: { code: 'X', message } } });
    if (path === '/identity/refresh') {
      s.refreshes += 1;
      // A revoked session cannot be refreshed - that is what the real server does once logout succeeded.
      if (s.revoked) return json(401, null, 'No session');
      return json(200, {
        accessToken: 'test-token', expiresInSeconds: 900,
        user: { id: 'u1', email: 'person@example.test', mobileNumber: null, accountStatus: 'ACTIVE', roles: [role] },
      });
    }
    if (path === '/identity/logout') {
      s.logouts += 1;
      s.logoutAuth.push(route.request().headers()['authorization'] ?? '');
      if (opts.logoutDelayMs) await new Promise((r) => setTimeout(r, opts.logoutDelayMs));
      if (opts.logoutFails) return route.abort('failed');
      s.revoked = true;
      return json(200, {});
    }
    return json(404, null, 'Not mocked');
  });
  return s;
}

for (const portal of PORTALS) {
  test.describe(`${portal} portal sign-out`, () => {
    const start = `/${portal}/dashboard`;
    const logoutButton = (page: Page) => page.getByRole('button', { name: 'Log out' }).first();
    const openMenu = (page: Page) => page.getByRole('button', { name: 'Account menu' }).click();

    test('leaves immediately, even when the server is slow, and sends one revoke request', async ({ page }) => {
      const s = await server(page, ROLE[portal], { logoutDelayMs: 4_000 });
      await page.goto(start);
      await openMenu(page);
      await expect(logoutButton(page)).toBeVisible();
      const t0 = Date.now();
      await logoutButton(page).click();
      await expect(page).toHaveURL(new RegExp(`${loginOf(portal)}$`), { timeout: 2_500 });
      expect(Date.now() - t0).toBeLessThan(2_500); // the server is still holding the request for 4 s
      expect(s.logouts).toBe(1);
      expect(s.logoutAuth[0]).toBe('Bearer test-token');
      await expect(page.getByRole('main')).not.toContainText('person@example.test');
    });

    test('repeated clicks send a single logout', async ({ page }) => {
      const s = await server(page, ROLE[portal], { logoutDelayMs: 1_000 });
      await page.goto(start);
      await openMenu(page);
      await logoutButton(page).dblclick().catch(() => undefined);
      await expect(page).toHaveURL(new RegExp(`${loginOf(portal)}$`));
      await page.waitForTimeout(1_500);
      expect(s.logouts).toBe(1);
    });

    test('back navigation and direct visits do not show the protected page', async ({ page }) => {
      const s = await server(page, ROLE[portal]);
      await page.goto('/about');
      await page.goto(start);
      await openMenu(page);
      await logoutButton(page).click();
      await expect(page).toHaveURL(new RegExp(`${loginOf(portal)}$`));
      await page.waitForFunction(() => localStorage.getItem('edu.session') === null);
      await page.goBack(); // the dashboard entry was replaced by login, so back reaches the public page
      await expect(page).toHaveURL(/\/about$/);
      await page.goForward(); // forward must land on login, never on the dashboard
      await expect(page).toHaveURL(new RegExp(`${loginOf(portal)}(\\?next=.*)?$`));
      await expect(page.getByRole('button', { name: 'Account menu' })).toHaveCount(0);
      await page.goto(start);
      await expect(page).toHaveURL(new RegExp(`${loginOf(portal)}\\?next=`));
      expect(s.revoked).toBe(true);
    });

    test('an unreachable API still ends the local session and shows the login page', async ({ page }) => {
      const s = await server(page, ROLE[portal], { logoutFails: true });
      await page.goto(start);
      await openMenu(page);
      await logoutButton(page).click();
      await expect(page).toHaveURL(new RegExp(`${loginOf(portal)}$`));
      await expect.poll(() => s.logouts, { timeout: 6_000 }).toBeGreaterThanOrEqual(2); // one retry, then it gives up
      expect(s.logouts).toBe(2);
      await expect(page).toHaveURL(new RegExp(`${loginOf(portal)}$`));
    });
  });
}

test('signing out in one tab signs the other tab out too', async ({ browser }) => {
  const context = await browser.newContext();
  const a = await context.newPage();
  const b = await context.newPage();
  const sa = await server(a, 'STUDENT');
  await server(b, 'STUDENT');
  await a.goto('/student/dashboard');
  await b.goto('/student/dashboard');
  await a.getByRole('button', { name: 'Account menu' }).click();
  await a.getByRole('button', { name: 'Log out' }).first().click();
  await expect(a).toHaveURL(/\/login$/);
  await expect(b).toHaveURL(/\/login/, { timeout: 5_000 });
  expect(sa.logouts).toBeGreaterThanOrEqual(1);
  await context.close();
});

test('a refresh racing the logout cannot bring the session back', async ({ page }) => {
  const s = await server(page, 'STUDENT');
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  await page.unroute('**/api/v1/**');
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '');
    const ok = (data: unknown) => route.fulfill({ status: 200, json: { data, meta: {}, error: null } });
    if (path === '/identity/refresh') {
      s.refreshes += 1;
      if (s.refreshes > 1) { await gate; } // the second refresh is held until after sign-out
      return ok({ accessToken: 'late-token', expiresInSeconds: 900, user: { id: 'u1', email: 'person@example.test', mobileNumber: null, accountStatus: 'ACTIVE', roles: ['STUDENT'] } });
    }
    if (path === '/identity/logout') { s.logouts += 1; return ok({}); }
    return route.fulfill({ status: 404, json: { data: null, error: { code: 'X', message: 'Not mocked' } } });
  });
  await page.goto('/student/dashboard');
  await page.getByRole('button', { name: 'Account menu' }).click();
  await page.getByRole('button', { name: 'Log out' }).first().click();
  await expect(page).toHaveURL(/\/login$/);
  release();
  await page.waitForTimeout(800);
  await expect(page).toHaveURL(/\/login$/);
  expect(await page.evaluate(() => localStorage.getItem('edu.session'))).toBeNull();
});
