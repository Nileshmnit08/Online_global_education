import { expect, test, type Page } from '@playwright/test';

/**
 * EDU-WEB-014 against a real API with clearly synthetic fixtures (seed-account.js on a disposable database; never live
 * data). Skipped unless E2E_ACCOUNT_IDS is set. It writes profile, preference and notification state on the throwaway
 * database only.
 */
test.skip(!process.env.E2E_ACCOUNT_IDS, 'Set E2E_ACCOUNT_IDS and E2E_PASSWORD to run against a seeded disposable backend');
test.describe.configure({ mode: 'serial' });
const shots = '../../docs/frontend/screenshots';

async function logIn(page: Page, who: string, home: RegExp) {
  for (let attempt = 0; attempt < 5; attempt++) {
    await page.goto('/login');
    await page.getByLabel('Email or Mobile').fill(`${who}@example.test`);
    await page.getByLabel('Password', { exact: true }).fill(process.env.E2E_PASSWORD ?? '');
    await page.getByRole('button', { name: 'Log In' }).click();
    const throttled = page.getByRole('alert').filter({ hasText: /Too Many Requests/ });
    await Promise.race([page.waitForURL(home, { timeout: 15000 }).catch(() => undefined), throttled.waitFor({ timeout: 15000 }).catch(() => undefined)]);
    if (home.test(page.url())) break;
    await page.waitForTimeout(20000);
  }
  await expect(page).toHaveURL(home);
  await page.waitForLoadState('networkidle');
}
const ready = async (page: Page, path: string) => {
  await page.goto(path);
  await page.waitForLoadState('networkidle');
  await expect(page.getByRole('status').filter({ hasText: /^Loading/ })).toHaveCount(0, { timeout: 20000 });
};
const main = (page: Page) => page.getByRole('main');
const noOverflow = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
const both = async (page: Page, name: string) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.screenshot({ path: `${shots}/edu-web-037-${name}-desktop.png`, fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await noOverflow(page);
  await page.screenshot({ path: `${shots}/edu-web-037-${name}-mobile.png`, fullPage: true });
  await page.setViewportSize({ width: 1440, height: 900 });
};

test('the profile page shows the tutor’s own record and the platform’s completion figure', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await logIn(page, 'tutor', /\/tutor\/dashboard/);
  const reply = page.waitForResponse((r) => r.url().endsWith('/api/v1/tutors/me/profile') && r.request().method() === 'GET');
  await ready(page, '/tutor/profile');
  const api = (await (await reply).json()).data;
  const status = main(page).getByRole('heading', { name: 'Profile status' }).locator('xpath=ancestor::section[1]');
  await expect(status).toContainText(`${api.completion.percentage}%`);
  for (const code of api.completion.missingItems) await expect(status.getByRole('listitem').first()).toBeVisible();
  await expect(status).toContainText('Verification status');
  await expect(main(page)).toContainText('tutor@example.test');
  await expect(main(page)).not.toContainText(/tutor2@|student@example|OTHER-TUTOR/);
  await both(page, 'profile');
});

test('professional edits are saved by the real API and survive a reload', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await logIn(page, 'tutor', /\/tutor\/dashboard/);
  await ready(page, '/tutor/profile/edit');
  await main(page).getByLabel('Name shown to students').fill('Demo Tutor');
  await main(page).getByLabel('Professional headline').fill('SEEDED-TEST headline');
  await main(page).getByLabel('Years of teaching experience').fill('9');
  await main(page).getByLabel('Biography').fill('SEEDED-TEST biography for the profile.');
  await main(page).getByRole('button', { name: 'Save professional information' }).click();
  await expect(main(page).getByRole('status').filter({ hasText: 'Your professional profile was saved.' })).toBeVisible();
  await ready(page, '/tutor/profile/edit');
  await expect(main(page).getByLabel('Professional headline')).toHaveValue('SEEDED-TEST headline');
  await expect(main(page).getByLabel('Years of teaching experience')).toHaveValue('9');
  await ready(page, '/tutor/profile');
  await expect(main(page)).toContainText('SEEDED-TEST headline');
  await expect(main(page)).toContainText('9 years');
  // an over-long value is refused before it is sent
  await ready(page, '/tutor/profile/edit');
  await main(page).getByLabel('Professional headline').fill('x'.repeat(256));
  await main(page).getByRole('button', { name: 'Save professional information' }).click();
  await expect(main(page)).toContainText('Use at most 255 characters.');
  await ready(page, '/tutor/profile/edit');
  await expect(main(page).getByLabel('Professional headline')).toHaveValue('SEEDED-TEST headline');
});

test('personal information and teaching languages persist', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await logIn(page, 'tutor', /\/tutor\/dashboard/);
  await ready(page, '/tutor/profile/edit');
  await main(page).getByLabel('First name').fill('Demo');
  await main(page).getByLabel('Last name').fill('Tutor');
  await main(page).getByLabel('Country').fill('IN').catch(async () => main(page).getByLabel('Country').selectOption('IN'));
  await main(page).getByRole('button', { name: 'Save personal information' }).click();
  await expect(main(page).getByRole('status').filter({ hasText: 'Your personal information was saved.' })).toBeVisible();
  await main(page).getByRole('button', { name: 'Add a language' }).click();
  await main(page).locator('#lg-code-0').selectOption('en');
  await main(page).getByRole('radio').first().check();
  await main(page).getByRole('button', { name: 'Save teaching languages' }).click();
  await expect(main(page).getByRole('status').filter({ hasText: 'Your teaching languages were saved.' })).toBeVisible();
  await ready(page, '/tutor/profile/edit');
  await expect(main(page).getByLabel('Last name')).toHaveValue('Tutor');
  await expect(main(page).locator('#lg-code-0')).toHaveValue('en');
  await ready(page, '/tutor/profile');
  await expect(main(page)).toContainText('EN (primary)');
});

test('a qualification can be added as pending, edited and removed with confirmation', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await logIn(page, 'tutor', /\/tutor\/dashboard/);
  await ready(page, '/tutor/profile/edit');
  await main(page).locator('#qn-name').fill('SEEDED-TEST B.Ed');
  await main(page).locator('#qn-inst').fill('Seeded University');
  await main(page).locator('#qn-year').fill('2018');
  await main(page).getByRole('button', { name: 'Add qualification' }).click();
  await expect(main(page).getByRole('status').filter({ hasText: 'stays pending' })).toBeVisible();
  const item = main(page).getByRole('listitem').filter({ hasText: 'SEEDED-TEST B.Ed' });
  await expect(item).toContainText('Pending');
  await both(page, 'edit-profile');
  await ready(page, '/tutor/profile/edit');
  await item.getByRole('button', { name: /Edit/ }).click();
  await main(page).locator('#qe-spec').fill('Seeded specialisation');
  await main(page).getByRole('button', { name: 'Save changes' }).click();
  await expect(main(page).getByRole('listitem').filter({ hasText: 'Seeded specialisation' })).toBeVisible();
  await main(page).getByRole('button', { name: /Remove SEEDED-TEST B.Ed/ }).click();
  await page.getByRole('button', { name: 'Remove qualification' }).click();
  await expect(main(page).getByRole('listitem').filter({ hasText: 'SEEDED-TEST B.Ed' })).toHaveCount(0);
  await ready(page, '/tutor/profile/edit');
  await expect(main(page).getByRole('listitem').filter({ hasText: 'SEEDED-TEST B.Ed' })).toHaveCount(0);
});

test('account preferences persist, and security and privacy are honest', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await logIn(page, 'tutor', /\/tutor\/dashboard/);
  await ready(page, '/tutor/settings');
  await main(page).getByLabel('Date format').selectOption('DD/MM/YYYY');
  await main(page).getByRole('button', { name: 'Save preferences' }).click();
  await expect(main(page).getByRole('status').filter({ hasText: 'Your preferences were saved.' })).toBeVisible();
  await ready(page, '/tutor/settings');
  await expect(main(page).getByLabel('Date format')).toHaveValue('DD/MM/YYYY');
  await expect(main(page)).toContainText('No privacy controls are available yet');
  await both(page, 'settings');
  await ready(page, '/tutor/settings/security');
  await expect(main(page)).toContainText('tutor@example.test');
  await both(page, 'security');
});

test('the password can be changed, the old one stops working and this session stays', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await logIn(page, 'tutor', /\/tutor\/dashboard/);
  await ready(page, '/tutor/settings/security');
  const form = main(page).getByRole('form', { name: 'Change password' });
  const change = async (current: string, next: string) => {
    await form.getByLabel('Current password').fill(current);
    await form.getByLabel('New password', { exact: true }).fill(next);
    await form.getByLabel('Repeat the new password').fill(next);
    await form.getByRole('button', { name: 'Change password' }).click();
  };
  const old = process.env.E2E_PASSWORD ?? '';
  const next = `${old}-changed`;
  await change('not-the-password', next);
  await expect(form.getByRole('alert')).toContainText('Your current password is not correct');
  await change(old, next);
  await expect(form.getByRole('status')).toContainText('Your password was changed.');
  const signIn = (password: string) => page.request.post('/api/v1/identity/login', { data: { identifier: 'tutor@example.test', password }, headers: { cookie: '' } });
  expect((await signIn(old)).status()).toBe(401);
  await ready(page, '/tutor/settings/security'); // still signed in
  await expect(main(page)).toContainText('tutor@example.test');
  await change(next, old); // put back for the tests that follow
  await expect(form.getByRole('status')).toContainText('Your password was changed.');
});

test('teaching experience is added, edited and removed', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await logIn(page, 'tutor', /\/tutor\/dashboard/);
  await ready(page, '/tutor/profile/edit');
  await main(page).locator('#xn-role').fill('SEEDED-TEST Teacher');
  await main(page).locator('#xn-org').fill('Seeded School');
  await main(page).locator('#xn-start').fill('2018-06-01');
  await main(page).locator('#xn-end').fill('2020-05-31');
  await main(page).getByRole('button', { name: 'Add experience' }).click();
  const item = main(page).getByRole('listitem').filter({ hasText: 'SEEDED-TEST Teacher' });
  await expect(item).toContainText('2018-06-01 to 2020-05-31');
  await ready(page, '/tutor/profile');
  await expect(main(page)).toContainText('SEEDED-TEST Teacher');
  await ready(page, '/tutor/profile/edit');
  await item.getByRole('button', { name: /Edit/ }).click();
  await main(page).getByRole('form', { name: 'Save experience' }).getByLabel('I still work here').check();
  await main(page).getByRole('button', { name: 'Save experience' }).click();
  await expect(item).toContainText('2018-06-01 to now');
  await item.getByRole('button', { name: /Remove/ }).click();
  await page.getByRole('button', { name: 'Remove experience' }).click();
  await expect(item).toHaveCount(0);
});

test('notifications: only the tutor’s own, unread count, read state saved by the API, safe links only', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await logIn(page, 'tutor', /\/tutor\/dashboard/);
  await ready(page, '/tutor/notifications');
  const items = main(page).getByRole('listitem');
  await expect(items).toHaveCount(4); // the archived one is not listed
  await expect(page.locator('body')).not.toContainText(/OTHER-TUTOR-NOTIFICATION|STUDENT-NOTIFICATION|Seeded: archived/);
  await expect(page.getByRole('link', { name: 'Notifications, 3 unread' })).toBeVisible();
  await expect(items.filter({ hasText: 'Seeded: submissions waiting' }).getByRole('link', { name: /Go to page/ })).toHaveAttribute('href', '/tutor/assignments/pending');
  await expect(items.filter({ hasText: 'Seeded: external link' }).getByRole('link')).toHaveCount(0);
  await main(page).getByLabel('Status').selectOption('read');
  await expect(items).toHaveCount(1);
  await main(page).getByLabel('Status').selectOption('all');
  await both(page, 'notifications');
  await items.filter({ hasText: 'Seeded: platform notice' }).getByRole('button', { name: 'Mark as read' }).click();
  await expect(main(page)).toContainText('Notifications (2 unread)');
  await ready(page, '/tutor/notifications');
  await expect(main(page)).toContainText('Notifications (2 unread)'); // persisted
  await main(page).getByRole('button', { name: 'Mark all as read' }).click();
  await expect(main(page).getByRole('button', { name: 'Mark all as read' })).toBeDisabled();
  await ready(page, '/tutor/notifications');
  await expect(main(page)).not.toContainText('unread)');
  await expect(page.getByRole('link', { name: 'Notifications' }).first()).toBeVisible();
});

test('notification preferences persist and security stays mandatory', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await logIn(page, 'tutor', /\/tutor\/dashboard/);
  await ready(page, '/tutor/settings/notifications');
  await main(page).getByLabel('Show Assignments and submissions in the app').uncheck();
  await main(page).getByRole('button', { name: 'Save notification preferences' }).click();
  await expect(main(page).getByRole('status').filter({ hasText: 'Your notification preferences were saved.' })).toBeVisible();
  await ready(page, '/tutor/settings/notifications');
  await expect(main(page).getByLabel('Show Assignments and submissions in the app')).not.toBeChecked();
  await expect(main(page).getByRole('row').filter({ hasText: 'Security' })).toContainText('Always on');
  await both(page, 'notification-preferences');
});

test('a second tutor sees only their own notification and profile', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await logIn(page, 'tutor2', /\/tutor\/dashboard/);
  await ready(page, '/tutor/notifications');
  await expect(main(page)).toContainText('OTHER-TUTOR-NOTIFICATION-SECRET', { timeout: 15000 });
  await expect(page.locator('body')).not.toContainText(/Seeded: platform notice|STUDENT-NOTIFICATION/);
  await ready(page, '/tutor/profile/edit');
  await expect(main(page).getByLabel('Professional headline')).not.toHaveValue('SEEDED-TEST headline');
  await expect(page.locator('body')).not.toContainText('tutor@example.test');
});

test('a student account cannot open the tutor account pages', async ({ page }) => {
  await logIn(page, 'student', /\/student\/dashboard/);
  for (const path of ['/tutor/profile', '/tutor/profile/edit', '/tutor/settings', '/tutor/settings/security', '/tutor/notifications', '/tutor/settings/notifications']) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/student\/dashboard/);
  }
});

