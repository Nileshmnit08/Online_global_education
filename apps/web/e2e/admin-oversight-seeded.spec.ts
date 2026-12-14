import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

/**
 * EDU-WEB-022 against a real API on a disposable database: who may reach the admin academic records, what they never
 * contain, and the screens. Skipped unless E2E_SEED_IDS and E2E_OVERSIGHT point to the fixtures. The only writes that
 * succeed are the administrator's suspension and reactivation of a second tutor.
 */
const seed = process.env.E2E_SEED_IDS;
const ws = process.env.E2E_OVERSIGHT;
test.skip(!seed || !ws, 'Set E2E_SEED_IDS, E2E_OVERSIGHT and E2E_PASSWORD to run against a seeded disposable backend');
test.describe.configure({ mode: 'serial' });
const read = (file?: string) => (file ? (JSON.parse(readFileSync(file, 'utf8')) as Record<string, string>) : {});
const ids = read(seed);
const x = read(ws);
const shots = '../../docs/frontend/screenshots';
const nowhere = '00000000-0000-4000-8000-000000000000';

const tokens: Record<string, string> = {};
async function signIn(request: APIRequestContext, who: string | null) {
  if (!who || tokens[who]) return;
  const login = await request.post('/api/v1/identity/login', { data: { identifier: `${who}@example.test`, password: process.env.E2E_PASSWORD } });
  expect(login.ok(), `${who} signs in`).toBeTruthy();
  tokens[who] = (await login.json()).data.accessToken;
}
async function call(request: APIRequestContext, who: string | null, method: string, path: string, data?: unknown) {
  await signIn(request, who);
  const res = await request.fetch(`/api/v1${path}`, { method, data, headers: who ? { Authorization: `Bearer ${tokens[who]}` } : {} });
  return { status: res.status(), data: (await res.json().catch(() => null))?.data };
}
// One at a time: parallel first calls would each sign in and meet the login rate limit.
const statuses = async (request: APIRequestContext, who: string | null, calls: [string, string, unknown?][]) => {
  const out: string[] = [];
  for (const [method, path, body] of calls) out.push(`${method} ${path} -> ${(await call(request, who, method, path, body)).status}`);
  return out;
};
const all = (calls: [string, string, unknown?][], status: number) => calls.map(([method, path]) => `${method} ${path} -> ${status}`);

const reads = (): [string, string][] => [
  'summary', 'students', `students/${ids.a}`, 'tutors', `tutors/${x.tutor}`, `courses/${ids.algebra}/tutors`, 'enrolments', `enrolments/${nowhere}/history`, 'performance',
].map((p) => ['GET', `/admin/oversight/${p}`]);
const adminOnly = (): [string, string, unknown?][] => [
  ...reads(),
  ['PATCH', `/admin/users/${x.tutor2}/status`, { status: 'SUSPENDED', reason: 'not allowed' }],
  ['PUT', `/admin/academic/courses/${ids.algebra}`, { tutorId: x.tutor2 }],
  ['POST', '/admin/enrolments', { studentId: ids.b, courseId: ids.algebra }],
  ['PUT', `/admin/enrolments/${nowhere}/approve`],
  ['POST', `/content/${nowhere}/approve`, { contentType: 'MODULE' }],
  ['POST', `/admin/certificates/${nowhere}/revoke`, { reason: 'not allowed' }],
];

test('a visitor without a session is refused with 401', async ({ request }) => {
  expect(await statuses(request, null, adminOnly())).toEqual(all(adminOnly(), 401));
});

for (const who of ['student', 'tutor']) {
  test(`a ${who} is refused with 403 on every admin academic operation`, async ({ request }) => {
    expect(await statuses(request, who, adminOnly())).toEqual(all(adminOnly(), 403));
  });
}

test('the admin records hold no answer keys and no unreleased marks, and offer no way to change an enrolment', async ({ request }) => {
  const student = await call(request, 'admin', 'GET', `/admin/oversight/students/${ids.a}`);
  expect(student.status).toBe(200);
  const unreleased = student.data.examinations.find((e: { title: string }) => e.title === 'Unreleased paper');
  expect(unreleased).toMatchObject({ state: 'EVALUATED_NOT_RELEASED', marks: null, maximumMarks: null, percentage: null, passStatus: null });
  const released = student.data.examinations.find((e: { title: string }) => e.title === 'Physics test');
  expect(released.state).toBe('RELEASED');

  let everything = JSON.stringify(student.data);
  for (const [method, path] of reads().filter(([, p]) => !p.includes(nowhere))) everything += JSON.stringify((await call(request, 'admin', method, path)).data);
  expect(everything).not.toMatch(/EXPLANATION-SECRET|RUBRIC-SECRET|correctOption|correctAnswer|acceptedAnswers|mitosis|passwordHash|refreshToken|62\.74|\b977\b/);

  const writes: [string, string, unknown?][] = [['POST', '/admin/oversight/enrolments', { studentId: ids.b, courseId: ids.algebra }], ['DELETE', `/admin/oversight/enrolments/${nowhere}`]];
  expect(await statuses(request, 'admin', writes)).toEqual(all(writes, 404));
});

test('bad input is rejected: unknown filters, oversized pages, malformed and unknown ids', async ({ request }) => {
  for (const path of ['students?role=ADMIN', 'students?limit=1000', 'enrolments?status=EVERYTHING', 'students/not-an-id']) {
    expect((await call(request, 'admin', 'GET', `/admin/oversight/${path}`)).status, path).toBe(400);
  }
  expect((await call(request, 'admin', 'GET', `/admin/oversight/students/${x.tutor}`)).status).toBe(404);
  expect((await call(request, 'admin', 'GET', `/admin/oversight/tutors/${ids.a}`)).status).toBe(404);
});

test('suspending a tutor ends their access, and an administrator cannot suspend themselves', async ({ request }) => {
  expect((await call(request, 'tutor2', 'GET', '/tutors/me/courses')).status).toBe(200);
  await signIn(request, 'admin');
  const { sub } = JSON.parse(Buffer.from(tokens.admin.split('.')[1], 'base64url').toString()) as { sub: string };
  expect((await call(request, 'admin', 'PATCH', `/admin/users/${sub}/status`, { status: 'SUSPENDED' })).status).toBe(403);

  expect((await call(request, 'admin', 'PATCH', `/admin/users/${x.tutor2}/status`, { status: 'SUSPENDED', reason: 'Access check' })).status).toBe(200);
  expect((await call(request, 'tutor2', 'GET', '/tutors/me/courses')).status).toBe(401);
  const detail = await call(request, 'admin', 'GET', `/admin/oversight/tutors/${x.tutor2}`);
  expect(detail.data.accountStatus).toBe('SUSPENDED');
  expect((await call(request, 'admin', 'PATCH', `/admin/users/${x.tutor2}/status`, { status: 'ACTIVE' })).status).toBe(200);
});

// ------------------------------------------------------------------ screens

const main = (page: Page) => page.getByRole('main');
const ready = async (page: Page) => {
  await page.waitForLoadState('networkidle');
  await expect(page.getByRole('status').filter({ hasText: /^Loading/ })).toHaveCount(0, { timeout: 20000 });
};
const shoot = async (page: Page, name: string) => {
  await ready(page);
  await page.screenshot({ path: `${shots}/edu-web-022-${name}-desktop.png`, fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${name} overflows`).toBeLessThanOrEqual(0);
  await page.screenshot({ path: `${shots}/edu-web-022-${name}-mobile.png`, fullPage: true });
  await page.setViewportSize({ width: 1440, height: 900 });
};
const nav = async (page: Page, name: string, heading: RegExp) => {
  await page.getByRole('navigation').getByRole('link', { name, exact: true }).first().click();
  await expect(page).toHaveURL(heading);
  await ready(page);
};
const rows = (page: Page) => main(page).getByRole('row').filter({ has: page.getByRole('cell') });

test('the administrator’s screens show the records and search them', async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/admin/login');
  await page.getByLabel(/Email/).fill('admin@example.test');
  await page.getByLabel('Password', { exact: true }).fill(process.env.E2E_PASSWORD ?? '');
  await page.getByRole('button', { name: /Log In|Sign In/i }).click();
  await expect(page).toHaveURL(/\/admin\/dashboard/);
  await ready(page);
  await expect(main(page)).toContainText('Recent student registrations');
  await expect(main(page)).toContainText('Asha Rao');
  await shoot(page, 'dashboard');

  await nav(page, 'Students', /\/admin\/students$/);
  await main(page).getByLabel('Search by name or email').fill('asha');
  await expect(rows(page)).toHaveCount(1);
  await main(page).getByLabel('Search by name or email').fill('nobody-at-all');
  await expect(main(page)).toContainText('No students found');
  await main(page).getByLabel('Search by name or email').fill('');
  await shoot(page, 'students');
  await main(page).getByRole('link', { name: 'View Asha Rao' }).click();
  await expect(main(page)).toContainText('Evaluated, not released');
  await expect(main(page)).not.toContainText(/613|977/);
  await shoot(page, 'student');

  await nav(page, 'Tutors', /\/admin\/tutors$/);
  await shoot(page, 'tutors');
  await page.goto(`/admin/tutors/${x.tutor}`);
  await ready(page);
  await expect(main(page)).toContainText('Geometry Draft');
  await expect(main(page)).toContainText('Academic group');
  await shoot(page, 'tutor');

  await page.goto(`/admin/courses/${x.groupDraft}`);
  await ready(page);
  await expect(main(page)).toContainText('Tutors with access');
  await expect(main(page)).toContainText('assigned through an academic group');

  await nav(page, 'Enrolments', /\/admin\/enrolments$/);
  await main(page).getByLabel('Search by student or course').fill('asha');
  await expect(rows(page).first()).toContainText('Asha Rao');
  await main(page).getByRole('button', { name: /^History of Asha Rao on Algebra/ }).click();
  await expect(main(page)).toContainText('History: Asha Rao on Algebra');
  await shoot(page, 'enrolments');

  await nav(page, 'Academic Performance', /\/admin\/performance$/);
  await expect(main(page)).toContainText('Algebra Basics');
  await shoot(page, 'performance');
});
