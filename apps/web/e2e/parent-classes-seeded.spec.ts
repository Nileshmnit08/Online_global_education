import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

/**
 * EDU-WEB-036 against a real API on a disposable database. Skipped unless E2E_PARENT_CLASSES is set.
 * It creates classes, a second linked child and a meeting link, so never point it at real data.
 *
 * Expected data: parent@ is linked to student@, and tutor@ has published availability and teaches a course
 * that both students are enrolled in (the class seed scripts do that).
 */
test.skip(!process.env.E2E_PARENT_CLASSES, 'Set E2E_PARENT_CLASSES and E2E_PASSWORD to run against a seeded disposable backend');
test.describe.configure({ mode: 'serial' });

const shots = '../../docs/frontend/screenshots/edu-web-036';
const LINK = 'https://meet.example.test/private-room';
const tokens: Record<string, { token: string; id: string }> = {};
const made: Record<string, string> = {};

async function signIn(request: APIRequestContext, who: string) {
  if (!tokens[who]) {
    const login = await request.post('/api/v1/identity/login', { data: { identifier: `${who}@example.test`, password: process.env.E2E_PASSWORD } });
    expect(login.ok(), `${who} signs in`).toBeTruthy();
    const { accessToken, user } = (await login.json()).data;
    tokens[who] = { token: accessToken, id: user.id };
  }
  return tokens[who];
}

async function call(request: APIRequestContext, who: string, method: string, path: string, data?: unknown) {
  const { token } = await signIn(request, who);
  const res = await request.fetch(`/api/v1${path}`, { method, data, headers: { Authorization: `Bearer ${token}` } });
  const body = await res.json().catch(() => null);
  return { status: res.status(), data: body?.data, error: body?.error };
}

async function open(page: Page, path = '/parent/live-classes') {
  await page.goto('/login');
  await page.getByLabel('Email or Mobile').fill('parent@example.test');
  await page.getByLabel('Password', { exact: true }).fill(process.env.E2E_PASSWORD ?? '');
  await page.getByRole('button', { name: 'Log In' }).click();
  await expect(page).toHaveURL(/\/parent\/dashboard/);
  await page.waitForLoadState('networkidle');
  if (path === '/parent/live-classes') {
    if ((page.viewportSize()?.width ?? 0) < 768) await page.getByRole('button', { name: 'Open menu' }).click();
    await page.getByRole('link', { name: 'Live Classes', exact: true }).filter({ visible: true }).click();
  }
  await expect(page).toHaveURL(new RegExp(path));
  await expect(page.getByRole('status')).toHaveCount(0);
}

const stat = (page: Page, label: string) => page.getByRole('main').locator('div.min-w-0 > div', { hasText: new RegExp(`^${label}$`) }).locator('..');
const rows = (page: Page) => page.getByRole('list', { name: 'Classes', exact: true }).getByRole('listitem');
const tab = (page: Page, name: string) => page.getByRole('group', { name: 'Show' }).getByRole('button', { name: new RegExp(`^${name} \\(`) });

test('books classes through the existing tutor workflow', async ({ request }) => {
  const parent = await signIn(request, 'parent');
  const second = await signIn(request, 'student2');
  // A second child, linked the way a family does it.
  const invite = await call(request, 'parent', 'POST', '/parents/me/invitations', { direction: 'PARENT_TO_STUDENT', targetEmail: 'student2@example.test', relationshipType: 'GUARDIAN' });
  if (invite.status < 300) {
    const accepted = await call(request, 'student2', 'POST', '/parents/invitations/accept', { invitationToken: invite.data.invitationToken });
    expect((await call(request, 'student2', 'POST', `/parents/relationships/${accepted.data.relationshipId}/verify`, {})).status).toBe(201);
  }
  expect(parent.id).not.toBe(second.id);

  const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
  expect((await call(request, 'tutor', 'PUT', '/tutors/me/scheduling-preferences', { minimumNoticeMinutes: 60, maximumDailyTeachingMinutes: 720, maximumSessionsPerDay: 12, timezone: 'Asia/Kolkata' })).status).toBe(200);
  expect((await call(request, 'tutor', 'POST', '/tutors/me/availability/rules', {
    ruleName: 'Every day', effectiveFrom: day(-1), timezone: 'Asia/Kolkata',
    windows: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, startTime: '09:00', endTime: '18:00' })),
  })).status).toBe(201);

  const options = (await call(request, 'tutor', 'GET', '/tutors/me/classes/options')).data;
  const course = options.courses.find((c: { students: unknown[] }) => c.students.length >= 2);
  expect(course, 'tutor@ teaches a course both children are enrolled in (seed-036.js)').toBeTruthy();
  const duration = options.durations[0];
  const from = day(1);
  const to = day(20);

  const book = async (studentId: string, title: string) => {
    const slots = (await call(request, 'tutor', 'GET', `/tutors/me/classes/slots?courseId=${course.courseId}&studentId=${studentId}&from=${from}&to=${to}&durationMinutes=${duration}`)).data.slots;
    expect(slots.length, `a free slot for ${title}`).toBeGreaterThan(0);
    const res = await call(request, 'tutor', 'POST', '/tutors/me/classes', { courseId: course.courseId, studentId, startAt: slots[0].startAt, durationMinutes: duration, title, meetingUrl: LINK });
    expect(res.status, JSON.stringify(res.error)).toBe(201);
    return res.data.id as string;
  };

  const students = course.students as { studentId: string }[];
  const first = (await signIn(request, 'student')).id;
  expect(students.map((s) => s.studentId)).toContain(first);
  made.upcoming = await book(first, 'E36 Linear equations');
  made.cancelled = await book(first, 'E36 Geometry revision');
  made.sibling = await book(second.id, 'E36 Reading practice');
  expect((await call(request, 'tutor', 'POST', `/tutors/me/classes/${made.cancelled}/cancel`, { reason: 'PRIVATE-CANCEL-REASON' })).status).toBe(201);
});

test('the parent sees real classes, counts and filters, and no way to join', async ({ page, request }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const payloads: string[] = [];
  page.on('response', async (res) => {
    if (res.url().includes('/parents/me/children')) payloads.push(await res.text().catch(() => ''));
  });
  await open(page);

  const summary = (await call(request, 'parent', 'GET', '/parents/me/children/classes/summary')).data;
  const sum = (key: string) => String(summary.children.reduce((a: number, c: { counts: Record<string, number> | null }) => a + (c.counts?.[key] ?? 0), 0));
  await expect(stat(page, 'Upcoming classes')).toContainText(sum('upcoming'));
  await expect(stat(page, 'Cancelled classes')).toContainText(sum('cancelled'));
  await expect(stat(page, 'Completed classes')).toContainText(sum('completed'));

  await tab(page, 'Upcoming').click();
  await expect(rows(page).filter({ hasText: 'E36 Linear equations' })).toContainText('Scheduled');
  await expect(rows(page).filter({ hasText: 'E36 Geometry revision' })).toHaveCount(0);
  await page.screenshot({ path: `${shots}-upcoming.png`, fullPage: true });

  await tab(page, 'Cancelled').click();
  await expect(rows(page).filter({ hasText: 'E36 Geometry revision' })).toContainText('Cancelled');
  await expect(rows(page).filter({ hasText: 'E36 Linear equations' })).toHaveCount(0);

  await tab(page, 'All history').click();
  await expect(rows(page).filter({ hasText: 'E36 Linear equations' })).toHaveCount(1);
  await expect(rows(page).filter({ hasText: 'E36 Geometry revision' })).toHaveCount(1);

    const children = page.getByRole('group', { name: 'Choose children' });
    const sibling = summary.children.find((c: { studentId: string }) => c.studentId === tokens.student2.id).studentName as string;
    await children.getByRole('button', { name: sibling, exact: true }).click();
    await expect(rows(page).filter({ hasText: 'E36 Reading practice' })).toHaveCount(1);
    await expect(rows(page).filter({ hasText: 'E36 Linear equations' })).toHaveCount(0);
    await children.getByRole('button', { name: 'All children' }).click();

  await page.getByRole('button', { name: /View details of E36 Linear equations/ }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Not recorded for classes');
  await expect(dialog).toContainText('Class history');
  await expect(dialog.getByRole('button')).toHaveText(['Close']);
  await expect(dialog.locator('a, input, textarea, select')).toHaveCount(0);
  await page.screenshot({ path: `${shots}-details.png` });
  await dialog.getByRole('button', { name: 'Close' }).click();

  await expect(page.getByRole('main').getByRole('button', { name: /join|book|cancel class|reschedule/i })).toHaveCount(0);
  await expect(page.locator(`a[href*="meet.example"]`)).toHaveCount(0);
  expect(payloads.join('')).not.toMatch(/private-room|meetingUrl|canJoin|PRIVATE-CANCEL-REASON/);
  expect(payloads.length).toBeGreaterThan(0);
});

test('the dashboard shows the same classes', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, '/parent/dashboard');
  const panel = page.locator('section', { has: page.getByRole('heading', { name: 'Classes', exact: true }) }).first();
  await expect(panel).toContainText('upcoming');
  await expect(panel).toContainText('Recently cancelled');
  await expect(panel).toContainText('E36 Geometry revision');
  await panel.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${shots}-dashboard.png`, fullPage: true });
  await panel.getByRole('link', { name: /View schedule/ }).click();
  await expect(page).toHaveURL(/\/parent\/live-classes/);
});

test('the page fits a phone screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  await tab(page, 'All history').click();
  await expect(rows(page).first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: `${shots}-mobile.png`, fullPage: true });
});

test('other accounts cannot read the parent view, and a parent cannot use the student’s', async ({ request }) => {
  for (const who of ['student', 'tutor']) {
    expect((await call(request, who, 'GET', '/parents/me/children/classes')).status, who).toBe(403);
  }
  expect((await request.get('/api/v1/parents/me/children/classes')).status()).toBe(401);
  expect((await call(request, 'parent', 'GET', `/students/me/classes/${made.upcoming}`)).status).toBe(403);
  // The student still sees their own class, as before.
  expect((await call(request, 'student', 'GET', `/students/me/classes/${made.upcoming}`)).status).toBe(200);
});
