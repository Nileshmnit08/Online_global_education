import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

/**
 * The dashboard against a real API. Throwaway database only: it creates courses and two accounts.
 * Needs admin@ (SUPER_ADMIN) with E2E_PASSWORD; run with E2E_DASHBOARD=1.
 */
test.skip(!process.env.E2E_DASHBOARD, 'set E2E_DASHBOARD=1 against a throwaway database');
test.describe.configure({ mode: 'serial' });

const PASSWORD = process.env.E2E_PASSWORD ?? '';
const stamp = Date.now().toString(36);
const SHOTS = '../../docs/frontend/screenshots/edu-web-017';

let page: Page;
let api: APIRequestContext;
const tokens = { admin: '', a: '', b: '' };
const students = { a: `dash-a-${stamp}@example.test`, b: `dash-b-${stamp}@example.test` };
const courses: { id: string; title: string; lessons: string[] }[] = [];

async function call(method: 'get' | 'post' | 'put', path: string, token: string, data?: object) {
  const response = await api[method](`/api/v1${path}`, { data, headers: token ? { Authorization: `Bearer ${token}` } : {} });
  return { status: response.status(), data: (await response.json().catch(() => ({}))).data };
}
async function ok(method: 'get' | 'post' | 'put', path: string, token: string, data?: object) {
  const result = await call(method, path, token, data);
  expect(result.status, `${method} ${path}`).toBeLessThan(300);
  return result.data;
}
async function completeLesson(lessonId: string) {
  await ok('post', `/learning/lessons/${lessonId}/start`, tokens.a, {});
  await ok('post', `/learning/lessons/${lessonId}/complete`, tokens.a, { eventId: `${lessonId}-done`, occurredAt: new Date().toISOString(), confirmedCompletion: true });
}

test.beforeAll(async ({ browser, playwright }) => {
  api = await playwright.request.newContext({ baseURL: 'http://localhost:3001' });
  tokens.admin = (await ok('post', '/identity/login', '', { identifier: 'admin@example.test', password: PASSWORD })).accessToken;
  const options = await ok('get', '/admin/courses/options', tokens.admin);
  const subject = await ok('post', '/admin/courses/subjects', tokens.admin, { name: `Dashboard ${stamp}`, category: 'Science' });
  const level = await ok('post', '/admin/courses/levels', tokens.admin, { name: `Dash level ${stamp}`, pathwayId: options.pathways[0].id });
  for (const name of ['Forces', 'Light', 'Never joined']) {
    const title = `${name} ${stamp}`;
    const course = await ok('post', '/admin/courses', tokens.admin, { title, description: `Short introduction to ${name.toLowerCase()}.`, subjectId: subject.id, educationLevelId: level.id });
    const module = await ok('post', `/courses/${course.id}/modules`, tokens.admin, { title: 'Start here' });
    const lessons: string[] = [];
    for (const lesson of ['Opening lesson', 'Second lesson']) {
      lessons.push((await ok('post', `/modules/${module.id}/lessons`, tokens.admin, {
        title: `${name}: ${lesson}`, lessonType: 'TEXT', contentBlocks: [{ blockType: 'TEXT', contentPayload: { text: lesson }, sequenceNumber: 1 }],
      })).id);
    }
    await ok('post', `/admin/courses/${course.id}/publish`, tokens.admin);
    courses.push({ id: course.id, title, lessons });
  }
  for (const key of ['a', 'b'] as const) {
    tokens[key] = (await ok('post', '/identity/register', '', { email: students[key], password: PASSWORD, role: 'STUDENT' })).accessToken;
  }
  page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
});
test.afterAll(async () => {
  await page?.close();
  await api?.dispose();
});

async function logIn(p: Page, email: string) {
  await p.getByLabel('Email or Mobile').fill(email);
  await p.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await p.getByRole('button', { name: 'Log In' }).click();
  await expect(p).toHaveURL('/student/dashboard');
}
const section = (p: Page, heading: string) => p.locator('section', { has: p.getByRole('heading', { name: heading, exact: true }) });
const stat = (p: Page, label: string) => p.getByRole('main').getByRole('link', { name: new RegExp(label) }).first();
const nav = (p: Page, name: string) => p.getByRole('navigation', { name: 'Student navigation' }).getByRole('link', { name });

async function shot(p: Page, name: string) {
  await p.screenshot({ path: `${SHOTS}-${name}-desktop.png`, fullPage: true });
  for (const [width, size] of [[768, 'tablet'], [390, 'mobile']] as const) {
    await p.setViewportSize({ width, height: 900 });
    expect(await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${name} at ${width}px`).toBeLessThanOrEqual(0);
    await p.screenshot({ path: `${SHOTS}-${name}-${size}.png`, fullPage: true });
  }
  await p.setViewportSize({ width: 1440, height: 900 });
}

test('signing in from /dashboard shows an empty dashboard to a new student', async () => {
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/login\?next=/);
  await logIn(page, students.a);
  await expect(stat(page, 'Enrolled Courses')).toContainText('0');
  await expect(page.getByText('Nothing to continue yet')).toBeVisible();
  await expect(page.getByText('No courses enrolled yet')).toBeVisible();
  await shot(page, 'empty');
});

test('enrolments and real lesson progress appear on return', async () => {
  await nav(page, 'Explore Courses').click();
  for (const course of courses.slice(0, 2)) await ok('post', '/enrolments/courses', tokens.a, { courseId: course.id });
  await completeLesson(courses[0].lessons[0]);
  await nav(page, 'Dashboard').click();

  await expect(stat(page, 'Enrolled Courses')).toContainText('2');
  await expect(stat(page, 'Courses In Progress')).toContainText('1');
  await expect(stat(page, 'Completed Courses')).toContainText('0');
  await expect(stat(page, 'Overall Progress')).toContainText('25%');
  await expect(section(page, 'My Courses').getByRole('listitem')).toHaveCount(2);
  await expect(section(page, 'My Courses')).toContainText('Short introduction to forces.');
  await expect(section(page, 'Continue Learning')).toContainText(`Last completed lesson: Forces: Opening lesson in ${courses[0].title}`);
  await expect(section(page, 'Recent Activity')).toContainText(`Completed a lesson in ${courses[0].title}`);
  await expect(page.getByText(courses[2].title)).toHaveCount(0);
  await shot(page, 'dashboard');
});

test('finishing a course moves it to completed, and Continue opens a lesson', async () => {
  await nav(page, 'My Courses').click();
  await completeLesson(courses[0].lessons[1]);
  await nav(page, 'Dashboard').click();
  await expect(stat(page, 'Completed Courses')).toContainText('1');
  await expect(stat(page, 'Courses In Progress')).toContainText('0');
  await expect(stat(page, 'Overall Progress')).toContainText('50%');
  await section(page, 'Continue Learning').getByRole('button', { name: 'Continue' }).first().click();
  await expect(page).toHaveURL(/\/student\/learning\//);
});

test('another student sees none of it, on screen or from the API', async ({ browser }) => {
  const other = await browser.newPage();
  await other.goto('/student/dashboard');
  await logIn(other, students.b);
  await expect(stat(other, 'Enrolled Courses')).toContainText('0');
  await expect(other.getByText(courses[0].title)).toHaveCount(0);
  await expect(other.getByText('Nothing to continue yet')).toBeVisible();
  await other.close();

  for (const path of ['/learning/courses', '/learning/history', '/enrolments/me/courses']) {
    expect((await call('get', path, tokens.b)).data, path).toEqual([]);
    expect((await call('get', path, tokens.a)).data.length, path).toBeGreaterThan(0);
    expect((await call('get', path, '')).status, path).toBe(401);
  }
  expect((await call('get', `/learning/courses/${courses[0].id}/outline`, tokens.b)).status).toBe(403);
  expect((await call('get', `/learning/lessons/${courses[0].lessons[0]}`, tokens.b)).status).toBe(403);
});
