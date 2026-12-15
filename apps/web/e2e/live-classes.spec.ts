import { expect, test, type Page } from '@playwright/test';

// EDU-WEB-030. Live classes are announced, not offered. The API is mocked; the page itself asks it for nothing.
const PORTALS = [
  ['student', 'STUDENT', '/student/classes'],
  ['tutor', 'TUTOR', '/tutor/classes'],
  // Parents have a real schedule page since EDU-WEB-036.
  ['admin', 'SUPER_ADMIN', '/admin/classes'],
] as const;

async function open(page: Page, role: string, path: string) {
  const calls: string[] = [];
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => localStorage.setItem('edu.session', '1'));
  await page.route('**/api/v1/**', (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '');
    calls.push(path);
    const data = path === '/identity/refresh'
      ? { accessToken: 't', expiresInSeconds: 900, user: { id: 'u1', email: 'x@example.test', mobileNumber: null, accountStatus: 'ACTIVE', roles: [role] } }
      : { unreadCount: 0, notifications: [] };
    return route.fulfill({ json: { data, meta: {}, error: null } });
  });
  await page.goto(path);
  return { calls, errors };
}

for (const [portal, role, classes] of PORTALS) {
  for (const [device, width, height] of [['desktop', 1440, 900], ['mobile', 390, 844]] as const) {
    test(`${portal} ${device}: announces live classes and offers nothing that is not built`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      const { calls, errors } = await open(page, role, `/${portal}/live-classes`);
      const main = page.getByRole('main');
      await expect(main.getByRole('heading', { name: 'Live Classes Are Coming Soon' })).toBeVisible();
      await expect(main).toContainText('This feature is planned for a future release. We’re working to bring interactive online classes to the platform.');
      await expect(page).toHaveURL(`/${portal}/live-classes`);
      await expect(main.getByRole('button')).toHaveCount(0);
      await expect(main.getByRole('link', { name: /join|book|create|schedule a|meeting/i })).toHaveCount(0);
      await expect(main.locator('a[href^="http"]')).toHaveCount(0);
      await expect(main.getByRole('link')).toHaveAttribute('href', classes);
      expect(calls.filter((c) => /classes|sessions/.test(c))).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

      if (width < 768) await page.getByRole('button', { name: 'Open menu' }).click();
      await expect(page.getByRole('link', { name: 'Live Classes Coming soon', exact: true }).filter({ visible: true })).toHaveAttribute('aria-current', 'page');
      if (width < 768) await page.getByRole('dialog', { name: 'Navigation' }).getByRole('button', { name: 'Close menu' }).last().click();
      await page.screenshot({ path: `../../docs/frontend/screenshots/edu-web-030-${portal}-${device}.png` });
      expect(errors).toEqual([]);
    });
  }
}
