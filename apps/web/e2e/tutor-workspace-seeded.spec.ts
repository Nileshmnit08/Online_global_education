import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

/**
 * EDU-WEB-021 against a real API on a disposable database: the access rules a tutor, a student, a visitor and an
 * administrator meet, then the dashboard and students screens. Skipped unless E2E_SEED_IDS and E2E_WS_IDS point to
 * the fixture JSON. Every write it attempts is one that must be refused, except the administrator's own.
 */
const seed = process.env.E2E_SEED_IDS;
const ws = process.env.E2E_WS_IDS;
test.skip(!seed || !ws, 'Set E2E_SEED_IDS, E2E_WS_IDS and E2E_PASSWORD to run against a seeded disposable backend');
test.describe.configure({ mode: 'serial' });
const read = (file?: string) => (file ? (JSON.parse(readFileSync(file, 'utf8')) as Record<string, string>) : {});
const ids = read(seed);
const x = read(ws);
const shots = '../../docs/frontend/screenshots';
const nowhere = '00000000-0000-4000-8000-000000000000';

const tokens: Record<string, string> = {};
async function call(request: APIRequestContext, who: string | null, method: string, path: string, data?: unknown) {
  if (who && !tokens[who]) {
    const login = await request.post('/api/v1/identity/login', { data: { identifier: `${who}@example.test`, password: process.env.E2E_PASSWORD } });
    expect(login.ok(), `${who} signs in`).toBeTruthy();
    tokens[who] = (await login.json()).data.accessToken;
  }
  const res = await request.fetch(`/api/v1${path}`, { method, data, headers: who ? { Authorization: `Bearer ${tokens[who]}` } : {} });
  return { status: res.status(), data: (await res.json().catch(() => null))?.data };
}
const statuses = async (request: APIRequestContext, who: string | null, calls: [string, string, unknown?][]) =>
  Promise.all(calls.map(async ([method, path, body]) => `${method} ${path} -> ${(await call(request, who, method, path, body)).status}`));
const all = (calls: [string, string, unknown?][], status: number) => calls.map(([method, path]) => `${method} ${path} -> ${status}`);

const OWN: [string, string][] = [['GET', '/tutors/me/courses'], ['GET', '/tutors/me/students'], ['GET', '/analytics/tutors/me/students']];

test('1. a tutor sees exactly their assigned courses, including a draft assigned through a group, and can open them', async ({ request }) => {
  const mine = await call(request, 'tutor', 'GET', '/tutors/me/courses');
  expect(mine.status).toBe(200);
  expect(mine.data.map((c: { courseId: string }) => c.courseId).sort()).toEqual([ids.algebra, x.groupDraft].sort());
  for (const id of [ids.algebra, x.groupDraft]) {
    expect((await call(request, 'tutor', 'GET', `/courses/${id}`)).status).toBe(200);
    expect((await call(request, 'tutor', 'GET', `/analytics/tutors/me/courses/${id}`)).status).toBe(200);
  }
});

test('2 and 4. another tutor’s draft cannot be read, whatever id is put in the address or query', async ({ request }) => {
  for (const path of [`/courses/${x.draftB}`, `/courses/${x.draftB}/content`, `/courses/${x.draftB}/modules`, `/analytics/tutors/me/courses/${x.draftB}`, `/analytics/tutors/me/courses/${ids.secretCourse}`]) {
    const res = await call(request, 'tutor', 'GET', path);
    expect([403, 404], `${path} -> ${res.status}`).toContain(res.status);
  }
  const spoofed = await call(request, 'tutor', 'GET', `/tutors/me/courses?tutorId=${x.tutor2}`);
  if (spoofed.status === 200) expect(spoofed.data.map((c: { courseId: string }) => c.courseId)).not.toContain(x.draftB);
  else expect(spoofed.status).toBe(400);
});

test('3 and 4. another tutor’s draft cannot be changed, and no assessment can be attached to their course', async ({ request }) => {
  const writes: [string, string, unknown?][] = [
    ['POST', `/courses/${x.draftB}/versions`, { changeSummary: 'taken over' }],
    ['POST', `/courses/${x.draftB}/modules`, { title: 'Injected', sequenceNumber: 2 }],
    ['PATCH', `/modules/${x.moduleB}`, { title: 'Renamed by another tutor' }],
    ['DELETE', `/modules/${x.moduleB}`],
    ['POST', `/content/${x.moduleB}/submit-review`, { contentType: 'MODULE' }],
    ['POST', '/quizzes', { courseId: x.draftB, title: 'Injected quiz', durationMinutes: 10, questions: [] }],
    ['POST', '/examinations', { courseId: x.draftB, title: 'Injected exam', durationMinutes: 30, startAt: '2027-01-10T09:00:00Z', endAt: '2027-01-10T10:00:00Z', questions: [], targets: [] }],
  ];
  const results = await statuses(request, 'tutor', writes);
  // 400 would mean the body was rejected before the access check, which proves nothing either way.
  expect(results).toEqual(all(writes, 403));
  const theirs = await call(request, 'tutor2', 'GET', `/courses/${x.draftB}/content`);
  expect(JSON.stringify(theirs.data)).toContain('Draft module');
  expect(JSON.stringify(theirs.data)).not.toMatch(/Injected|Renamed/);
});

test('5 and 9. a visitor without a session is refused with 401', async ({ request }) => {
  expect(await statuses(request, null, OWN)).toEqual(all(OWN, 401));
});

test('6 and 9. a student is refused with 403 on tutor and course-management endpoints', async ({ request }) => {
  const calls: [string, string, unknown?][] = [
    ...OWN,
    ['GET', `/analytics/tutors/me/courses/${ids.algebra}`],
    ['POST', `/courses/${ids.algebra}/modules`, { title: 'By a student', sequenceNumber: 9 }],
    ['GET', `/quizzes/${nowhere}`],
  ];
  expect(await statuses(request, 'student', calls)).toEqual(all(calls, 403));
});

test('7. a tutor is refused on administrator operations', async ({ request }) => {
  const calls: [string, string, unknown?][] = [
    ['PUT', `/admin/academic/courses/${ids.algebra}`, { title: 'Renamed by a tutor' }],
    ['POST', '/admin/academic/courses', { title: 'By a tutor' }],
    ['GET', '/admin/users'],
    ['GET', '/admin/certificates'],
  ];
  expect(await statuses(request, 'tutor', calls)).toEqual(all(calls, 403));
});

test('8. a tutor reaches only their own students, and only their own courses’ records', async ({ request }) => {
  const list = await call(request, 'tutor', 'GET', '/tutors/me/students');
  expect(list.data.map((r: { studentId: string; courseId: string }) => [r.studentId, r.courseId])).toEqual([[ids.a, ids.algebra]]);
  expect(list.data[0]).toMatchObject({ name: 'Asha Rao', completedLessons: 2, totalLessons: 2, completionStatus: 'COMPLETED' });
  expect(Object.keys(list.data[0]).join()).not.toMatch(/email|phone|mobile|birth/i);
  expect((await call(request, 'tutor', 'GET', `/analytics/tutors/me/students/${ids.b}`)).status).toBe(403);
  const detail = await call(request, 'tutor', 'GET', `/analytics/tutors/me/students/${ids.a}`);
  expect(detail.status).toBe(200);
  expect(detail.data.overview.totalCoursesEnrolled).toBe(1); // student A is also on a Biology course this tutor does not teach
});

test('10. an administrator can still open and edit courses, including a tutor’s draft', async ({ request }) => {
  expect((await call(request, 'admin', 'GET', `/admin/academic/courses/${x.draftB}/structure`)).status).toBe(200);
  expect((await call(request, 'admin', 'GET', `/courses/${x.draftB}`)).status).toBe(200);
  expect((await call(request, 'admin', 'PUT', `/admin/academic/courses/${x.draftB}`, { description: 'Checked by an administrator' })).status).toBe(200);
});

// ------------------------------------------------------------------ screens

async function logIn(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Email or Mobile').fill('tutor@example.test');
  await page.getByLabel('Password', { exact: true }).fill(process.env.E2E_PASSWORD ?? '');
  await page.getByRole('button', { name: 'Log In' }).click();
  await expect(page).toHaveURL(/\/tutor\/dashboard/);
  await page.waitForLoadState('networkidle');
}
const main = (page: Page) => page.getByRole('main');
const ready = async (page: Page, path: string) => {
  await page.goto(path);
  await page.waitForLoadState('networkidle');
  await expect(page.getByRole('status').filter({ hasText: /^Loading/ })).toHaveCount(0, { timeout: 20000 });
};
const card = (page: Page, text: string) => main(page).getByText(text, { exact: true }).locator('xpath=ancestor::div[contains(@class,"rounded-2xl")][1]');
const shoot = async (page: Page, name: string) => {
  await page.screenshot({ path: `${shots}/edu-web-021-${name}-desktop.png`, fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: `${shots}/edu-web-021-${name}-mobile.png`, fullPage: true });
  await page.setViewportSize({ width: 1440, height: 900 });
};

test('the dashboard, courses and students screens show the tutor’s own records', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await logIn(page);
  await expect(card(page, 'Assigned Courses')).toContainText('2');
  await expect(card(page, 'Published Courses')).toContainText('1');
  await expect(card(page, 'Draft Courses')).toContainText('1');
  await expect(card(page, 'Total Students')).toContainText('1');
  await expect(main(page)).toContainText('Asha Rao');
  await expect(main(page)).not.toContainText(/PRIVATE-B|Vikram/);
  await shoot(page, 'dashboard');

  await ready(page, '/tutor/courses');
  await expect(main(page)).toContainText('Geometry Draft');
  await expect(main(page)).toContainText('Algebra Basics');
  await expect(main(page)).not.toContainText(/PRIVATE-B|Chemistry/);
  await main(page).getByLabel('Status').selectOption('DRAFT');
  // The page also lists teaching services (EDU-WEB-026), so count within the course list.
  await expect(main(page).getByRole('list', { name: 'Your courses' }).getByRole('listitem')).toHaveCount(1);
  await shoot(page, 'courses');

  await ready(page, `/tutor/courses/${x.draftB}`);
  await expect(main(page)).toContainText('This course is not available to you');

  await ready(page, '/tutor/students');
  const rows = main(page).getByRole('row').filter({ has: page.getByRole('cell') });
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('Asha Rao');
  await expect(rows.first()).toContainText('2 of 2 lessons');
  await main(page).getByLabel('Search by name, ID or course').fill('asha');
  await expect(rows).toHaveCount(1);
  await main(page).getByLabel('Search by name, ID or course').fill('vikram');
  await expect(rows).toHaveCount(0);
  await main(page).getByLabel('Search by name, ID or course').fill('');
  await shoot(page, 'students');

  await ready(page, `/tutor/students/${ids.a}`);
  await expect(main(page).getByRole('heading', { name: 'Asha Rao' })).toBeVisible();
  await expect(main(page).getByRole('list', { name: 'Enrolments on your courses' })).toContainText('Algebra Basics');
});
