import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

/**
 * Tutor course management against a real API with seeded data. Skipped unless E2E_SEED_IDS is set.
 * It WRITES: it creates a draft version of the Algebra course and edits it, so run it only on a
 * disposable database seeded by seed-student/content/submissions/tutor, and after the other seeded specs.
 */
const seed = process.env.E2E_SEED_IDS;
test.skip(!seed, 'Set E2E_SEED_IDS and E2E_PASSWORD to run against a seeded disposable backend');
test.describe.configure({ mode: 'serial' });
const ids = seed ? (JSON.parse(readFileSync(seed, 'utf8')) as Record<string, string>) : {};
const shots = '../../docs/frontend/screenshots';
const course = `/tutor/courses/${ids.algebra}`;

async function logIn(page: Page, who = 'tutor') {
  const home = new RegExp(`/${who}/dashboard`);
  for (let attempt = 0; attempt < 5; attempt++) {
    await page.goto('/login');
    await page.getByLabel('Email or Mobile').fill(`${who}@example.test`);
    await page.getByLabel('Password', { exact: true }).fill(process.env.E2E_PASSWORD ?? '');
    await page.getByRole('button', { name: 'Log In' }).click();
    await Promise.race([page.waitForURL(home, { timeout: 15000 }).catch(() => undefined), page.getByRole('alert').filter({ hasText: /Too Many Requests/ }).waitFor({ timeout: 15000 }).catch(() => undefined)]);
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
  await page.screenshot({ path: `${shots}/edu-web-009-${name}-desktop.png`, fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await noOverflow(page);
  await page.screenshot({ path: `${shots}/edu-web-009-${name}-mobile.png`, fullPage: true });
  await page.setViewportSize({ width: 1440, height: 900 });
};

test('my courses links to the course and details come from the API', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await logIn(page);
  await ready(page, '/tutor/courses');
  await expect(main(page).getByLabel('Academic level')).toBeVisible();
  await both(page, 'courses');
  await main(page).getByRole('link', { name: /View course\s*:\s*Algebra Basics/ }).click();
  await expect(page).toHaveURL(new RegExp(`${ids.algebra}$`));
  await page.waitForLoadState('networkidle');
  await expect(main(page).getByRole('heading', { name: 'Algebra Basics' }).first()).toBeVisible();
  await expect(main(page)).toContainText('Mathematics');
  await expect(main(page)).toContainText('Version 1 · published');
  const stat = (label: string) => main(page).getByText(label, { exact: true }).locator('xpath=ancestor::div[contains(@class,"rounded-2xl")][1]');
  await expect(stat('Modules')).toContainText('1');
  await expect(stat('Lessons')).toContainText('2');
  await expect(stat('Enrolled students')).toContainText('1');
  for (const name of ['Manage curriculum', 'Manage materials', 'View students', 'Preview course']) await expect(main(page).getByRole('link', { name })).toBeVisible();
  await both(page, 'details');
});

test('a course that is not linked to this tutor cannot be opened, and nothing is requested for it', async ({ page }) => {
  await logIn(page);
  const requests: string[] = [];
  page.on('request', (r) => { if (r.url().includes(ids.biology) && r.url().includes('/api/v1/')) requests.push(`${r.method()} ${new URL(r.url()).pathname}`); });
  for (const tab of ['', '/curriculum', '/materials', '/students', '/preview']) {
    await ready(page, `/tutor/courses/${ids.biology}${tab}`);
    await expect(main(page)).toContainText('This course is not available to you');
    await expect(main(page).getByRole('button', { name: /Create draft|Add module/ })).toHaveCount(0);
  }
  expect(requests.filter((r) => !r.startsWith('GET /api/v1/courses/' + ids.biology) || r.includes('/modules'))).toEqual([]);
  // Even when the page is bypassed, the API refuses the write
  const status = await page.evaluate(async (id) => {
    const refresh = await fetch('/api/v1/identity/refresh', { method: 'POST', credentials: 'include' });
    const token = (await refresh.json()).data?.accessToken;
    const r = await fetch(`/api/v1/courses/${id}/modules`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ title: 'Not mine' }) });
    return r.status;
  }, ids.biology);
  expect(status).toBe(403);
});

test('students tab lists the enrolled student by name, with enrolment and progress and no contact details', async ({ page }) => {
  await logIn(page);
  await ready(page, `${course}/students`);
  await expect(main(page).getByRole('row')).toHaveCount(2);
  await expect(main(page)).toContainText('Demo Student');
  await expect(main(page)).toContainText('2 of 2');
  await expect(main(page)).toContainText('no contact details');
  await expect(main(page)).not.toContainText(/student@example|Second Student/);
  await main(page).getByLabel('Search by name or student ID').fill('ffffffff');
  await expect(main(page).getByText('No students match this search')).toBeVisible();
  await both(page, 'students');
});

test('curriculum: published version is read-only until a draft copy is made', async ({ page }) => {
  await logIn(page);
  await ready(page, `${course}/curriculum`);
  await expect(main(page)).toContainText('Published version 1 is read-only');
  await expect(main(page).getByRole('button', { name: /Add module|Delete module|Edit module/ })).toHaveCount(0);
  await expect(main(page)).toContainText('Module one');
  await expect(main(page)).toContainText('no chapter level');
  await both(page, 'curriculum-readonly');
  const created = page.waitForResponse((r) => r.url().endsWith(`/courses/${ids.algebra}/versions`) && r.request().method() === 'POST');
  await main(page).getByRole('button', { name: 'Create draft to edit' }).click();
  expect((await created).status()).toBe(201);
  await expect(main(page)).toContainText('draft version 2');
  await expect(main(page)).toContainText('Module one'); // cloned from the published version
  await expect(main(page)).toContainText('Algebra Basics lesson 1');
});

test('curriculum: modules and lessons are validated, saved, ordered and deleted only after confirmation', async ({ page }) => {
  await logIn(page);
  await ready(page, `${course}/curriculum`);
  // Add a module: validation first, then the API
  await main(page).getByRole('button', { name: 'Add module' }).click();
  const form = main(page).getByRole('form', { name: 'Module' });
  await form.getByRole('button', { name: 'Add module' }).click();
  await expect(form.getByText('Enter a module title.')).toBeVisible();
  await form.getByLabel('Module title').fill('Quadratics');
  await form.getByLabel('Estimated minutes').fill('abc');
  await form.getByRole('button', { name: 'Add module' }).click();
  await expect(form.getByText(/whole number/)).toBeVisible();
  await form.getByLabel('Estimated minutes').fill('45');
  const made = page.waitForResponse((r) => r.url().endsWith(`/courses/${ids.algebra}/modules`) && r.request().method() === 'POST');
  await form.getByRole('button', { name: 'Add module' }).click();
  expect((await made).status()).toBe(201);
  await expect(main(page).getByRole('button', { name: /^Quadratics Module/ })).toBeVisible();

  // Add a lesson to it
  await main(page).getByRole('button', { name: 'Add lesson to Quadratics' }).click();
  const lf = main(page).getByRole('form', { name: 'Lesson' });
  await lf.getByRole('button', { name: 'Add lesson' }).click();
  await expect(lf.getByText('Enter a lesson title.')).toBeVisible();
  await lf.getByLabel('Lesson title').fill('Completing the square');
  await lf.getByLabel('Learning objectives').fill('Factorise\nSolve');
  await lf.getByRole('button', { name: 'Add lesson' }).click();
  await expect(main(page).getByText('1. Completing the square')).toBeVisible();

  // Edit it: only the changed field is sent
  const bodies: string[] = [];
  page.on('request', (r) => { if (r.method() === 'PATCH' && /\/lessons\//.test(r.url())) bodies.push(r.postData() ?? ''); });
  await main(page).getByRole('button', { name: 'Edit lesson Completing the square' }).click();
  await main(page).getByRole('form', { name: 'Lesson' }).getByLabel('Lesson title').fill('Completing squares');
  await main(page).getByRole('form', { name: 'Lesson' }).getByRole('button', { name: 'Save lesson' }).click();
  await expect(main(page).getByText('1. Completing squares')).toBeVisible();
  expect(bodies).toHaveLength(1);
  expect(JSON.parse(bodies[0])).toEqual({ title: 'Completing squares' });

  // Lesson order controls are off because the server fails that operation
  await expect(main(page).getByRole('button', { name: /Lesson order for Completing squares/ })).toBeDisabled();

  // Move the new module up: order is persisted
  await main(page).getByRole('button', { name: 'Move module Quadratics up' }).click();
  await expect(main(page).getByText('Module order updated.')).toBeVisible();
  await ready(page, `${course}/curriculum`);
  const titles = await main(page).getByRole('list', { name: 'Modules' }).getByRole('button', { expanded: true }).allInnerTexts();
  expect(titles[0]).toContain('Quadratics');
  await both(page, 'curriculum-draft');

  // Deleting asks first; cancelling changes nothing
  await main(page).getByRole('button', { name: 'Delete module Quadratics' }).click();
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toContainText('together with all of its lessons');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(main(page).getByRole('button', { name: /^Quadratics Module/ })).toBeVisible();
  await main(page).getByRole('button', { name: 'Delete module Quadratics' }).click();
  const gone = page.waitForResponse((r) => /\/modules\/[^/]+$/.test(r.url()) && r.request().method() === 'DELETE');
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
  expect((await gone).status()).toBe(200);
  await expect(main(page).getByRole('button', { name: /^Quadratics Module/ })).toHaveCount(0);
  // The published version is untouched
  await ready(page, `${course}`);
  await expect(main(page).getByText('Modules', { exact: true }).locator('xpath=ancestor::div[contains(@class,"rounded-2xl")][1]')).toContainText('1');
});

test('materials: listed with metadata, editable, attachable to a draft lesson; upload is explained as unavailable', async ({ page }) => {
  await logIn(page);
  await ready(page, `${course}/materials`);
  await expect(main(page)).toContainText('Uploading files is not available yet');
  await expect(main(page).getByRole('button', { name: /^Upload|Choose file/ })).toHaveCount(0);
  await expect(main(page).locator('input[type="file"]')).toHaveCount(0);
  const row = main(page).getByRole('listitem').filter({ hasText: 'Algebra worksheet' });
  await expect(row).toContainText('PDF');
  await expect(row).toContainText('Available');
  await expect(main(page).getByRole('listitem').filter({ hasText: 'UNSCANNED file' })).toContainText('Awaiting scan');
  await expect(main(page).getByRole('listitem').filter({ hasText: 'TUTOR-ONLY answer key' })).toContainText('Tutors only');
  await both(page, 'materials');
  // Edit the title; success only after the API answers
  await row.getByRole('button', { name: /Edit details of Algebra worksheet/ }).click();
  await row.getByLabel('Title').fill('Algebra worksheet (updated)');
  const saved = page.waitForResponse((r) => /\/resources\/[^/]+$/.test(r.url()) && r.request().method() === 'PATCH');
  await row.getByRole('button', { name: 'Save material' }).click();
  expect((await saved).status()).toBe(200);
  const updated = main(page).getByRole('listitem').filter({ hasText: 'Algebra worksheet (updated)' });
  await expect(updated.getByRole('status').filter({ hasText: 'Material saved.' })).toBeVisible();
  // Attach to a lesson of the draft, then remove it
  await updated.getByLabel(/Add Algebra worksheet \(updated\) to a lesson/).selectOption({ index: 1 });
  await updated.getByRole('button', { name: 'Add to lesson' }).click();
  await expect(updated.getByRole('status').filter({ hasText: 'Material added to the lesson.' })).toBeVisible();
  await updated.getByRole('button', { name: /^Remove from/ }).first().click();
  await expect(updated.getByRole('status').filter({ hasText: 'Material removed from the lesson.' })).toBeVisible();
  // Put the title back
  await updated.getByRole('button', { name: /Edit details of/ }).click();
  await updated.getByLabel('Title').fill('Algebra worksheet');
  await updated.getByRole('button', { name: 'Save material' }).click();
  await expect(main(page).getByRole('listitem').filter({ hasText: 'Algebra worksheet' }).first()).toBeVisible();
});

test('preview shows the published course as a student sees it and sends no writes', async ({ page }) => {
  await logIn(page);
  const writes: string[] = [];
  page.on('request', (r) => { if (r.method() !== 'GET' && r.url().includes('/api/v1/') && !r.url().includes('/identity/')) writes.push(`${r.method()} ${new URL(r.url()).pathname}`); });
  await ready(page, `${course}/preview`);
  await expect(main(page).getByRole('note')).toContainText('published version 1');
  await expect(main(page)).toContainText('Module 1: Module one');
  await expect(main(page)).toContainText('Algebra Basics lesson 1');
  await expect(main(page)).not.toContainText('Completing squares'); // draft edits are not shown
  await expect(main(page)).not.toContainText(/TUTOR-ONLY answer key|UNSCANNED file/);
  await expect(main(page)).not.toContainText('EVALUATOR-PRIVATE-NOTE');
  expect(writes).toEqual([]);
  await both(page, 'preview');
});
