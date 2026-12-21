import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

/**
 * Student analytics against a real API with seeded data. Skipped unless E2E_SEED_IDS points to the
 * JSON written by the seeding step. Run it on a freshly seeded disposable database BEFORE the other
 * seeded specs, which change the data (they complete a lesson and submit an assignment).
 *
 * Expected for student@: two courses (2 of 2 and 0 of 18 required lessons = 10%), five assignments
 * (three not yet handed in, one of them overdue; one submitted; one evaluated 8/10 and released),
 * no released examination result. Attendance has no source at all.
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

const card = (page: Page, label: string) => page.getByRole('main').getByText(label, { exact: true }).locator('xpath=ancestor::div[contains(@class,"rounded-2xl")][1]');
const ready = async (page: Page, path: string) => {
  await page.goto(path);
  await page.waitForLoadState('networkidle');
  await expect(page.getByRole('status').filter({ hasText: /^Loading/ })).toHaveCount(0);
};
const noOverflow = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

test('analytics show this student’s own recorded figures', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (r) => { if (r.url().includes('/api/v1/')) requests.push(new URL(r.url()).pathname); });
  await page.setViewportSize({ width: 1440, height: 900 });
  await logIn(page);
  await ready(page, '/student/analytics');

  await expect(card(page, 'Overall progress')).toContainText('10%');
  await expect(card(page, 'Overall progress')).toContainText('2 of 20 required lessons');
  await expect(card(page, 'Assignments evaluated')).toContainText('1');
  await expect(card(page, 'Assignments evaluated')).toContainText('of 5');
  await expect(card(page, 'Average exam score')).toContainText('—');
  await expect(card(page, 'Average exam score')).toContainText('No results released yet');
  await expect(card(page, 'Attendance rate')).toContainText('not recorded');
  await expect(page.getByText(/PRIVATE-B|Second Student/)).toHaveCount(0);
  await page.screenshot({ path: `${shots}/edu-web-006-overview-desktop.png`, fullPage: true });

  await ready(page, '/student/analytics/academic-performance');
  const main = page.getByRole('main');
  await expect(main.getByText('Submitted', { exact: true }).locator('xpath=ancestor::div[contains(@class,"rounded-2xl")][1]')).toContainText('2'); // submitted + evaluated; drafts excluded
  await expect(main.getByText('Pending', { exact: true }).locator('xpath=ancestor::div[contains(@class,"rounded-2xl")][1]')).toContainText('3');
  await expect(main.getByText('Overdue', { exact: true }).locator('xpath=ancestor::div[contains(@class,"rounded-2xl")][1]')).toContainText('1');
  await expect(main.getByText('Average mark', { exact: true }).locator('xpath=ancestor::div[contains(@class,"rounded-2xl")][1]')).toContainText('80%'); // 8 / 10, the only released mark
  await expect(main.getByText('No examination results released')).toBeVisible();
  await page.screenshot({ path: `${shots}/edu-web-006-performance-desktop.png`, fullPage: true });

  await ready(page, '/student/analytics/course-progress');
  await expect(main.getByRole('link', { name: 'Algebra Basics' })).toBeVisible();
  await expect(main.getByRole('link', { name: 'Biology of Cells' })).toBeVisible();
  await page.screenshot({ path: `${shots}/edu-web-006-courses-desktop.png`, fullPage: true });

  await ready(page, '/student/analytics/attendance');
  // EDU-TUTOR-E2E-004: attendance comes from the class registers; with none marked it says so rather than showing 0%.
  await expect(main.getByText('Attendance rate', { exact: true }).locator('xpath=ancestor::div[contains(@class,"rounded-2xl")][1]')).toContainText(/No classes marked yet|\d+ of \d+ marked classes attended/);
  await expect(main).not.toContainText('Attendance is not recorded yet');
  await page.screenshot({ path: `${shots}/edu-web-006-attendance-desktop.png`, fullPage: true });

  await ready(page, '/student/analytics/reports');
  const report = page.getByRole('article', { name: 'Academic progress report' });
  await expect(report).toContainText('student@example.test');
  await expect(report).toContainText('10% (2 of 20 required lessons)');
  await expect(report).toContainText('1 of 5');
  await page.screenshot({ path: `${shots}/edu-web-006-report-desktop.png`, fullPage: true });

  // Every analytics request is a "me" route: the browser never names a student.
  const analytics = [...new Set(requests.filter((p) => p.includes('/analytics/')))];
  expect(analytics).toEqual(['/api/v1/analytics/students/me/examinations']);

  for (const [name, path] of [['overview', '/student/analytics'], ['performance', '/student/analytics/academic-performance'], ['courses', '/student/analytics/course-progress'], ['report', '/student/analytics/reports']] as const) {
    await page.setViewportSize({ width: 390, height: 844 });
    await ready(page, path);
    await noOverflow(page);
    await page.screenshot({ path: `${shots}/edu-web-006-${name}-mobile.png`, fullPage: true });
  }
});

test('another student sees only their own analytics', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await logIn(page, 'student2@example.test');
  for (const path of ['/student/analytics', '/student/analytics/academic-performance', '/student/analytics/course-progress', '/student/analytics/reports']) {
    await ready(page, path);
    await expect(page.getByText(/Warm-up quiz|Cell diagram|Number patterns|Demo Student|student@example\.test/)).toHaveCount(0);
  }
  await ready(page, '/student/analytics');
  await expect(card(page, 'Overall progress')).not.toContainText('2 of 20');
});
