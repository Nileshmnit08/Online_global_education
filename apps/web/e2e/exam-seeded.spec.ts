import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

/**
 * Examinations against a real API with seeded data. Skipped unless E2E_EXAM_IDS points to the JSON
 * written by seed-exams.js. Use a disposable database only: it starts and submits attempts.
 * Migration 0030 must be applied, otherwise every start fails on a student foreign key.
 *
 * Expected data: student@ has "Chemistry unit test" (open, 9 questions of every supported type),
 * "Physics test" (submitted, marked and released), "Maths test" (submitted, not released), "Future
 * test" and "Past test". student2@ has "PRIVATE-B exam" with a started attempt. seed-student.js adds "Mid-term mathematics" (upcoming, shared).
 */
const seed = process.env.E2E_EXAM_IDS;
test.skip(!seed, 'Set E2E_EXAM_IDS and E2E_PASSWORD to run against a seeded disposable backend');
test.describe.configure({ mode: 'serial' });

const ids: Record<string, string> = seed ? JSON.parse(readFileSync(seed, 'utf8')) : {};
const shots = '../../docs/frontend/screenshots';
const KEYS = /correctOption|correctAnswer|correctValue|acceptedAnswers|correctOrder|EXPLANATION-SECRET|RUBRIC-SECRET/;

async function logIn(page: Page, email = 'student@example.test') {
  await page.goto('/login');
  await page.getByLabel('Email or Mobile').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(process.env.E2E_PASSWORD ?? '');
  await page.getByRole('button', { name: 'Log In' }).click();
  await expect(page).toHaveURL(/\/student\/dashboard/);
}
const logOut = async (page: Page) => {
  await page.getByRole('button', { name: 'Account menu' }).click();
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page).toHaveURL(/\/login/);
};
const noOverflow = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

async function capture(page: Page, name: string) {
  await page.waitForLoadState('networkidle');
  await page.screenshot({ path: `${shots}/edu-web-005-${name}-desktop.png`, fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await noOverflow(page);
  await page.screenshot({ path: `${shots}/edu-web-005-${name}-mobile.png`, fullPage: true });
  await page.setViewportSize({ width: 1440, height: 900 });
}

test('list, details and instructions show this student’s own examinations', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await logIn(page);
  const main = page.getByRole('main');
  await page.goto('/student/examinations');
  const titles = main.getByRole('listitem').getByRole('heading');
  await expect(titles).toHaveCount(6);
  expect((await titles.allTextContents()).sort()).toEqual(['Chemistry unit test', 'Future test', 'Maths test', 'Mid-term mathematics', 'Past test', 'Physics test']);
  await expect(page.getByText(/PRIVATE-B/)).toHaveCount(0);
  await expect(main.getByRole('button', { name: 'Available Now (3)' })).toBeVisible();
  await expect(main.getByRole('button', { name: 'Upcoming (2)' })).toBeVisible();
  await expect(main.getByRole('button', { name: 'Closed (1)' })).toBeVisible();
  await capture(page, 'list');

  await page.goto(`/student/examinations/${ids.examOpen}`);
  await expect(main.getByText('Total questions')).toBeVisible();
  await expect(main.getByText('Some questions lose up to 0.5 mark(s) for a wrong answer')).toBeVisible();
  await expect(main.getByText('Algebra Basics')).toBeVisible();
  await capture(page, 'details');

  await main.getByRole('link', { name: 'Read instructions' }).click();
  await expect(main.getByRole('button', { name: 'Start Examination' })).toBeDisabled();
  await capture(page, 'instructions');
});

test('taking an examination: start, answer, reload, submit', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await logIn(page);
  const seen: string[] = [];
  page.on('response', async (r) => {
    if (/\/api\/v1\/(examinations\/[^/]+\/start|examination-attempts\/[^/]+)$/.test(r.url()) && r.request().method() !== 'PUT') seen.push(await r.text().catch(() => ''));
  });

  await page.goto(`/student/examinations/${ids.examOpen}/instructions`);
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Start Examination' }).click();
  await expect(page).toHaveURL(new RegExp(`/${ids.examOpen}/attempt\\?attempt=`));
  const main = page.getByRole('main');
  await expect(main.getByText('Which organelle makes energy?')).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Student navigation' })).toHaveCount(0);
  const timer = async () => (await page.getByRole('timer').textContent())!.trim();
  expect(await timer()).toMatch(/^(30:00|29:\d\d)$/); // the server's 30 minutes, not a browser guess
  await capture(page, 'player');

  const next = main.getByRole('button', { name: /Next/ });
  await main.getByRole('radio', { name: 'Mitochondrion' }).check();
  await next.click();
  await main.getByRole('checkbox', { name: '2' }).check();
  await main.getByRole('checkbox', { name: '7' }).check();
  await next.click();
  await main.getByRole('radio', { name: 'True' }).check();
  await next.click();
  await main.getByRole('textbox').fill('42');
  await next.click();
  await main.getByRole('textbox').fill('mitosis');
  await next.click();
  await main.getByRole('textbox').fill('Movement of water across a membrane.');
  await next.click();
  await main.getByRole('textbox').fill('Plants turn light into chemical energy.');
  await next.click();
  await main.getByRole('combobox').first().selectOption('Hydrogen');
  await main.getByRole('combobox').nth(1).selectOption('Oxygen');
  await next.click();
  await main.getByRole('button', { name: 'Keep this order' }).click();
  await expect(page.getByText('9 of 9 answered')).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'All answers saved' })).toBeVisible();

  // A reload carries on from the server's record, with the same deadline.
  const before = await timer();
  await page.reload();
  await expect(page.getByText('9 of 9 answered')).toBeVisible();
  await page.getByRole('navigation', { name: 'Question navigation' }).getByRole('button', { name: /Question 1,/ }).click();
  await expect(main.getByRole('radio', { name: 'Mitochondrion' })).toBeChecked();
  const after = await timer();
  expect(after <= before).toBe(true);
  await capture(page, 'player-answered');

  expect(seen.length).toBeGreaterThan(0);
  expect(seen.filter((body) => KEYS.test(body)), 'answer key in an in-progress attempt').toEqual([]);
  await expect(page.getByText(/correct answer|explanation|rubric/i)).toHaveCount(0);

  await page.getByRole('button', { name: 'Submit', exact: true }).click();
  await expect(main.getByRole('heading', { name: 'Check before you submit' })).toBeVisible();
  await capture(page, 'review');
  await main.getByRole('button', { name: 'Confirm and submit' }).click();
  await expect(page.getByRole('heading', { name: 'Examination submitted' })).toBeVisible();
  await expect(page.getByText(/Submitted:/)).toBeVisible();
  await expect(page.getByText('Results pending')).toBeVisible(); // a descriptive answer is waiting for the tutor
  await capture(page, 'submitted');

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Examination submitted' })).toBeVisible();
  await expect(page.getByRole('radio')).toHaveCount(0);
});

test('results show only when released', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await logIn(page);
  const main = page.getByRole('main');
  await page.goto(`/student/examinations/results/${ids.attemptDone}`);
  await expect(main.getByText('Physics test')).toBeVisible();
  await expect(main.getByText('3.5 / 6')).toBeVisible();
  await expect(main.getByText('58.33%')).toBeVisible();
  await expect(main.getByText('Not passed').first()).toBeVisible(); // the platform compared 3.5 with the passing marks of 5
  // The paper is still open, so the score is shown but not which answers were right.
  await expect(main.getByRole('note')).toContainText('released after the examination closes');
  await expect(main.getByText(/^(Correct|Incorrect|Awarded)$/)).toHaveCount(0);
  await expect(page.getByText(/EXPLANATION-SECRET|RUBRIC-SECRET|Correct answer:/)).toHaveCount(0);
  await capture(page, 'result');

  await page.goto(`/student/examinations/results/${ids.attemptWaiting}`);
  await expect(page.getByRole('heading', { name: 'Results pending' })).toBeVisible();
  await expect(page.getByText(/Marks obtained/)).toHaveCount(0);
  await capture(page, 'result-pending');

  await page.goto('/student/examinations/results');
  await expect(page.getByText('Results counted')).toBeVisible();
  await expect(main.getByRole('row').filter({ hasText: 'Physics test' })).toContainText('3.5 / 6');
  await expect(main.getByRole('row').filter({ hasText: 'Maths test' })).toContainText('Pending');
  await capture(page, 'results');
});

test('one student cannot open another’s examinations, attempts or results', async ({ page }) => {
  await logIn(page);
  for (const path of [
    `/student/examinations/${ids.examOfB}`, `/student/examinations/${ids.examOfB}/instructions`,
    `/student/examinations/${ids.examOfB}/attempt?attempt=${ids.attemptOfB}`, `/student/examinations/results/${ids.attemptOfB}`,
  ]) {
    await page.goto(path);
    await expect(page.getByRole('heading', { name: /You don’t have access to this/ })).toBeVisible();
    await expect(page.getByText(/PRIVATE-B/)).toHaveCount(0);
  }
  await logOut(page);

  await logIn(page, 'student2@example.test');
  await page.goto('/student/examinations');
  const heads = page.getByRole('main').getByRole('listitem').getByRole('heading');
  await expect(heads).toHaveCount(2);
  // Hers only. The mid-term is also aimed at her, but it belongs to Algebra, a course she is not enrolled on (EDU-E2E-002 D6).
  expect((await heads.allTextContents()).sort()).toEqual(['PRIVATE-B chemistry test', 'PRIVATE-B exam']);
  for (const path of [
    `/student/examinations/${ids.examDone}/attempt?attempt=${ids.attemptDone}`, `/student/examinations/results/${ids.attemptDone}`,
    `/student/examinations/${ids.examOpen}/instructions`,
  ]) {
    await page.goto(path);
    await expect(page.getByRole('heading', { name: /You don’t have access to this/ })).toBeVisible();
    await expect(page.getByText(/Physics test|Chemistry unit test|Movement of water/)).toHaveCount(0);
  }
});
