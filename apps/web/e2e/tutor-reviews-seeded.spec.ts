import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

/**
 * EDU-WEB-013 against a real API with clearly synthetic fixtures (seed-reviews.js on a disposable database; never
 * live data). Skipped unless E2E_REVIEW_IDS points to its JSON. It writes responses on the throwaway database only.
 */
const file = process.env.E2E_REVIEW_IDS;
test.skip(!file, 'Set E2E_REVIEW_IDS and E2E_PASSWORD to run against a seeded disposable backend');
test.describe.configure({ mode: 'serial' });
const ids = file ? (JSON.parse(readFileSync(file, 'utf8')) as Record<string, string>) : {};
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
  await page.screenshot({ path: `${shots}/edu-web-013-${name}-desktop.png`, fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await noOverflow(page);
  await page.screenshot({ path: `${shots}/edu-web-013-${name}-mobile.png`, fullPage: true });
  await page.setViewportSize({ width: 1440, height: 900 });
};
const stat = (page: Page, label: string) => main(page).getByText(label, { exact: true }).first().locator('xpath=ancestor::div[contains(@class,"rounded-2xl")][1]');
const cards = (page: Page) => main(page).getByRole('listitem').filter({ hasText: /Student: name not shown/ });

test('the overview is computed from the tutor’s ten published reviews only', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await logIn(page, 'tutor', /\/tutor\/dashboard/);
  await ready(page, '/tutor/performance');
  await expect(stat(page, 'Overall rating')).toContainText('3.8 / 5'); // 5+4+5+3+4+5+2+4+5+1 = 38 over 10
  await expect(stat(page, 'Total reviews')).toContainText('10');
  await expect(stat(page, 'Five-star reviews')).toContainText('4');
  await expect(stat(page, 'Five-star reviews')).toContainText('40%');
  await expect(stat(page, 'Student feedback')).toContainText('4');
  await expect(stat(page, 'Average class attendance')).toContainText('—');
  await expect(stat(page, 'Completed classes')).toContainText('0'); // confirmed by the class records: none is seeded
  await expect(main(page)).not.toContainText(/UNPUBLISHED-SECRET|OTHER-TUTOR/);
  await expect(main(page)).toContainText('Students rate “Punctuality” lower than “Clarity”');
  await both(page, 'performance');
});

test('the list shows published reviews only, with no student identity, and filters work', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await logIn(page, 'tutor', /\/tutor\/dashboard/);
  await ready(page, '/tutor/reviews');
  await expect(cards(page)).toHaveCount(10);
  await expect(page.locator('body')).not.toContainText(/UNPUBLISHED-SECRET|OTHER-TUTOR|student@example|student2@example|Second Student/);
  await expect(cards(page).filter({ has: page.getByText('SEEDED-TEST-REVIEW p1', { exact: true }) })).toBeVisible();
  await main(page).getByLabel('Rating', { exact: true }).selectOption('5');
  await expect(cards(page)).toHaveCount(4);
  await main(page).getByLabel('Rating', { exact: true }).selectOption('');
  await main(page).getByLabel('Your response').selectOption('RESPONDED');
  await expect(cards(page)).toHaveCount(1);
  await expect(cards(page).first()).toContainText('SEEDED-TEST-REVIEW p4');
  await main(page).getByLabel('Your response').selectOption('');
  await main(page).getByLabel('Sort by').selectOption('LOWEST');
  await expect(cards(page).first()).toContainText('Went too fast');
  await main(page).getByLabel('Sort by').selectOption('NEWEST');
  await both(page, 'reviews');
});

test('a response is saved by the real API, survives a reload, and editing replaces it', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await logIn(page, 'tutor', /\/tutor\/dashboard/);
  await ready(page, `/tutor/reviews/${ids.p7}`);
  await expect(main(page)).toContainText('SEEDED-TEST-REVIEW p7');
  await main(page).getByLabel('Your response').fill('Thank you, I will pace the sessions better.');
  await main(page).getByRole('button', { name: 'Publish response' }).click();
  await expect(main(page).getByRole('status').filter({ hasText: 'Response published.' })).toBeVisible();
  await ready(page, `/tutor/reviews/${ids.p7}`);
  await expect(main(page).getByText('Thank you, I will pace the sessions better.').first()).toBeVisible();
  await both(page, 'review-response');
  await main(page).getByLabel('Edit your response').fill('Edited: thank you for the honest feedback.');
  await main(page).getByRole('button', { name: 'Update response' }).click();
  await expect(main(page).getByRole('status').filter({ hasText: 'Response updated.' })).toBeVisible();
  await ready(page, `/tutor/reviews/${ids.p7}`);
  await expect(main(page)).toContainText('Edited: thank you for the honest feedback.');
  await expect(main(page)).not.toContainText('I will pace the sessions better.');
  await ready(page, '/tutor/reviews');
  await expect(cards(page).filter({ has: page.getByText('SEEDED-TEST-REVIEW p7', { exact: true }) })).toContainText('You responded');
});

test('pending, rejected, hidden and another tutor’s reviews are simply not found', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await logIn(page, 'tutor', /\/tutor\/dashboard/);
  for (const k of ['pending', 'rejected', 'hidden', 'other']) {
    await ready(page, `/tutor/reviews/${ids[k]}`);
    await expect(main(page)).toContainText('Review not found', { timeout: 15000 });
    await expect(main(page)).not.toContainText(/UNPUBLISHED-SECRET|OTHER-TUTOR/);
    await expect(main(page).getByRole('textbox')).toHaveCount(0);
  }
  await both(page, 'review-not-found');
});

test('course performance and trends use real records and say what is unavailable', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await logIn(page, 'tutor', /\/tutor\/dashboard/);
  await ready(page, '/tutor/performance/courses');
  const rows = main(page).getByRole('row').filter({ has: page.getByRole('cell') });
  await expect(rows.first()).toBeVisible();
  await expect(rows.first().getByRole('cell').nth(2)).toHaveText('—'); // reviews are not linked to courses
  await expect(rows.first().getByRole('cell').nth(4)).toHaveText('—'); // no class records
  await expect(main(page)).not.toContainText(/Second Tutor|tutor2/);
  await both(page, 'courses');
  await ready(page, '/tutor/performance/trends');
  await expect(main(page).locator('figcaption', { hasText: 'Average rating by month' })).toBeVisible();
  await expect(main(page)).toContainText('Attendance trend is not available');
  await both(page, 'trends');
});

test('a second tutor sees only their own review and cannot open or answer the first tutor’s', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await logIn(page, 'tutor2', /\/tutor\/dashboard/);
  await ready(page, '/tutor/reviews');
  await expect(cards(page)).toHaveCount(1);
  await expect(main(page)).toContainText('OTHER-TUTOR-REVIEW-SECRET');
  await expect(main(page)).not.toContainText(/SEEDED-TEST-REVIEW/);
  await ready(page, `/tutor/reviews/${ids.p1}`);
  await expect(main(page)).toContainText('Review not found', { timeout: 15000 });
  await expect(main(page)).not.toContainText('SEEDED-TEST-REVIEW');
});

test('a student account cannot open the tutor review pages', async ({ page }) => {
  await logIn(page, 'student', /\/student\/dashboard/);
  for (const path of ['/tutor/reviews', `/tutor/reviews/${ids.p1}`, '/tutor/performance', '/tutor/performance/trends']) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/student\/dashboard/);
  }
});




