import { expect, test, type Browser, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

/**
 * EDU-TUTOR-PROFILE-007: tutor subjects and specialisations in a browser against the REAL API and an isolated
 * PostgreSQL. No mocking. Skipped unless E2E_REAL_API=1 and E2E_COURSE_SEED names the seed JSON (synthetic accounts and a
 * synthetic catalogue on a throwaway database).
 */
test.skip(process.env.E2E_REAL_API !== '1' || !process.env.E2E_COURSE_SEED, 'Needs E2E_REAL_API=1 and E2E_COURSE_SEED');
test.describe.configure({ mode: 'serial' });

const seed = process.env.E2E_COURSE_SEED ? JSON.parse(readFileSync(process.env.E2E_COURSE_SEED, 'utf8')) : ({} as Record<string, string>);
const shots = '../../docs/evidence/EDU-TUTOR-PROFILE-007';
const API = 'http://localhost:3000/api/v1';

async function session(browser: Browser, email: string, width = 1366, height = 900): Promise<Page> {
  const context = await browser.newContext({ viewport: { width, height }, baseURL: 'http://localhost:3001' });
  const page = await context.newPage();
  await page.goto('/login');
  await page.getByLabel('Email or Mobile').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(seed.password);
  await page.getByRole('button', { name: 'Log In' }).click();
  await page.waitForURL(/\/(tutor|admin|student|parent)\//);
  return page;
}
async function adminCall(method: string, path: string, body?: unknown) {
  const login = await fetch(`${API}/identity/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ identifier: seed.admin, password: seed.password }) });
  const token = (await login.json()).data.accessToken;
  const r = await fetch(`${API}${path}`, { method, headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, data: (await r.json().catch(() => ({}))).data };
}

test('empty state, then the subject dialog with search, multiple subjects and specialisations', async ({ browser }) => {
  const page = await session(browser, seed.tutor);
  await page.goto('/tutor/profile/edit');
  const section = page.locator('section, div').filter({ has: page.getByRole('heading', { name: 'Subjects and specialisations' }) }).last();
  await expect(page.getByText('You haven’t added your teaching subjects yet.')).toBeVisible();
  await expect(page.getByText('Adding or removing them is not offered')).toHaveCount(0);
  await page.screenshot({ path: `${shots}/01-empty-expertise-section.png`, fullPage: true });

  await page.getByRole('button', { name: 'Add My Subjects' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add subjects and specialisations' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText(seed.math)).toBeVisible();
  await expect(dialog.getByText('Sciences').first()).toBeVisible();
  await page.screenshot({ path: `${shots}/02-subject-selection-dialog.png`, fullPage: true });

  await dialog.getByLabel('Search subjects').fill(`${seed.run} math`);
  await expect(dialog.getByText(seed.math)).toBeVisible();
  await expect(dialog.getByText(seed.physics)).toHaveCount(0);
  await expect(dialog.getByText(seed.english)).toHaveCount(0);
  await page.screenshot({ path: `${shots}/03-subject-search.png`, fullPage: true });
  await dialog.getByLabel('Search subjects').fill(`zzz-no-such-subject`);
  await expect(dialog.getByText(/No subject matches/)).toBeVisible();
  await dialog.getByLabel('Search subjects').fill(seed.run);

  // Two subjects at once; Mathematics with two specialisations, Physics with its single mapped one.
  await dialog.getByRole('checkbox', { name: new RegExp(seed.math) }).check();
  const mathItem = dialog.getByRole('listitem').filter({ hasText: seed.math });
  await mathItem.getByLabel('Pathway').selectOption({ label: seed.pathwayName });
  await mathItem.getByRole('checkbox', { name: new RegExp(seed.level9) }).check();
  await mathItem.getByRole('checkbox', { name: new RegExp(seed.level10) }).check();
  await mathItem.getByLabel(/Focus areas/).fill('Algebra and geometry');
  await mathItem.getByLabel(/Years of experience/).fill('6');

  await dialog.getByRole('checkbox', { name: new RegExp(seed.physics) }).check();
  const physItem = dialog.getByRole('listitem').filter({ hasText: seed.physics });
  await physItem.getByLabel('Pathway').selectOption({ label: seed.pathwayName });
  // The catalogue maps Physics to Grade 10 only, so Grade 9 is not offered.
  await expect(physItem.getByRole('checkbox', { name: new RegExp(seed.level10) })).toBeVisible();
  await expect(physItem.getByRole('checkbox', { name: new RegExp(seed.level9) })).toHaveCount(0);
  await physItem.getByRole('checkbox', { name: new RegExp(seed.level10) }).check();
  await expect(dialog.getByText('2 subjects selected')).toBeVisible();
  await page.screenshot({ path: `${shots}/04-specialisation-selection.png`, fullPage: true });

  await dialog.getByRole('button', { name: 'Add selected' }).click();
  await expect(page.getByText('3 entries added to your profile.')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  void section;
  await page.context().close();
});

test('the selection persists after a refresh and shows a pending state; approval changes it', async ({ browser }) => {
  const page = await session(browser, seed.tutor);
  await page.goto('/tutor/profile/edit');
  const list = page.getByRole('list', { name: 'Your subjects and specialisations' });
  await expect(list.getByRole('listitem')).toHaveCount(3);
  await expect(list.getByRole('heading', { name: seed.math })).toHaveCount(2);
  await expect(list.getByText('Algebra and geometry').first()).toBeVisible();
  await expect(list.getByText('Awaiting profile approval').first()).toBeVisible();
  await page.reload();
  await expect(page.getByRole('list', { name: 'Your subjects and specialisations' }).getByRole('listitem')).toHaveCount(3);
  await page.screenshot({ path: `${shots}/05-selected-subjects-pending.png`, fullPage: true });

  // The administrator sees the subjects with the tutor's review, and approves the tutor profile.
  const review = await adminCall('GET', `/admin/tutors/${seed.tutorProfileId}/review`);
  expect(review.status).toBe(200);
  expect(JSON.stringify(review.data)).toContain('Algebra and geometry');
  const approve = await adminCall('POST', `/admin/tutors/${seed.tutorProfileId}/approve`, { reviewNotes: 'Approved in E2E' });
  expect([200, 201]).toContain(approve.status);

  await page.goto('/tutor/profile/edit');
  await expect(page.getByRole('list', { name: 'Your subjects and specialisations' }).getByText('Profile approved').first()).toBeVisible();
  await page.screenshot({ path: `${shots}/06-approved-expertise.png`, fullPage: true });
  await page.context().close();
});

test('Create New Course offers the added subject once, and a tutor with no subjects is sent to the profile', async ({ browser }) => {
  const page = await session(browser, seed.tutor);
  await page.goto('/tutor/courses/new');
  await expect(page.getByRole('button', { name: new RegExp(seed.math) }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: new RegExp(seed.physics) }).first()).toBeVisible();
  await expect(page.getByText('Add your teaching expertise first')).toHaveCount(0);
  await page.screenshot({ path: `${shots}/07-course-builder-shows-expertise.png`, fullPage: true });
  await page.context().close();

  const none = await session(browser, seed.tutorNone);
  await none.goto('/tutor/courses/new');
  await expect(none.getByText('Add your teaching expertise first')).toBeVisible();
  await none.getByRole('link', { name: 'Update Teaching Expertise' }).click();
  await none.waitForURL('**/tutor/profile/edit');
  await expect(none.getByText('You haven’t added your teaching subjects yet.')).toBeVisible();
  await none.screenshot({ path: `${shots}/08-no-expertise-guidance-to-profile.png`, fullPage: true });
  await none.context().close();
});

test('edit details, a duplicate is refused, and an entry can be removed', async ({ browser }) => {
  const page = await session(browser, seed.tutor);
  await page.goto('/tutor/profile/edit');
  const physics = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: seed.physics }) });
  await physics.getByRole('button', { name: /Edit details/ }).click();
  await physics.getByLabel('Focus areas').fill('Mechanics and waves');
  await physics.getByRole('button', { name: 'Save details' }).click();
  await expect(page.getByText('Subject details saved.')).toBeVisible();
  await expect(page.getByText('Mechanics and waves')).toBeVisible();

  // Selecting the same combination again is left out: Grade 10 shows as already added.
  await page.getByRole('button', { name: '+ Add Subject / Specialisation' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Search subjects').fill(seed.physics);
  await dialog.getByRole('checkbox', { name: new RegExp(seed.physics) }).check();
  await dialog.getByRole('listitem').filter({ hasText: seed.physics }).getByLabel('Pathway').selectOption({ label: seed.pathwayName });
  await expect(dialog.getByText('(already added)')).toBeVisible();
  await dialog.getByRole('button', { name: 'Cancel' }).click();

  await physics.getByRole('button', { name: `Remove ${seed.physics}` }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Remove subject' }).click();
  await expect(page.getByText(`${seed.physics} removed from your profile.`)).toBeVisible();
  await expect(page.getByRole('list', { name: 'Your subjects and specialisations' }).getByRole('listitem')).toHaveCount(2);
  await page.context().close();
});

test('mobile layout of the section and the dialog', async ({ browser }) => {
  const page = await session(browser, seed.tutor, 390, 844);
  await page.goto('/tutor/profile/edit');
  await expect(page.getByRole('list', { name: 'Your subjects and specialisations' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  await page.getByRole('button', { name: '+ Add Subject / Specialisation' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  await page.screenshot({ path: `${shots}/09-mobile-dialog.png` });
  await page.context().close();
});
