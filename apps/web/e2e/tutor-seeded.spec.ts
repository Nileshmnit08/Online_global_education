import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

/**
 * Tutor portal against a real API with seeded data. Skipped unless E2E_SEED_IDS points to the seed
 * JSON. Needs seed-tutor.js to have linked the tutor to the Algebra course and given the tutor the
 * seeded assignments. Disposable database only. Read-only apart from sign-in.
 */
const seed = process.env.E2E_SEED_IDS;
test.skip(!seed, 'Set E2E_SEED_IDS and E2E_PASSWORD to run against a seeded disposable backend');
test.describe.configure({ mode: 'serial' });
const ids = seed ? (JSON.parse(readFileSync(seed, 'utf8')) as Record<string, string>) : {};
const shots = '../../docs/frontend/screenshots';

async function logIn(page: Page, who: string, home: RegExp) {
  // The API throttles sign-ins, so wait and try again if this run has signed in too often.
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
  await expect(page.getByRole('status').filter({ hasText: /^Loading/ })).toHaveCount(0, { timeout: 15000 });
};
const main = (page: Page) => page.getByRole('main');
const noOverflow = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
const both = async (page: Page, name: string) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.screenshot({ path: `${shots}/edu-web-008-${name}-desktop.png`, fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await noOverflow(page);
  await page.screenshot({ path: `${shots}/edu-web-008-${name}-mobile.png`, fullPage: true });
  await page.setViewportSize({ width: 1440, height: 900 });
};
const card = (page: Page, label: string) => main(page).getByText(label, { exact: true }).locator('xpath=ancestor::div[contains(@class,"rounded-2xl")][1]');

test('the dashboard shows this tutor’s real figures and is honest about missing ones', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await logIn(page, 'tutor', /\/tutor\/dashboard/);
  await ready(page, '/tutor/dashboard');
  await expect(main(page).getByRole('heading', { name: 'Welcome, Demo Tutor!' })).toBeVisible();
  await expect(main(page)).toContainText(/Pending|Not submitted for verification/);
  await expect(card(page, 'Assigned Courses')).toContainText('1');
  await expect(card(page, 'Total Students')).toContainText('1');
  const pendingText = await card(page, 'Pending Evaluations').innerText();
  const pending = Number(/^(\d+)/.exec(pendingText)?.[1]);
  expect(pending).toBeGreaterThanOrEqual(1); // Number patterns is submitted; other suites may add more
  // Nothing backs these two, so they are a dash with a reason, never a zero
  await expect(card(page, 'Upcoming Classes')).toContainText('—');
  await expect(card(page, 'Upcoming Classes')).not.toContainText(/\b0\b/);
  await expect(card(page, 'Completed Classes')).toContainText('Class records are not available yet');
  await expect(main(page)).toContainText('Class scheduling is not connected yet');
  await expect(main(page).getByText('Number patterns').first()).toBeVisible();
  await expect(main(page)).toContainText(/Student [0-9a-f]{8}/);
  await expect(main(page)).toContainText('Assignment submitted');
  await expect(main(page)).toContainText('Algebra Basics');
  await expect(main(page)).not.toContainText(/Chemistry for Second Student|PRIVATE-B/);
  await both(page, 'dashboard');
  // The dashboard figure and the assignments page are computed from the same records and must agree
  await ready(page, '/tutor/assignments');
  await expect(card(page, 'Pending evaluations')).toContainText(String(pending));
});

test('the sidebar lists the tutor navigation; unbuilt entries are disabled, not links', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await logIn(page, 'tutor', /\/tutor\/dashboard/);
  const nav = page.getByRole('navigation', { name: 'Tutor navigation' });
  for (const label of ['Dashboard', 'My Courses', 'My Students', 'Class Schedule', 'Assignments', 'Student Performance', 'Reviews & Ratings', 'Notifications', 'Profile & Settings']) {
    await expect(nav.getByRole('link', { name: label })).toBeVisible();
  }
  await expect(nav.getByRole('link', { name: /Earnings/ })).toHaveCount(0);
  await expect(nav.locator('[aria-disabled="true"]')).toContainText('Earnings');
});

test('courses show only the linked course, with filters', async ({ page }) => {
  await logIn(page, 'tutor', /\/tutor\/dashboard/);
  await ready(page, '/tutor/courses');
  const item = main(page).getByRole('listitem').filter({ hasText: 'Algebra Basics' });
  await expect(item).toContainText('Mathematics');
  await expect(item).toContainText('PUBLISHED');
  await expect(item).toContainText('Students: 1');
  await expect(main(page).getByText('Biology of Cells')).toHaveCount(0);
  await main(page).getByLabel('Search by title').fill('zzz');
  await expect(main(page).getByText('No courses match these filters')).toBeVisible();
  await main(page).getByLabel('Search by title').fill('algebra');
  await expect(item).toBeVisible();
  await main(page).getByLabel('Subject').selectOption('Mathematics');
  await expect(item).toBeVisible();
  await both(page, 'courses');
});

test('students lists only the tutor’s own enrolled student and opens an authorised detail page', async ({ page }) => {
  await logIn(page, 'tutor', /\/tutor\/dashboard/);
  await ready(page, '/tutor/students');
  const rows = main(page).getByRole('row');
  await expect(rows).toHaveCount(2); // header + one student
  await expect(rows.nth(1)).toContainText('Demo Student');
  await expect(rows.nth(1)).toContainText('Algebra Basics');
  await expect(main(page)).not.toContainText(/Second Student|student2@/);
  await main(page).getByLabel('Search by name, ID or course').fill('ffffffff');
  await expect(main(page).getByText('No students match these filters')).toBeVisible();
  await main(page).getByLabel('Search by name, ID or course').fill('');
  await both(page, 'students');
  await main(page).getByRole('link', { name: 'View student' }).click();
  await expect(page).toHaveURL(/\/tutor\/students\/[0-9a-f-]{36}$/);
  await expect(main(page)).toContainText('Course progress');
  await expect(main(page)).not.toContainText(/student@example\.test|parent@/i);
  await both(page, 'student-detail');
  // A student outside the tutor’s scope is refused by the API, so no figures are shown
  await ready(page, `/tutor/students/${ids.b}`);
  await expect(main(page)).toContainText(/outside your assigned academic scope/i);
  await expect(main(page)).not.toContainText('Course progress');
});

test('class schedule says plainly that no classes exist and still offers availability', async ({ page }) => {
  await logIn(page, 'tutor', /\/tutor\/dashboard/);
  await ready(page, '/tutor/classes');
  await expect(main(page)).toContainText('Class scheduling is not connected yet');
  await expect(main(page).getByRole('link', { name: 'Manage availability' })).toBeVisible();
  await both(page, 'classes');
});

test('assignments: the tutor’s own assignments with their real submission counts', async ({ page }) => {
  await logIn(page, 'tutor', /\/tutor\/dashboard/);
  await ready(page, '/tutor/assignments');
  const row = main(page).getByRole('row').filter({ hasText: 'Number patterns' });
  await expect(row).toContainText('Algebra Basics');
  await expect(card(page, 'Pending evaluations')).toContainText(/[1-9]/);
  await expect(card(page, 'Evaluated submissions')).toContainText(/[1-9]/); // Warm-up quiz
  await expect(main(page)).not.toContainText('EVALUATOR-PRIVATE-NOTE');
  await both(page, 'assignments');
});

test('profile shows the tutor’s own details and no editable administrative fields', async ({ page }) => {
  await logIn(page, 'tutor', /\/tutor\/dashboard/);
  await ready(page, '/tutor/profile');
  await expect(main(page)).toContainText('tutor@example.test');
  await expect(main(page)).toContainText(/Pending|Not submitted for verification/);
  await expect(main(page)).toContainText('Mathematics'); // subject of the linked course
  await expect(main(page).getByRole('link', { name: 'Edit profile' }).first()).toHaveAttribute('href', '/tutor/profile/edit');
  await expect(main(page).getByRole('textbox')).toHaveCount(0);
  await both(page, 'profile');
  await ready(page, '/tutor/settings');
  await expect(page).toHaveURL(/\/tutor\/settings/);
  await both(page, 'settings');
});

test('notifications: the tutor’s own inbox, empty here', async ({ page }) => {
  await logIn(page, 'tutor', /\/tutor\/dashboard/);
  await ready(page, '/tutor/notifications');
  await expect(main(page)).toContainText(/no notifications/i);
  await expect(main(page)).not.toContainText('Welcome to your course'); // that one belongs to the student
  await both(page, 'notifications');
});

test('role protection: other roles are turned away from tutor routes and the tutor from others', async ({ browser }) => {
  test.setTimeout(240000);
  for (const [who, expected] of [['student', /\/student\/dashboard/], ['parent', /\/parent\/dashboard/], ['admin', /\/admin\/dashboard/]] as const) {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    await logIn(page, who, expected);
    for (const route of ['/tutor/dashboard', '/tutor/students', '/tutor/assignments']) {
      await page.goto(route);
      await expect(page).toHaveURL(expected);
    }
    await ctx.close();
  }
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await logIn(page, 'tutor', /\/tutor\/dashboard/);
  await page.goto('/admin/dashboard');
  await expect(page).toHaveURL(/\/tutor\/dashboard/);
  await page.goto('/student/courses');
  await expect(page).toHaveURL(/\/tutor\/dashboard/);
  await ctx.close();
  const anon = await browser.newContext();
  const p = await anon.newPage();
  await p.goto('/tutor/students');
  await expect(p).toHaveURL(/\/login\?next=/);
  await anon.close();
});

