import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

/**
 * EDU-WEB-012 against a real API with fixtures (seed-eval.js on a fresh disposable database). Skipped unless
 * E2E_SEED_IDS and E2E_EVAL_IDS point to their JSON. READ ONLY: it never writes, so no attendance (none exists)
 * or any other student record is changed.
 */
const seed = process.env.E2E_SEED_IDS;
test.skip(!seed || !process.env.E2E_EVAL_IDS, 'Set E2E_SEED_IDS, E2E_EVAL_IDS and E2E_PASSWORD to run against a seeded disposable backend');
test.describe.configure({ mode: 'serial' });
const ids = seed ? (JSON.parse(readFileSync(seed, 'utf8')) as Record<string, string>) : {};
const shots = '../../docs/frontend/screenshots';
const label = (id: string) => `Student ${id.slice(0, 8)}`;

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
  await page.screenshot({ path: `${shots}/edu-web-012-${name}-desktop.png`, fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await noOverflow(page);
  await page.screenshot({ path: `${shots}/edu-web-012-${name}-mobile.png`, fullPage: true });
  await page.setViewportSize({ width: 1440, height: 900 });
};
const card = (page: Page, text: string) => main(page).getByText(text, { exact: true }).locator('xpath=ancestor::div[contains(@class,"rounded-2xl")][1]');

test('the tutor sees only the student enrolled in their own course, by name, with dashes for what is not recorded', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await logIn(page, 'tutor', /\/tutor\/dashboard/);
  await ready(page, '/tutor/students');
  const rows = main(page).getByRole('row').filter({ has: page.getByRole('cell') });
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('Demo Student');
  await expect(rows.first()).toContainText('Algebra Basics');
  await expect(main(page)).not.toContainText(label(ids.b)); // the other tutor's student
  await expect(main(page)).not.toContainText(/Second Student|student2@|student@example/);
  await expect(card(page, 'Total Students')).toContainText('1');
  await expect(card(page, 'Active Students')).toContainText('—');
  await expect(card(page, 'Attendance Rate')).toContainText('—');
  await expect(card(page, 'Pending Academic Activities')).toContainText(/[0-9]/);
  await main(page).getByLabel('Search by name, ID or course').fill('ffffffff');
  await expect(main(page).getByText('No students match these filters')).toBeVisible();
  await main(page).getByLabel('Search by name, ID or course').fill(ids.a.slice(0, 6));
  await expect(rows).toHaveCount(1);
  await main(page).getByLabel('Search by name, ID or course').fill('');
  await both(page, 'students');
});

test('the profile and progress page show only permitted, explained figures', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await logIn(page, 'tutor', /\/tutor\/dashboard/);
  await ready(page, `/tutor/students/${ids.a}`);
  await expect(main(page).getByRole('heading', { name: 'Demo Student' })).toBeVisible();
  await expect(main(page)).toContainText('Not shown to tutors');
  await expect(main(page)).toContainText('Course progress');
  await expect(main(page)).not.toContainText(/Overall performance|student@example|parent@/i);
  await expect(main(page).getByRole('heading', { name: 'Attention indicators' })).toBeVisible();
  await both(page, 'student-profile');
  await ready(page, `/tutor/students/${ids.a}/progress`);
  await expect(main(page)).toContainText('No overall score is shown');
  await expect(main(page)).toContainText('Not provided by the platform');
  await both(page, 'student-progress');
});

test('assignment history shows released marks only, never a draft evaluation', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await logIn(page, 'tutor', /\/tutor\/dashboard/);
  await ready(page, `/tutor/students/${ids.a}/assignments`);
  const graph = main(page).getByRole('row').filter({ hasText: 'Graph sketching' });
  await expect(graph).toContainText('Draft, not released');
  await expect(graph).toContainText('Not released');
  await expect(main(page)).not.toContainText('Draft feedback');
  await expect(main(page)).not.toContainText('6 / 10');
  await expect(main(page).getByRole('row').filter({ hasText: 'Essay review' }).first()).toBeVisible();
  await expect(graph.getByRole('link', { name: /Open/ })).toHaveAttribute('href', /\/tutor\/submissions\/[0-9a-f-]{36}\?assignmentId=/);
  await both(page, 'student-assignments');
});

test('examinations, attendance and activity are honest about what exists', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await logIn(page, 'tutor', /\/tutor\/dashboard/);
  await ready(page, `/tutor/students/${ids.a}/examinations`);
  await expect(main(page)).toContainText(/No examination results released|Results released/);
  await expect(main(page).getByRole('table')).toHaveCount(0);
  await both(page, 'student-examinations');
  await ready(page, `/tutor/students/${ids.a}/attendance`);
  // EDU-TUTOR-E2E-003/004: attendance is read from the tutor's class registers, through the report card.
  await expect(main(page)).toContainText(/No classes marked yet|% \(\d+ present, \d+ late, \d+ excused, \d+ absent of \d+\)/);
  await expect(main(page)).not.toContainText('Attendance is not recorded yet');
  await expect(main(page).getByRole('button', { name: /record|present|absent|save/i })).toHaveCount(0);
  await both(page, 'student-attendance');
  await ready(page, `/tutor/students/${ids.a}/activity`);
  await expect(main(page).getByRole('listitem').filter({ hasText: /Submitted|Evaluation released|Revision requested/ }).first()).toBeVisible();
  await expect(main(page)).toContainText('have no tutor-facing record');
  await both(page, 'student-activity');
});

test('a student of another tutor, and a student account, are both refused', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await logIn(page, 'tutor', /\/tutor\/dashboard/);
  for (const tab of ['', '/progress', '/assignments', '/examinations', '/attendance', '/activity']) {
    await ready(page, `/tutor/students/${ids.b}${tab}`);
    await expect(main(page)).toContainText(/outside your assigned academic scope/i);
    await expect(main(page)).not.toContainText(/Course progress|Graph sketching|Essay review/);
  }
  await ready(page, '/tutor/students/00000000-0000-4000-8000-000000000000');
  await expect(main(page).getByRole('alert')).toBeVisible();
  await both(page, 'other-student');
});

test('a second tutor with no linked courses sees no students and cannot open this tutor’s student', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await logIn(page, 'tutor2', /\/tutor\/dashboard/);
  await ready(page, '/tutor/students');
  await expect(main(page)).not.toContainText(label(ids.a));
  await expect(main(page)).not.toContainText('Demo Student');
  await ready(page, `/tutor/students/${ids.a}`);
  await expect(main(page)).toContainText(/outside your assigned academic scope|not available|not found/i);
  await expect(main(page)).not.toContainText('Course progress');
});

test('a student cannot open the tutor student pages', async ({ page }) => {
  await logIn(page, 'student', /\/student\/dashboard/);
  for (const path of ['/tutor/students', `/tutor/students/${ids.a}`, `/tutor/students/${ids.a}/attendance`]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/student\/dashboard/);
  }
});
