import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

/**
 * Student profile, settings and notifications against a real API with seeded data. Skipped unless
 * E2E_SEED_IDS points to the JSON written by the seeding step. Disposable database only: it edits
 * the student's profile, preferences and notification read state, and the last test signs the
 * student out of every session. Run it on a freshly seeded database, before the other seeded specs.
 */
const seed = process.env.E2E_SEED_IDS;
test.skip(!seed, 'Set E2E_SEED_IDS and E2E_PASSWORD to run against a seeded disposable backend');
test.describe.configure({ mode: 'serial' });
void (seed ? (JSON.parse(readFileSync(seed, 'utf8')) as Record<string, string>) : {});

const shots = '../../docs/frontend/screenshots';

async function logIn(page: Page, email = 'student@example.test') {
  await page.goto('/login');
  await page.getByLabel('Email or Mobile').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(process.env.E2E_PASSWORD ?? '');
  await page.getByRole('button', { name: 'Log In' }).click();
  await expect(page).toHaveURL(/\/student\/dashboard/);
  await page.waitForLoadState('networkidle');
}
const ready = async (page: Page, path: string) => {
  await page.goto(path);
  await page.waitForLoadState('networkidle');
  await expect(page.getByRole('status').filter({ hasText: /^Loading/ })).toHaveCount(0);
};
const noOverflow = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
const both = async (page: Page, name: string) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.screenshot({ path: `${shots}/edu-web-007-${name}-desktop.png`, fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await noOverflow(page);
  await page.screenshot({ path: `${shots}/edu-web-007-${name}-mobile.png`, fullPage: true });
  await page.setViewportSize({ width: 1440, height: 900 });
};
const main = (page: Page) => page.getByRole('main');

test('the profile page shows this student’s real details', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await logIn(page);
  await ready(page, '/student/profile');
  await expect(main(page).getByRole('heading', { name: 'Demo Student' })).toBeVisible();
  await expect(main(page)).toContainText('student@example.test');
  await expect(main(page)).toContainText('Not verified');
  await expect(main(page)).toContainText(/Student ID\s*STU-[0-9A-F]{8}/);
  await expect(main(page).getByRole('link', { name: 'Algebra Basics' })).toBeVisible();
  await expect(main(page).getByRole('link', { name: 'Biology of Cells' })).toBeVisible();
  for (const name of ['Edit profile', 'Change profile picture', 'My courses', 'Account settings']) await expect(main(page).getByRole('link', { name })).toBeVisible();
  await expect(page.getByText(/PRIVATE-B|Second Student/)).toHaveCount(0);
  await both(page, 'profile');
});

test('editing validates, saves through the API, persists, and keeps the header name in step', async ({ page }) => {
  await logIn(page);
  await ready(page, '/student/profile/edit');
  const form = page.getByRole('form', { name: 'Edit profile' });

  // Field-level validation, with nothing sent
  let sent = 0;
  page.on('request', (r) => { if (r.method() === 'PUT' && r.url().endsWith('/students/me/profile')) sent++; });
  await form.getByLabel('First name').fill('');
  await form.getByLabel('Date of birth').fill('2999-01-01');
  await form.getByRole('button', { name: 'Save changes' }).click();
  await expect(form.getByText('Enter your first name.')).toBeVisible();
  await expect(form.getByText('Date of birth cannot be in the future.')).toBeVisible();
  expect(sent).toBe(0);

  // Valid save: success is shown only after the API answers
  await form.getByLabel('First name').fill('Demo');
  await form.getByLabel('Last name').fill('Learner');
  await form.getByLabel('Date of birth').fill('2009-04-12');
  await form.getByLabel('City').fill('Pune');
  await form.getByLabel(/^Country/).fill('in');
  await form.getByLabel('Time zone').selectOption('Europe/London');
  await form.getByLabel('Preferred language').selectOption('en');
  const saved = page.waitForResponse((r) => r.request().method() === 'PUT' && r.url().endsWith('/students/me/profile'));
  await form.getByRole('button', { name: 'Save changes' }).click();
  expect((await saved).status()).toBe(200);
  await expect(page.getByRole('status').filter({ hasText: 'Your profile was updated.' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Account menu' })).toContainText('Demo Learner');
  await both(page, 'edit');

  // Persisted on the server
  await ready(page, '/student/profile');
  await expect(main(page)).toContainText('Demo Learner');
  await expect(main(page)).toContainText('Pune');
  await expect(main(page)).toContainText('Europe/London');
  await expect(main(page)).toContainText('April 12, 2009');

  // Restore the name for the other specs
  await ready(page, '/student/profile/edit');
  await page.getByLabel('Last name').fill('Student');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Your profile was updated.' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Account menu' })).toContainText('Demo Student');
});

test('unsaved changes ask before leaving, and email, mobile and roles are not editable', async ({ page }) => {
  await logIn(page);
  await ready(page, '/student/profile/edit');
  await expect(page.getByLabel('Email')).toHaveCount(0);
  await expect(page.getByText('cannot be changed here')).toBeVisible();
  await page.getByLabel('City').fill('Somewhere else');
  const dialogs: string[] = [];
  page.once('dialog', async (d) => { dialogs.push(d.message()); await d.dismiss(); });
  await page.getByRole('link', { name: 'Assignments' }).first().click();
  expect(dialogs[0]).toMatch(/unsaved changes/);
  await expect(page).toHaveURL(/\/student\/profile\/edit/);
  await expect(page.getByLabel('City')).toHaveValue('Somewhere else');
  page.once('dialog', (d) => void d.accept());
  await page.getByRole('link', { name: 'Assignments' }).first().click();
  await expect(page).toHaveURL(/\/student\/assignments/);
});

test('profile photo: files are checked, reduced to fit the API, previewed, saved and removed', async ({ page }) => {
  await logIn(page);
  await ready(page, '/student/profile/edit');
  const pick = page.getByLabel('Choose a profile photo');

  await pick.setInputFiles({ name: 'anim.gif', mimeType: 'image/gif', buffer: Buffer.from('GIF89a') });
  await expect(page.getByRole('alert').filter({ hasText: 'Choose a JPEG, PNG or WebP image.' })).toBeVisible();
  await pick.setInputFiles({ name: 'photo.png', mimeType: 'image/jpeg', buffer: Buffer.from('x') });
  await expect(page.getByRole('alert').filter({ hasText: 'ends in .png' })).toBeVisible();
  await pick.setInputFiles({ name: 'huge.png', mimeType: 'image/png', buffer: Buffer.alloc(5 * 1024 * 1024 + 10) });
  await expect(page.getByRole('alert').filter({ hasText: 'under 5 MB' })).toBeVisible();
  await pick.setInputFiles({ name: 'fake.png', mimeType: 'image/png', buffer: Buffer.from('this is not an image at all') });
  await expect(page.getByRole('alert').filter({ hasText: /could not be read/ })).toBeVisible();

  // A large, noisy picture: far over the API's real request limit before it is reduced
  const big = await page.evaluate(async () => {
    const c = document.createElement('canvas'); c.width = c.height = 1200;
    const g = c.getContext('2d')!; const img = g.createImageData(1200, 1200);
    for (let i = 0; i < img.data.length; i += 4) { img.data[i] = Math.random() * 255; img.data[i + 1] = Math.random() * 255; img.data[i + 2] = Math.random() * 255; img.data[i + 3] = 255; }
    g.putImageData(img, 0, 0);
    const blob: Blob = await new Promise((r) => c.toBlob((b) => r(b!), 'image/png'));
    return Array.from(new Uint8Array(await blob.arrayBuffer()));
  });
  expect(big.length).toBeGreaterThan(1_000_000);
  await pick.setInputFiles({ name: 'me.png', mimeType: 'image/png', buffer: Buffer.from(big) });
  await expect(page.getByText(/reduced to \d+ KB/)).toBeVisible();
  expect(Number(/reduced to (\d+) KB/.exec(await page.getByText(/reduced to/).innerText())![1])).toBeLessThanOrEqual(60);
  await expect(page.getByAltText('Preview of your new photo')).toBeVisible();
  const uploaded = page.waitForResponse((r) => r.url().endsWith('/users/me/profile-photo') && r.request().method() === 'POST');
  await page.getByRole('button', { name: 'Save photo' }).click();
  expect((await uploaded).status()).toBe(201);
  await expect(page.getByRole('status').filter({ hasText: 'Your photo was saved to your account.' })).toBeVisible();
  await expect(page.getByText('cannot show it back yet')).toBeVisible();
  await both(page, 'photo');

  const removed = page.waitForResponse((r) => r.url().endsWith('/users/me/profile-photo') && r.request().method() === 'DELETE');
  await page.getByRole('button', { name: 'Remove photo' }).click();
  expect((await removed).status()).toBe(200);
  await expect(page.getByRole('status').filter({ hasText: 'Your photo was removed.' })).toBeVisible();
});

test('preferences persist: general, learning and notification channels', async ({ page }) => {
  await logIn(page);
  await ready(page, '/student/settings/preferences');
  const wantFormat = (await page.getByLabel('Date format').inputValue()) === 'DD/MM/YYYY' ? 'MM/DD/YYYY' : 'DD/MM/YYYY';
  const wantTime = (await page.getByLabel('Preferred study time').inputValue()) === 'EVENING' ? 'MORNING' : 'EVENING';
  const wantLearn = (await page.getByLabel('Preferred learning format').inputValue()) === 'VIDEO' ? 'LIVE' : 'VIDEO';
  await page.getByLabel('Date format').selectOption(wantFormat);
  await page.getByLabel('Preferred study time').selectOption(wantTime);
  await page.getByLabel('Preferred learning format').selectOption(wantLearn);
  await page.getByRole('button', { name: 'Save preferences', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Your preferences were saved.' })).toBeVisible();
  await page.getByRole('button', { name: 'Save learning preferences', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Your learning preferences were saved.' })).toBeVisible();
  await both(page, 'preferences');
  await ready(page, '/student/settings/preferences');
  await expect(page.getByLabel('Date format')).toHaveValue(wantFormat);
  await expect(page.getByLabel('Preferred study time')).toHaveValue(wantTime);
  await expect(page.getByLabel('Preferred learning format')).toHaveValue(wantLearn);
  await expect(main(page)).toContainText('Theme choice is not available');

  await ready(page, '/student/settings/notifications');
  const bodies: string[] = [];
  page.on('request', (r) => { if (r.method() === 'PUT' && r.url().endsWith('/notification-preferences')) bodies.push(r.postData() ?? ''); });
  const exam = page.getByLabel('Show Examinations in the app');
  await expect(exam).toBeChecked(); // no stored row means on
  await expect(page.getByRole('button', { name: 'Save notification preferences' })).toBeDisabled();
  await exam.uncheck();
  await page.getByRole('button', { name: 'Save notification preferences' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Your notification preferences were saved.' })).toBeVisible();
  expect(bodies).toHaveLength(1);
  const sent = JSON.parse(bodies[0]).preferences;
  expect(sent).toEqual([expect.objectContaining({ notificationCategory: 'EXAMINATION', channel: 'IN_APP', enabled: false })]);
  await both(page, 'notification-preferences');
  await ready(page, '/student/settings/notifications');
  await expect(page.getByLabel('Show Examinations in the app')).not.toBeChecked();
  await expect(page.getByLabel('Show Assignment updates in the app')).toBeChecked();
  await expect(page.getByText('Push notifications are not available on the web')).toBeVisible();
  await expect(page.getByLabel(/Security/)).toHaveCount(0); // mandatory: no switch to offer
});

test('the notification centre lists, filters and marks notifications read', async ({ page }) => {
  await logIn(page);
  await ready(page, '/student/notifications');
  const list = main(page).getByRole('listitem');
  // The one seeded notification, plus those built from this student's own enrolments, assignments and examinations.
  const welcome = list.filter({ hasText: 'Welcome to your course' });
  await expect(list).toHaveCount(8);
  await expect(list.filter({ hasText: 'Course enrolment confirmed' })).toHaveCount(2);
  await expect(list.filter({ hasText: 'New assignment' }).first()).toBeVisible();
  await expect(welcome).toContainText('System');
  await expect(welcome).toContainText('(unread)');
  await expect(page.getByRole('link', { name: 'Notifications, 8 unread' })).toBeVisible();
  await expect(page.getByText(/PRIVATE-B/)).toHaveCount(0);
  await both(page, 'notifications');

  await page.getByLabel('Status').selectOption('read');
  await expect(page.getByText('No notifications match these filters')).toBeVisible();
  await page.getByLabel('Status').selectOption('unread');
  await expect(list).toHaveCount(8);
  await page.getByLabel('Category').selectOption('SYSTEM');
  await expect(list).toHaveCount(1);

  const read = page.waitForResponse((r) => /\/notifications\/[^/]+\/read$/.test(r.url()));
  await list.first().getByRole('button', { name: 'Mark as read' }).click();
  expect((await read).status()).toBe(201);
  await expect(page.getByRole('link', { name: 'Notifications, 7 unread' })).toBeVisible();
  await expect(page.getByText('No notifications match these filters')).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(welcome).not.toContainText('(unread)');
  // Survives a reload: it was stored, not just shown, and nothing is created twice
  await ready(page, '/student/notifications');
  await expect(welcome).not.toContainText('(unread)');
  await expect(list).toHaveCount(8);
  // Put it back for the next run
  await welcome.getByRole('button', { name: 'Mark as unread' }).click();
  await expect(welcome).toContainText('(unread)');
  const all = page.waitForResponse((r) => r.url().endsWith('/notifications/read-all'));
  await page.getByRole('button', { name: 'Mark all as read' }).click();
  expect((await all).status()).toBe(201);
  await expect(page.getByRole('button', { name: 'Mark all as read' })).toBeDisabled();
  await expect(page.getByRole('link', { name: /Notifications, \d+ unread/ })).toHaveCount(0); // the bell no longer shows a count
  // Leave the seeded notification as found, for the specs that run after this one
  await welcome.getByRole('button', { name: 'Mark as unread' }).click();
  await expect(welcome).toContainText('(unread)');
});

test('another student sees only their own profile and notifications', async ({ page }) => {
  await logIn(page, 'student2@example.test');
  await ready(page, '/student/profile');
  await expect(main(page)).toContainText('student2@example.test');
  await expect(main(page)).not.toContainText('student@example.test');
  await expect(main(page)).not.toContainText('Demo Student');
  await ready(page, '/student/notifications');
  await expect(main(page)).toContainText('PRIVATE-B notice');
  await expect(main(page)).not.toContainText('Welcome to your course');
});

test('security shows what the platform offers and nothing more', async ({ page }) => {
  await logIn(page);
  await ready(page, '/student/settings/security');
  await expect(main(page)).toContainText('student@example.test');
  await expect(main(page)).toContainText('Not verified');
  await expect(main(page)).toContainText('Not recorded by the platform');
  await expect(main(page)).toContainText('A list of your signed-in devices is not available');
  await expect(main(page).getByLabel(/current password|new password/i)).toHaveCount(0);
  await expect(main(page).getByRole('link', { name: 'Reset my password' })).toHaveAttribute('href', '/forgot-password');
  await both(page, 'security');
  await ready(page, '/student/settings');
  await expect(main(page)).toContainText('No privacy controls are available yet');
  await both(page, 'settings');
});

test('signing out of every device ends the session', async ({ page }) => {
  await logIn(page);
  await ready(page, '/student/settings/security');
  await page.getByRole('button', { name: 'Sign out of all devices' }).click();
  await expect(page.getByRole('alertdialog')).toContainText('cannot sign out only your other devices');
  await page.getByRole('button', { name: 'Yes, sign out everywhere' }).click();
  await expect(page).toHaveURL(/\/login/);
  await page.goto('/student/profile');
  await expect(page).toHaveURL(/\/login\?next=/);
});
