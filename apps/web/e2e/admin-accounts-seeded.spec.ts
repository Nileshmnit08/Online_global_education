import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

/**
 * EDU-WEB-027 against a real API on a disposable database: the account screen and who may reach its API. Skipped
 * unless E2E_ACCOUNTS points at one. It creates and deactivates accounts there. Accepting an invitation is covered by
 * the API's database spec, because the link only exists inside the email.
 */
test.skip(!process.env.E2E_ACCOUNTS, 'Set E2E_ACCOUNTS and E2E_PASSWORD to run against a seeded disposable backend');
test.describe.configure({ mode: 'serial' });
const shots = '../../docs/frontend/screenshots';
const run = `e27${Date.now().toString(36)}`;

async function token(request: APIRequestContext, who: string) {
  const login = await request.post('/api/v1/identity/login', { data: { identifier: `${who}@example.test`, password: process.env.E2E_PASSWORD } });
  expect(login.ok(), `${who} signs in`).toBeTruthy();
  return (await login.json()).data.accessToken as string;
}

const main = (page: Page) => page.getByRole('main');

test('students and tutors cannot reach account administration', async ({ request }) => {
  for (const who of ['student', 'tutor']) {
    const headers = { Authorization: `Bearer ${await token(request, who)}` };
    expect((await request.get('/api/v1/admin/users', { headers })).status()).toBe(403);
    const made = await request.post('/api/v1/admin/users', { headers, data: { firstName: 'x', email: `${run}-x@example.test`, role: 'SUPER_ADMIN' } });
    expect(made.status()).toBe(403);
  }
  expect((await request.get('/api/v1/admin/users')).status()).toBe(401);
});

test('a super administrator creates, finds, deactivates and restores an account', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/admin/login');
  await page.getByLabel(/Email/).fill('admin@example.test');
  await page.getByLabel('Password', { exact: true }).fill(process.env.E2E_PASSWORD ?? '');
  await page.getByRole('button', { name: /Log In|Sign In/i }).click();
  await expect(page).toHaveURL(/\/admin\/dashboard/);
  await page.goto('/admin/users');
  await expect(main(page)).toContainText('admin@example.test');

  await main(page).getByRole('button', { name: 'Create user' }).click();
  const form = main(page).getByRole('form', { name: 'Create user' });
  await form.getByLabel('First name').fill('Invited');
  await form.getByLabel('Last name').fill(run);
  await form.getByLabel('Email address').fill(`${run}@example.test`);
  await form.getByRole('button', { name: 'Create and invite' }).click();
  await expect(main(page)).toContainText('Account created');
  await expect(main(page)).toContainText('no invitation email was sent');

  await main(page).getByRole('button', { name: 'Pending invitations' }).click();
  await main(page).getByLabel('Search by name, email or phone').fill(run);
  await main(page).getByRole('button', { name: `View Invited ${run}` }).click();
  await expect(main(page)).toContainText('No password has been set yet.');
  await expect(main(page)).toContainText('User created');
  await page.screenshot({ path: `${shots}/edu-web-027-account-desktop.png`, fullPage: true });

  await main(page).getByLabel('Reason for deactivating').fill('Created by mistake');
  await main(page).getByRole('button', { name: 'Deactivate account' }).click();
  await main(page).getByRole('button', { name: 'Yes, deactivate account' }).click();
  await expect(main(page)).toContainText('Account deactivated.');
  await main(page).getByRole('button', { name: 'Activate account' }).click();
  await main(page).getByRole('button', { name: 'Yes, activate account' }).click();
  await expect(main(page)).toContainText('Resend the invitation');
  await expect(main(page)).toContainText('Account status updated');

  await main(page).getByRole('button', { name: 'Back to all users' }).click();
  await expect(main(page).getByRole('button', { name: 'Create user' })).toBeVisible();
  await page.screenshot({ path: `${shots}/edu-web-027-users-desktop.png`, fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: `${shots}/edu-web-027-users-mobile.png`, fullPage: true });
});
