import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

/**
 * EDU-WEB-010 against a real API with fixtures (seed-eval.js). Skipped unless E2E_EVAL_IDS points to its JSON.
 * Disposable database only. WRITES: it publishes one evaluation and requests one revision, so run it last on a
 * fresh database (fresh.ps1 then seed-eval.js).
 */
const seed = process.env.E2E_EVAL_IDS;
test.skip(!seed, 'Set E2E_EVAL_IDS, E2E_SEED_IDS and E2E_PASSWORD to run against a seeded disposable backend');
test.describe.configure({ mode: 'serial' });
const e = seed ? (JSON.parse(readFileSync(seed, 'utf8')) as Record<string, string>) : {};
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
  await page.screenshot({ path: `${shots}/edu-web-010-${name}-desktop.png`, fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await noOverflow(page);
  await page.screenshot({ path: `${shots}/edu-web-010-${name}-mobile.png`, fullPage: true });
  await page.setViewportSize({ width: 1440, height: 900 });
};
const card = (page: Page, label: string) => main(page).getByText(label, { exact: true }).locator('xpath=ancestor::div[contains(@class,"rounded-2xl")][1]');
const review = (id: string, assignment: string) => `/tutor/submissions/${id}?assignmentId=${assignment}`;
const evaluate = (id: string, assignment: string, tab = '') => `/tutor/submissions/${id}/evaluate?assignmentId=${assignment}${tab}`;

test('the dashboard and queue show this tutor’s real assignments and nothing of another tutor’s', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await logIn(page, 'tutor', /\/tutor\/dashboard/);
  await ready(page, '/tutor/assignments');
  await expect(card(page, 'Pending evaluations')).toContainText(/[1-9]/);
  const essay = main(page).getByRole('row').filter({ hasText: 'Essay review' });
  await expect(essay).toContainText('Algebra Basics');
  await expect(main(page).getByRole('row').filter({ hasText: 'Poster design' })).toBeVisible();
  await expect(main(page).getByText('Cells report')).toHaveCount(0); // the other tutor’s assignment
  await both(page, 'dashboard');
  await main(page).getByRole('button', { name: 'Revision requested' }).click();
  await expect(main(page).getByRole('row').filter({ hasText: 'Essay review' })).toBeVisible(); // one returned attempt
  await ready(page, '/tutor/assignments/pending');
  await expect(main(page).getByRole('row').filter({ hasText: 'Essay review' })).toHaveCount(2); // the on-time and the late submission
  await expect(main(page).getByRole('row').filter({ hasText: 'Essay review' }).first()).toContainText(/Student [0-9a-f]{8}/);
  await expect(main(page)).not.toContainText('Cells report');
  await both(page, 'pending');
  await ready(page, `/tutor/assignments/${e.essay}`);
  await expect(main(page)).toContainText('Allowed, up to 2 attempts');
  await both(page, 'assignment');
});

test('a submission opens with its answer, attempt history and files; files open only through the API', async ({ page }) => {
  await logIn(page, 'tutor', /\/tutor\/dashboard/);
  await ready(page, review(e.sPending, e.essay));
  await expect(main(page).getByTestId('written-answer')).toHaveText('Student A written answer for the essay review.');
  await expect(main(page)).toContainText('1 of 2');
  await expect(main(page).getByRole('button', { name: 'Open essay.pdf' })).toBeVisible();
  await expect(main(page)).toContainText('Word and PowerPoint files cannot be previewed');
  expect(await page.content()).not.toMatch(/edu-platform\.internal|sig=/);
  await both(page, 'review');
  // The pdf is clean: the API issues a short-lived link, so a tab opens. The storage host here is a placeholder.
  const popup = page.waitForEvent('popup');
  await main(page).getByRole('button', { name: 'Open essay.pdf' }).click();
  await popup.then((p) => p.close().catch(() => undefined));
  await expect(main(page)).toContainText('Opened in a new tab');
  expect(await page.content()).not.toMatch(/edu-platform\.internal|sig=/);
  // The image has not finished its security scan, so the API refuses it and the page says why
  await main(page).getByRole('button', { name: 'Open scan.png' }).click();
  await expect(main(page)).toContainText('security scan has not finished');
});

test('another tutor cannot read, evaluate or list this tutor’s work', async ({ browser }) => {
  test.setTimeout(240000);
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await logIn(page, 'tutor2', /\/tutor\/dashboard/);
  await ready(page, '/tutor/assignments');
  await expect(main(page).getByText('Essay review')).toHaveCount(0);
  await expect(main(page).getByRole('row').filter({ hasText: 'Cells report' })).toBeVisible();
  for (const path of [review(e.sPending, e.essay), evaluate(e.sPending, e.essay), `/tutor/assignments/${e.essay}`]) {
    await ready(page, path);
    await expect(main(page)).toContainText(/not authori[sz]ed/i);
    await expect(main(page)).not.toContainText('Student A written answer');
    await expect(main(page).getByRole('form')).toHaveCount(0);
  }
  await ready(page, '/tutor/submissions/' + e.sPending); // without the assignment id: not among this tutor’s own either
  await expect(main(page)).toContainText('unavailable');
  await ready(page, '/tutor/evaluations');
  await expect(main(page)).not.toContainText('Essay review');
  await ctx.close();
});

test('the real form refuses bad marks before anything is sent, and the submission is unchanged', async ({ page }) => {
  await logIn(page, 'tutor', /\/tutor\/dashboard/);
  await ready(page, evaluate(e.sLate, e.essay));
  const form = main(page).getByRole('form', { name: 'Evaluation form' });
  for (const [value, message] of [['-3', 'cannot be negative'], ['20.5', 'more than the maximum of 20'], ['x', 'must be a number'], ['', 'Enter the marks']] as const) {
    await form.getByLabel(/^Marks awarded/).fill(value);
    await form.getByRole('button', { name: 'Review and publish' }).click();
    await expect(form.getByRole('alert').filter({ hasText: message })).toBeVisible();
  }
  await both(page, 'evaluate');
  await ready(page, review(e.sLate, e.essay));
  await expect(main(page)).toContainText('Awaiting evaluation (late)');
  await expect(main(page).getByRole('link', { name: 'Start evaluation' })).toBeVisible();
});

test('publishing records the evaluation once, locks the submission and appears in the history', async ({ page }) => {
  await logIn(page, 'tutor', /\/tutor\/dashboard/);
  await ready(page, evaluate(e.sLate, e.essay));
  const form = main(page).getByRole('form', { name: 'Evaluation form' });
  await form.getByLabel(/^Marks awarded/).fill('15');
  await form.getByLabel('Feedback for the student').fill('Strong argument. Add more evidence next time.');
  await form.getByLabel(/^Private notes/).fill('INTERNAL-NOTE-ONLY-FOR-TUTOR');
  await form.getByRole('button', { name: 'Review and publish' }).click();
  await both(page, 'confirm');
  await page.getByRole('alertdialog').getByRole('button', { name: 'Publish evaluation' }).dblclick();
  await expect(main(page).getByRole('status').filter({ hasText: 'Evaluation published' })).toBeVisible();
  await expect(main(page)).toContainText('15 / 20 (75%)');
  await both(page, 'published');
  // Once published it cannot be evaluated again: no form, and the server would refuse a second one anyway
  await ready(page, evaluate(e.sLate, e.essay));
  await expect(main(page)).toContainText('This submission is already evaluated');
  await expect(main(page).getByRole('form')).toHaveCount(0);
  await ready(page, review(e.sLate, e.essay));
  await expect(main(page)).toContainText('Published: 15 / 20 (75%)');
  await expect(main(page)).toContainText('INTERNAL-NOTE-ONLY-FOR-TUTOR'); // the tutor’s own view
  // History: only this tutor’s evaluations, including the earlier draft that can no longer be completed
  await ready(page, '/tutor/evaluations');
  const published = main(page).getByRole('row').filter({ hasText: 'Essay review' });
  await expect(published).toContainText('15 / 20');
  await expect(published).toContainText('Published');
  await expect(main(page).getByRole('row').filter({ hasText: 'Graph sketching' })).toContainText('Draft');
  await expect(main(page).getByRole('row').filter({ hasText: 'Warm-up quiz' })).toHaveCount(0); // evaluated by an administrator, not this tutor
  await main(page).getByLabel('Evaluation status').selectOption('DRAFT');
  await expect(main(page).getByRole('row').filter({ hasText: 'Essay review' })).toHaveCount(0);
  await main(page).getByLabel('Evaluation status').selectOption('');
  await both(page, 'history');
  await published.getByRole('link', { name: /View evaluation/ }).click();
  await expect(main(page)).toContainText('Strong argument. Add more evidence next time.');
  await expect(main(page)).toContainText('Private notes (only you)');
  await both(page, 'evaluation');
});

test('a saved draft that the system cannot complete is explained, not offered', async ({ page }) => {
  await logIn(page, 'tutor', /\/tutor\/dashboard/);
  // Opened without the assignment id: the page finds the submission among the tutor's own assignments
  await ready(page, `/tutor/submissions/${e.sDraft}`);
  await expect(main(page)).toContainText('cannot edit or publish a saved draft');
  await expect(main(page).getByRole('link', { name: 'Start evaluation' })).toHaveCount(0);
});

test('revision: requested and recorded, with the earlier attempt kept; not offered when attempts are used up', async ({ page }) => {
  await logIn(page, 'tutor', /\/tutor\/dashboard/);
  await ready(page, evaluate(e.sPending, e.essay, '&tab=revision')); // student A already has two attempts of two
  await expect(main(page)).toContainText('used all 2 allowed attempts');
  await ready(page, evaluate(e.sPoster, e.poster, '&tab=revision'));
  const form = main(page).getByRole('form', { name: 'Revision request' });
  await form.getByLabel('Instructions for the student').fill('Add a title and a short caption to each section.');
  await form.getByRole('button', { name: 'Review and send' }).click();
  await both(page, 'revision');
  await page.getByRole('alertdialog').getByRole('button', { name: 'Request revision' }).click();
  await expect(main(page).getByRole('status').filter({ hasText: 'Revision requested' })).toBeVisible();
  await ready(page, review(e.sPoster, e.poster));
  await expect(main(page)).toContainText('Revision requested (open)');
  await expect(main(page)).toContainText('Add a title and a short caption');
  await expect(main(page)).toContainText('Poster idea from student A'); // the submission itself is untouched
  await expect(main(page).getByRole('link', { name: 'Start evaluation' })).toHaveCount(0);
});

test('the student sees the published marks and feedback, and never the private notes', async ({ browser }) => {
  test.setTimeout(240000);
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await logIn(page, 'student2', /\/student\/dashboard/);
  await ready(page, `/student/submissions/${e.sLate}`);
  await expect(main(page)).toContainText('Strong argument. Add more evidence next time.');
  await expect(main(page)).toContainText('15');
  await expect(main(page)).not.toContainText('INTERNAL-NOTE-ONLY-FOR-TUTOR');
  await ctx.close();
});

test('role protection: other roles cannot open the evaluation pages', async ({ browser }) => {
  test.setTimeout(240000);
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await logIn(page, 'student', /\/student\/dashboard/);
  for (const route of ['/tutor/assignments/pending', evaluate(e.sPending, e.essay), '/tutor/evaluations']) {
    await page.goto(route);
    await expect(page).toHaveURL(/\/student\/dashboard/);
  }
  await ctx.close();
});
