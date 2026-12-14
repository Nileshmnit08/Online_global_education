import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

/**
 * Assignments and assessments against a real API, on a schema with migration 0030 applied and every
 * foreign key in place. Skipped unless E2E_ASSESS_IDS points to the seeded ids. Use a disposable
 * database only.
 *
 * Expected data: the exams of exam-seeded, plus "History test": submitted, released, and since closed.
 */
const seed = process.env.E2E_ASSESS_IDS;
test.skip(!seed, 'Set E2E_ASSESS_IDS and E2E_PASSWORD to run against a seeded disposable backend');
test.describe.configure({ mode: 'serial' });

const ids: Record<string, string> = seed ? JSON.parse(readFileSync(seed, 'utf8')) : {};
const shots = '../../docs/frontend/screenshots';

async function logIn(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/login');
  await page.getByLabel('Email or Mobile').fill('student@example.test');
  await page.getByLabel('Password', { exact: true }).fill(process.env.E2E_PASSWORD ?? '');
  await page.getByRole('button', { name: 'Log In' }).click();
  await expect(page).toHaveURL(/\/student\/dashboard/);
}

async function capture(page: Page, name: string) {
  await page.waitForLoadState('networkidle');
  await page.screenshot({ path: `${shots}/edu-web-019-${name}-desktop.png`, fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: `${shots}/edu-web-019-${name}-mobile.png`, fullPage: true });
  await page.setViewportSize({ width: 1440, height: 900 });
}

test('the dashboard and the two lists show this student’s own work', async ({ page }) => {
  await logIn(page);
  const main = page.getByRole('main');
  await expect(main.getByRole('group', { name: 'Assessments', exact: true })).toBeVisible();
  await expect(main.getByRole('link', { name: /History test/ })).toBeVisible();
  await capture(page, 'dashboard');

  await page.goto('/student/assignments');
  const summary = page.getByRole('region', { name: 'Assignment summary' });
  for (const text of ['5Total', '3Pending', '1Submitted', '1Evaluated', '1Overdue']) await expect(summary).toContainText(text);
  await expect(page.getByText(/PRIVATE-B/)).toHaveCount(0);
  await capture(page, 'assignments');

  await page.goto('/student/examinations');
  await expect(main.getByRole('button', { name: /Results Available \([1-9]/ })).toBeVisible();
  await expect(page.getByText(/PRIVATE-B/)).toHaveCount(0);
  await capture(page, 'assessments');
});

test('a written answer can be drafted and submitted', async ({ page }) => {
  await logIn(page);
  await page.goto(`/student/assignments/${ids.assignmentNew}`);
  await capture(page, 'assignment-details');
  await page.getByRole('link', { name: 'Submit Assignment' }).click();
  await page.getByLabel('Written answer').fill('x = 4, because 2x + 3 = 11.');
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.getByText('Draft saved. It has not been submitted.')).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Written answer')).toHaveValue('x = 4, because 2x + 3 = 11.');
  await capture(page, 'written-answer');
  await page.getByRole('button', { name: 'Review and submit' }).click();
  await page.getByRole('button', { name: 'Confirm submission' }).click();
  await expect(page.getByText('Submission received')).toBeVisible();
  await capture(page, 'submission-received');
});

test('an attempt can be resumed from the list and shows its progress', async ({ page }) => {
  await logIn(page);
  const main = page.getByRole('main');
  await page.goto(`/student/examinations/${ids.examOpen}/instructions`);
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Start Examination' }).click();
  await main.getByRole('radio', { name: 'Mitochondrion' }).check();
  await expect(page.getByRole('status').filter({ hasText: 'All answers saved' })).toBeVisible();
  await capture(page, 'player');

  await page.goto('/student/examinations');
  await main.getByRole('link', { name: 'Resume Chemistry unit test' }).click();
  await expect(main.getByRole('radio', { name: 'Mitochondrion' })).toBeChecked();
});

test('answers stay back while the paper is open and are released once it has closed', async ({ page }) => {
  await logIn(page);
  const main = page.getByRole('main');
  const bodies: string[] = [];
  page.on('response', async (r) => {
    if (/\/api\/v1\/(examination-attempts\/|students\/me\/examinations)/.test(r.url())) bodies.push(await r.text().catch(() => ''));
  });

  await page.goto(`/student/examinations/results/${ids.attemptDone}`);
  await expect(main.getByRole('note')).toContainText('released after the examination closes');
  await expect(main.getByText('3.5 / 6')).toBeVisible();
  await capture(page, 'result-withheld');
  expect(bodies.length).toBeGreaterThan(0);
  expect(bodies.filter((b) => /correctOption|correctAnswer|EXPLANATION-SECRET|RUBRIC-SECRET|"isCorrect":(true|false)/.test(b))).toEqual([]);

  await page.goto(`/student/examinations/results/${ids.attemptClosed}`);
  await expect(main.getByRole('note')).toHaveCount(0);
  await expect(main.getByText('Correct answer: Mitochondrion')).toBeVisible();
  await expect(main.getByText('Explanation: EXPLANATION-SECRET').first()).toBeVisible();
  await expect(main.getByText('Correct', { exact: true }).first()).toBeVisible();
  await capture(page, 'result-released');

  await page.goto('/student/examinations/results');
  await expect(main.getByRole('row').filter({ hasText: 'History test' })).toBeVisible();
  await capture(page, 'results');
});
