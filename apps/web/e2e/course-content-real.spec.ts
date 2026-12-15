import { expect, test, type Browser, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

/**
 * EDU-COURSE-005: module, lesson and material management in a browser against the REAL API and an isolated PostgreSQL.
 * No mocking. Skipped unless E2E_REAL_API=1 and E2E_COURSE_SEED names the seed JSON (synthetic accounts on a throwaway
 * database). The seed publishes a course (version 1); the tutor then edits a draft copy, sends it for review, and
 * an administrator approves and publishes it, after which students see it.
 */
test.skip(process.env.E2E_REAL_API !== '1' || !process.env.E2E_COURSE_SEED, 'Needs E2E_REAL_API=1 and E2E_COURSE_SEED');
test.describe.configure({ mode: 'serial' });

const seed = process.env.E2E_COURSE_SEED ? JSON.parse(readFileSync(process.env.E2E_COURSE_SEED, 'utf8')) : ({} as Record<string, string>);
const shots = '../../docs/evidence/EDU-COURSE-005';
const API = 'http://localhost:3000/api/v1';
const course = `/tutor/courses/${seed.courseId}`;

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

async function token(email: string): Promise<string> {
  const r = await fetch(`${API}/identity/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ identifier: email, password: seed.password }) });
  return (await r.json()).data.accessToken;
}
async function call(email: string, method: string, path: string, body?: unknown) {
  const r = await fetch(`${API}${path}`, { method, headers: { 'content-type': 'application/json', authorization: `Bearer ${await token(email)}` }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, data: (await r.json().catch(() => ({}))).data };
}

test('tutor dashboard shows subject, modules, lessons, content completion and the action buttons', async ({ browser }) => {
  const page = await session(browser, seed.tutor);
  await page.goto('/tutor/courses');
  const card = page.getByRole('listitem').filter({ hasText: seed.title });
  await expect(card).toBeVisible();
  await expect(card.getByText('Modules:')).toBeVisible();
  await expect(card.getByText('Content complete:')).toBeVisible();
  await expect(card.getByRole('link', { name: /Manage Content/ })).toBeVisible();
  await expect(card.getByRole('link', { name: /Preview Course/ })).toBeVisible();
  await page.screenshot({ path: `${shots}/01-tutor-dashboard.png`, fullPage: true });
  await page.context().close();
});

test('tutor edits a draft copy: adds a module, lessons, content, a link material, and reorders', async ({ browser }) => {
  const page = await session(browser, seed.tutor);
  await page.goto(`${course}/curriculum`);
  // The published version is read-only; a draft copy is needed.
  await expect(page.getByText(/Published version 1 is read-only/)).toBeVisible();
  await page.getByRole('button', { name: 'Create draft to edit' }).click();
  await expect(page.getByText(/You are editing/)).toBeVisible();

  await page.getByRole('button', { name: /Add module/ }).click();
  await page.getByLabel('Module title').fill('Applications');
  await page.getByLabel('Description').fill('Objectives: apply algebra to real problems.');
  await page.getByRole('button', { name: 'Add module', exact: true }).click();
  await expect(page.getByText('Applications').first()).toBeVisible();
  await page.screenshot({ path: `${shots}/02-module-created.png`, fullPage: true });

  for (const t of ['Word problems', 'Graphs']) {
    await page.getByRole('button', { name: /Add lesson to Applications/ }).click();
    await page.getByLabel('Lesson title').fill(t);
    await page.getByLabel('Estimated minutes').fill('20');
    await page.getByRole('button', { name: 'Add lesson', exact: true }).click();
    await expect(page.getByText(new RegExp(`\\d+\\. ${t}`))).toBeVisible();
  }
  // Reorder: move "Graphs" above "Word problems".
  await page.getByRole('button', { name: 'Move lesson Graphs up' }).click();
  await expect(page.getByText('Lesson order updated.')).toBeVisible();
  await expect(page.getByText(/1\. Graphs/)).toBeVisible();
  await page.screenshot({ path: `${shots}/03-module-with-lessons.png`, fullPage: true });

  // Lesson content.
  await page.getByRole('button', { name: 'Edit content of Graphs' }).click();
  await page.getByLabel('Lesson text').fill('Plot y = 2x + 1 and read the slope from the graph.');
  await page.getByLabel(/External link/).fill('https://example.test/graph-guide');
  await page.screenshot({ path: `${shots}/04-lesson-editor.png`, fullPage: true });
  await page.getByRole('button', { name: 'Save content' }).click();
  await expect(page.getByText('Lesson content saved.')).toBeVisible();

  // A script link is refused before it reaches the server.
  await page.getByRole('button', { name: 'Edit content of Word problems' }).click();
  await page.getByLabel(/External link/).fill('javascript:alert(1)');
  await page.getByRole('button', { name: 'Save content' }).click();
  await expect(page.getByText(/must start with http/)).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).click();

  // Material: a web link, attached to a lesson. File upload is reported unavailable.
  await page.goto(`${course}/materials`);
  await expect(page.getByText('Uploading files is not available yet')).toBeVisible();
  await page.getByLabel('Title', { exact: true }).first().fill('Graphing reference');
  await page.getByLabel('Web link').fill('https://example.test/reference');
  await page.getByRole('button', { name: 'Add link' }).click();
  await expect(page.getByText(/Link material created/)).toBeVisible();
  const row = page.getByRole('listitem').filter({ hasText: 'Graphing reference' });
  await row.getByLabel(/Add Graphing reference to a lesson/).selectOption({ label: 'Applications › Graphs' });
  await row.getByRole('button', { name: 'Add to lesson' }).click();
  await expect(row.getByText('Material added to the lesson.')).toBeVisible();
  await page.screenshot({ path: `${shots}/05-material-attached.png`, fullPage: true });

  await page.goto(`${course}/preview`);
  await page.waitForLoadState('networkidle');
  await expect(page.getByText(/Foundations|Applications/).first()).toBeVisible();
  await page.screenshot({ path: `${shots}/06-course-preview.png`, fullPage: true });

  // Submit the draft for review.
  await page.goto(`${course}/curriculum`);
  await page.getByRole('button', { name: 'Submit changes for review' }).click();
  await expect(page.getByText(/Submitted for review/)).toBeVisible();
  await page.context().close();
});

test('students keep seeing version 1 until an administrator approves and publishes version 2', async ({ browser }) => {
  const page = await session(browser, seed.studentA);
  await page.goto(`/student/courses/${seed.courseId}/curriculum`);
  await expect(page.getByText('Foundations').first()).toBeVisible();
  await expect(page.getByText('Applications')).toHaveCount(0);
  await page.context().close();

  const versions = (await call(seed.admin, 'get', `/courses/${seed.courseId}/versions`)).data as { id: string; versionNumber: number; status: string }[];
  const v2 = versions.find((v) => v.versionNumber === 2)!;
  expect(v2.status).toBe('IN_REVIEW');
  expect([200, 201]).toContain((await call(seed.admin2, 'post', `/content/${v2.id}/approve`, { reviewNotes: 'Approved in E2E' })).status);
  expect([200, 201]).toContain((await call(seed.admin, 'post', `/courses/${seed.courseId}/versions/${v2.id}/publish`, {})).status);
});

test('student sees the new structure, opens a lesson, moves with previous/next and completes it', async ({ browser }) => {
  const page = await session(browser, seed.studentA);
  await page.goto(`/student/courses/${seed.courseId}/curriculum`);
  await expect(page.getByText('Applications').first()).toBeVisible();
  await page.screenshot({ path: `${shots}/07-student-course-structure.png`, fullPage: true });

  await page.getByRole('link', { name: /Graphs/ }).first().click();
  await expect(page.getByRole('heading', { name: 'Graphs' })).toBeVisible();
  await expect(page.getByText('Plot y = 2x + 1')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open linked content' })).toHaveAttribute('href', 'https://example.test/graph-guide');
  await expect(page.getByText('Graphing reference').first()).toBeVisible();
  await page.screenshot({ path: `${shots}/08-student-lesson.png`, fullPage: true });

  await page.getByRole('link', { name: /Next lesson/ }).click();
  await expect(page.getByRole('heading', { name: 'Word problems' })).toBeVisible();
  await page.getByRole('link', { name: /Previous lesson/ }).click();
  await expect(page.getByRole('heading', { name: 'Graphs' })).toBeVisible();
  await page.getByRole('button', { name: 'Mark Complete' }).click();
  await expect(page.locator('p', { hasText: /^Completed$/ })).toBeVisible();
  await page.context().close();
});

test('access is denied: not-enrolled student, another tutor, and a student on the tutor pages', async ({ browser }) => {
  const b = await session(browser, seed.studentB);
  await b.goto(`/student/courses/${seed.courseId}/curriculum`);
  await b.waitForLoadState('networkidle');
  await expect(b.getByText('Applications')).toHaveCount(0);
  await expect(b.getByText(/have access to this course/)).toBeVisible();
  await b.screenshot({ path: `${shots}/09-access-denied-student.png`, fullPage: true });
  await b.goto(`${course}/curriculum`);
  await b.waitForLoadState('networkidle');
  await expect(b.getByRole('button', { name: /Add module/ })).toHaveCount(0);
  await b.context().close();

  const t = await session(browser, seed.tutorB);
  await t.goto(`${course}/curriculum`);
  await t.waitForLoadState('networkidle');
  await expect(t.getByRole('button', { name: /Add module/ })).toHaveCount(0);
  await expect(t.getByText('Foundations')).toHaveCount(0);
  await t.screenshot({ path: `${shots}/09b-access-denied-other-tutor.png`, fullPage: true });
  await t.context().close();
});

test('mobile layouts of the tutor curriculum and the student lesson', async ({ browser }) => {
  const tutor = await session(browser, seed.tutor, 390, 844);
  await tutor.goto(`${course}/curriculum`);
  await expect(tutor.getByText('Applications').first()).toBeVisible();
  expect(await tutor.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  await tutor.screenshot({ path: `${shots}/10-mobile-tutor-curriculum.png`, fullPage: true });
  await tutor.context().close();

  const student = await session(browser, seed.studentA, 390, 844);
  await student.goto(`/student/courses/${seed.courseId}/curriculum`);
  await student.getByRole('link', { name: /Graphs/ }).first().click();
  await expect(student.getByRole('heading', { name: 'Graphs' })).toBeVisible();
  expect(await student.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  await student.screenshot({ path: `${shots}/10b-mobile-student-lesson.png`, fullPage: true });
  await student.context().close();
});
