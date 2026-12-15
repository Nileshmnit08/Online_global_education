import { expect, test, type Browser, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

/**
 * EDU-COURSE-BUG-007: Create My Course, against the REAL API and an isolated PostgreSQL. No mocking, except one
 * test that injects a network failure (aborted request) to prove the error state and its retry. Skipped unless
 * E2E_REAL_API=1 and E2E_COURSE_SEED names the seed JSON (synthetic accounts on a throwaway database).
 */
test.skip(process.env.E2E_REAL_API !== '1' || !process.env.E2E_COURSE_SEED, 'Needs E2E_REAL_API=1 and E2E_COURSE_SEED');
test.describe.configure({ mode: 'serial' });

const seed = process.env.E2E_COURSE_SEED ? JSON.parse(readFileSync(process.env.E2E_COURSE_SEED, 'utf8')) : ({} as Record<string, string>);
const shots = '../../docs/evidence/EDU-COURSE-BUG-007';
const API = 'http://localhost:3000/api/v1';
const title = `${seed.run} Draft from the builder`;

async function session(browser: Browser, email: string, width = 1366): Promise<Page> {
  const context = await browser.newContext({ viewport: { width, height: 900 }, baseURL: 'http://localhost:3001' });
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

test('My Courses loads from one list request, with no per-course detail requests', async ({ browser }) => {
  const page = await session(browser, seed.tutor);
  const calls: string[] = [];
  page.on('request', (r) => { const u = new URL(r.url()); if (u.pathname.startsWith('/api/v1/')) calls.push(`${r.method()} ${u.pathname.replace('/api/v1', '')}`); });
  await page.goto('/tutor/courses');
  await expect(page.getByRole('heading', { name: `${seed.run} Seed course 1`, exact: true })).toBeVisible();
  await expect(page.getByText('Could not load this')).toHaveCount(0);
  await page.waitForLoadState('networkidle');
  const perCourse = calls.filter((c) => /GET \/courses\/[0-9a-f-]{36}$/.test(c));
  console.log(`API requests on My Courses: ${calls.length}; per-course detail requests: ${perCourse.length}`);
  console.log(calls.join('\n'));
  expect(perCourse).toHaveLength(0);
  await expect(page.getByRole('listitem').filter({ hasText: `${seed.run} Seed course 1` }).getByText(seed.subject).first()).toBeVisible();
  await page.screenshot({ path: `${shots}/01-my-courses-loaded.png`, fullPage: true });
  await page.context().close();
});

test('Create New Course opens the builder, loads expertise, and saves a DRAFT that appears in My Courses', async ({ browser }) => {
  const page = await session(browser, seed.tutor);
  await page.goto('/tutor/courses');
  await page.getByRole('link', { name: /Create New Course/ }).click();
  await page.waitForURL('**/tutor/courses/new');
  await expect(page.getByRole('button', { name: new RegExp(seed.subject) })).toBeVisible();
  await expect(page.getByText('Could not load this')).toHaveCount(0);
  await page.screenshot({ path: `${shots}/02-create-course-expertise-loaded.png`, fullPage: true });

  await page.getByRole('button', { name: new RegExp(seed.subject) }).click();
  await page.getByRole('button', { name: '2. Course Information' }).click();
  await page.getByLabel('Course title *').fill(title);
  await page.getByLabel(/Description/).fill('A complete course on algebra for Class 10 learners, built for testing.');
  await page.getByRole('button', { name: '3. Learning Outcomes' }).click();
  await page.getByPlaceholder('Learning outcome 1').fill('Solve quadratic equations');
  await page.getByRole('button', { name: '4. Curriculum Builder' }).click();
  await page.getByLabel('Lesson 1 content').first().fill('Quadratic equations and how to factorise them.');
  await page.getByRole('button', { name: '7. Preview & Save' }).click();
  await page.getByRole('button', { name: 'Save Draft' }).click();
  await expect(page.getByText('Draft saved!')).toBeVisible();
  await page.screenshot({ path: `${shots}/03-draft-saved.png`, fullPage: true });

  // Persisted through the real API as DRAFT.
  const mine = await (await fetch(`${API}/tutors/me/courses`, { headers: { authorization: `Bearer ${await token(seed.tutor)}` } })).json();
  const row = (mine.data as { title: string; status: string }[]).find((c) => c.title === title);
  expect(row?.status).toBe('DRAFT');

  await page.goto('/tutor/courses');
  await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
  await page.screenshot({ path: `${shots}/04-new-course-in-my-courses.png`, fullPage: true });
  await page.context().close();
});

test('a failed request shows an error with a working Try again', async ({ browser }) => {
  const page = await session(browser, seed.tutor);
  let blocked = 0;
  await page.route('**/api/v1/tutors/me/courses/options', (route) => (blocked++ < 2 ? route.abort('failed') : route.continue())); // the client retries a network failure once, so two are refused
  await page.goto('/tutor/courses/new');
  await expect(page.getByText('Could not load this')).toBeVisible();
  await page.screenshot({ path: `${shots}/05-network-failure-state.png`, fullPage: true });
  await page.getByRole('button', { name: /Try again/ }).click();
  await expect(page.getByRole('button', { name: new RegExp(seed.subject) })).toBeVisible();
  await page.context().close();
});

test('a tutor with no approved expertise is told what to do', async ({ browser }) => {
  const page = await session(browser, seed.tutorNone);
  await page.goto('/tutor/courses/new');
  await expect(page.getByText('Add your teaching expertise first')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Update Teaching Expertise' })).toBeVisible();
  await page.screenshot({ path: `${shots}/06-no-expertise-guidance.png`, fullPage: true });
  await page.context().close();
});

test('security: anonymous users are sent to log in; tutor B cannot use tutor A subject or courses', async ({ browser }) => {
  const anon = await browser.newPage({ baseURL: 'http://localhost:3001' });
  await anon.goto('/tutor/courses/new');
  await anon.waitForURL(/\/login/);
  await anon.close();

  const B = await token(seed.tutorB);
  const A = await token(seed.tutor);
  const call = async (t: string | null, method: string, path: string, body?: unknown) =>
    fetch(`${API}${path}`, { method, headers: { 'content-type': 'application/json', ...(t ? { authorization: `Bearer ${t}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  expect((await call(null, 'GET', '/tutors/me/courses/options')).status).toBe(401);
  expect((await call(null, 'POST', '/tutors/me/courses', { title: 'x' })).status).toBe(401);
  const mine = await (await call(A, 'GET', '/tutors/me/courses')).json();
  const courseA = (mine.data as { courseId: string; title: string }[])[0].courseId;
  const options = await (await call(A, 'GET', '/tutors/me/courses/options')).json();
  const aSubject = options.data.expertise[0].subjectId;
  const bad = await call(B, 'POST', '/tutors/me/courses', { title: `${seed.run} stolen`, subjectId: aSubject, educationLevelId: options.data.educationLevels[0].id, description: 'A description that is long enough to pass validation.', learningOutcomes: ['x'], modules: [{ title: 'Module 1', lessons: [{ title: 'Lesson 1', summary: 'text', durationMinutes: 5 }] }] });
  expect(bad.status, JSON.stringify(await bad.clone().json())).toBe(403);
  expect([403, 404]).toContain((await call(B, 'PATCH', `/modules/${courseA}`, { title: 'hijack' })).status);
  expect([403, 404]).toContain((await call(B, 'POST', `/courses/${courseA}/modules`, { title: 'hijack' })).status);
  expect([403, 404]).toContain((await call(B, 'POST', `/tutors/me/courses/${courseA}/submit`, {})).status);
  const listB = await (await call(B, 'GET', '/tutors/me/courses')).json();
  expect(JSON.stringify(listB.data)).not.toContain(courseA);
});
