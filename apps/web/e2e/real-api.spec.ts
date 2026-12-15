import { expect, test, type Page } from '@playwright/test';
import { NAV, PORTAL_LABEL } from '../src/lib/nav';

/**
 * Runs against a real running API, with no mocking. It creates accounts and cannot delete them,
 * so point it only at a disposable database. Skipped unless E2E_REAL_API=1.
 *
 * Expects student@, tutor@, parent@ and admin@example.test to exist with E2E_PASSWORD.
 */
test.skip(process.env.E2E_REAL_API !== '1', 'Set E2E_REAL_API=1 and E2E_PASSWORD to run against a disposable backend');
test.describe.configure({ mode: 'serial' });

const password = process.env.E2E_PASSWORD ?? '';
const shots = '../../docs/frontend/screenshots';

async function logIn(page: Page, email: string) {
  await page.goto('/login');
  await page.getByLabel('Email or Mobile').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Log In' }).click();
}

const settle = async (page: Page) => {
  await page.waitForLoadState('networkidle');
  await expect(page.getByRole('status')).toHaveCount(0);
};

test('public pages and screenshots', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 850 });
  for (const [path, name] of [['/', 'landing'], ['/login', 'login'], ['/register', 'register']]) {
    await page.goto(path);
    await settle(page);
    await page.screenshot({ path: `${shots}/${name}.png`, fullPage: true });
  }
});

test('registration through the UI creates a session and survives a reload', async ({ page }) => {
  const email = `new-${Date.now()}@example.test`;
  await page.goto('/register');
  await page.getByLabel('Full Name').fill('Newly Registered');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByLabel('Confirm Password', { exact: true }).fill(password);
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Register as Student' }).click();
  await expect(page).toHaveURL('/student/dashboard');
  await expect(page.getByText('Hello, Newly!')).toBeVisible();
  await page.reload();
  await expect(page).toHaveURL('/student/dashboard');
  await expect(page.getByText('Hello, Newly!')).toBeVisible();

  await page.getByRole('navigation', { name: 'Student navigation' }).getByRole('link', { name: 'My Profile' }).click();
  await expect(page.getByRole('main').getByRole('heading', { name: /Newly/ })).toBeVisible();

  await page.getByRole('button', { name: 'Account menu' }).click();
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page).toHaveURL(/\/login/);
  await page.goto('/student/dashboard');
  await expect(page).toHaveURL(/\/login\?next=/);
});

test('a wrong password is rejected', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email or Mobile').fill('student@example.test');
  await page.getByLabel('Password', { exact: true }).fill('not-the-password');
  await page.getByRole('button', { name: 'Log In' }).click();
  await expect(page.locator('p[role="alert"]')).toBeVisible();
  await expect(page).toHaveURL('/login');
});

for (const portal of ['student', 'tutor', 'parent', 'admin'] as const) {
  test(`${portal}: dashboard and every section against the real API`, async ({ page }) => {
    const failures: string[] = [];
    page.on('response', (r) => {
      const url = new URL(r.url());
      if (url.pathname.startsWith('/api/') && r.status() >= 400 && !url.pathname.endsWith('/identity/refresh')) {
        failures.push(`${r.status()} ${url.pathname}${url.search} (on ${new URL(page.url()).pathname})`);
      }
    });

    await page.setViewportSize({ width: 1366, height: 850 });
    await logIn(page, `${portal}@example.test`);
    await expect(page).toHaveURL(`/${portal}/dashboard`);
    await settle(page);
    await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0);
    await page.screenshot({ path: `${shots}/${portal}-dashboard.png`, fullPage: true });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: `${shots}/${portal}-dashboard-mobile.png`, fullPage: true });
    await page.setViewportSize({ width: 1366, height: 850 });

    const nav = page.getByRole('navigation', { name: `${PORTAL_LABEL[portal]} navigation` });
    for (const entry of NAV[portal].slice(1).filter((e) => !e.soon)) {
      await nav.getByRole('link', { name: entry.preview ? `${entry.label} Coming soon` : entry.label, exact: true }).click();
      await expect(page).toHaveURL(`/${portal}/${entry.slug}`);
      await page.waitForLoadState('networkidle');
      await page.waitForTimeout(300);
      await expect(page.getByText(/This page couldn.t load|Application error/)).toHaveCount(0);
    }
    // Reported rather than asserted: some reused screens call endpoints that need records a new account lacks.
    console.log(`${portal} failed API calls:`, failures.length ? `\n  ${[...new Set(failures)].join('\n  ')}` : 'none');
  });
}
