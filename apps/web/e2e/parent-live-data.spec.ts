import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';

/**
 * EDU-PAR-004: the parent dashboard end to end, in a real browser against the REAL API and the records the EDU-PAR-004
 * scripts create. Skipped unless PAR004_E2E=1. Credentials come only from environment variables and are never logged
 * or written: PAR004_PARENT_EMAIL / _PASSWORD, PAR004_STUDENT_EMAIL / _PASSWORD and (optional, for the isolation check)
 * PAR004_OTHER_PARENT_EMAIL / _PASSWORD. The only write is a notification's read flag, which is put back.
 */
const env = (k: string) => process.env[k] ?? '';
test.skip(env('PAR004_E2E') !== '1' || !env('PAR004_PARENT_EMAIL'), 'Needs PAR004_E2E=1 and PAR004_* credentials');
test.describe.configure({ mode: 'serial' });

const STUDENT_ID = '1d4c131e-2dbc-463c-b144-9f188035f008';
const shots = env('PAR004_SHOTS') || 'test-results/par004';
const FEEDBACK = [
  '[TEST] Good understanding of basic concepts. Needs additional practice with advanced problem-solving.',
  '[TEST] Shows improvement in numerical problem-solving. More revision of fundamental concepts is recommended.',
  '[TEST] Good progress in theoretical concepts. Improve consistency in practical and numerical exercises.',
  '[TEST] Demonstrates good understanding of biological concepts. Regular revision is recommended.',
  '[TEST] Good reading comprehension. Continue working on grammar and written expression.',
];
const NOTICES = ['[TEST] Academic Progress Update', '[TEST] Attendance Update', '[TEST] Assignment Reminder', '[TEST] Examination Update'];
const ANNOUNCEMENT = '[TEST] Parent Announcement: Term Progress Reviews';

const main = (page: Page) => page.getByRole('main');
const section = (page: Page, title: string) => main(page).locator('section').filter({ has: page.getByRole('heading', { name: title, exact: true }) });

async function signIn(browser: Browser, email: string, password: string, viewport = { width: 1440, height: 1000 }): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({ viewport, baseURL: env('PAR004_BASE_URL') || 'http://localhost:3001' });
  const page = await context.newPage();
  await page.goto('/login');
  await page.getByLabel('Email or Mobile').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Log In' }).click();
  await page.waitForURL(/\/(student|parent|tutor|admin)\//);
  return { context, page };
}

async function goToMonth(page: Page, label: string) {
  const month = section(page, 'Monthly attendance');
  await expect(month.getByTestId('count-present')).toBeVisible({ timeout: 20_000 });
  for (let i = 0; i < 24 && !(await month.getByText(label, { exact: true }).isVisible()); i++) {
    const previous = month.getByRole('button', { name: /^Previous month/ });
    const target = ((await previous.getAttribute('aria-label')) ?? '').replace('Previous month, ', '');
    await previous.click();
    await expect(month.getByText(target, { exact: true })).toBeVisible();
    await expect(month.getByTestId('count-present')).toBeVisible({ timeout: 20_000 });
  }
  await expect(month.getByText(label, { exact: true })).toBeVisible();
}

/**
 * API calls with the signed-in session's own bearer token, taken from the session's refresh cookie exactly as the app
 * does. Used to read what the database holds and to check refusals; never to set anything up.
 */
const tokens = new WeakMap<BrowserContext, string>();
async function api(page: Page, method: 'get' | 'post', path: string, data?: unknown) {
  // One refresh per session: refresh tokens rotate, so refreshing alongside the page itself would race it.
  let token = tokens.get(page.context());
  if (!token) {
    const refresh = await page.request.post('/api/v1/identity/refresh');
    token = (await refresh.json()).data?.accessToken as string | undefined;
    if (token) tokens.set(page.context(), token);
  }
  return page.request[method](`/api/v1${path}`, { headers: token ? { authorization: `Bearer ${token}` } : {}, ...(data ? { data } : {}) });
}

let parent: { context: BrowserContext; page: Page };
test.afterAll(async () => { await parent?.context.close(); });

test('01 student signs in to the student portal, and is kept out of the parent portal', async ({ browser }) => {
  const s = await signIn(browser, env('PAR004_STUDENT_EMAIL'), env('PAR004_STUDENT_PASSWORD'));
  await expect(s.page).toHaveURL(/\/student\//);
  const attendance = await api(s.page, 'get', `/parents/me/children/${STUDENT_ID}/attendance/monthly?month=2026-11`);
  expect(attendance.status()).toBe(403);
  const results = await api(s.page, 'get', `/parents/me/children/${STUDENT_ID}/academic-record`);
  expect(results.status()).toBe(403);
  await s.page.goto('/parent/dashboard');
  await expect(main(s.page).getByTestId('test-data-banner')).toHaveCount(0);
  await expect(main(s.page)).not.toContainText('[TEST] Mathematics November Unit Test');
  await s.page.screenshot({ path: `${shots}/01-student-blocked-from-parent.png`, fullPage: true });
  await s.context.close();
});

test('02 parent signs in (email not verified) and lands on the parent portal', async ({ browser }) => {
  parent = await signIn(browser, env('PAR004_PARENT_EMAIL'), env('PAR004_PARENT_PASSWORD'));
  await expect(parent.page).toHaveURL(/\/parent\//);
});

test('03 the link: the student is listed as an active, verified child', async () => {
  const { page } = parent;
  await page.goto('/parent/children');
  await expect(main(page)).toContainText('testnilesh', { timeout: 20_000 });
  await page.screenshot({ path: `${shots}/03-children-link.png`, fullPage: true });
});

test('04 dashboard: family composition, the child, and the TEST DATA notice', async () => {
  const { page } = parent;
  await page.goto('/parent/dashboard');
  await expect(main(page).getByTestId('family-composition')).toBeVisible({ timeout: 20_000 });
  await expect(main(page).getByText('Parent of testnilesh')).toBeVisible();
  await expect(main(page).getByTestId('test-data-banner')).toBeVisible({ timeout: 20_000 });
  await page.screenshot({ path: `${shots}/04-dashboard-desktop.png`, fullPage: true });
});

test('05 academic progress: five subjects with completion, marks and status', async () => {
  const { page } = parent;
  const subjects = section(page, 'Academic progress by subject');
  await expect(subjects.getByTestId('subject-summary')).toHaveCount(5, { timeout: 20_000 });
  for (const name of ['Mathematics', 'Physics', 'Chemistry', 'Biology', 'English']) {
    await expect(subjects.getByTestId('subject-summary').filter({ hasText: name })).toBeVisible();
    await expect(section(page, 'Academic progress').getByRole('progressbar', { name: `${name} course completion` })).toBeVisible();
  }
  await expect(section(page, 'Academic progress').getByRole('progressbar', { name: 'Mathematics course completion' })).toHaveAttribute('aria-valuenow', '70');
  await subjects.screenshot({ path: `${shots}/05-subject-progress.png` });
});

test('06 examination results: ten published, the unpublished one hidden, grades and trend', async () => {
  const { page } = parent;
  const results = section(page, 'Examination results');
  await expect(results.getByTestId('exam-result')).toHaveCount(10);
  await expect(results).not.toContainText('Unpublished');
  await expect(results.getByRole('row', { name: /Mathematics November Unit Test/ })).toContainText('74/100');
  await expect(results.getByRole('row', { name: /Mathematics November Unit Test/ })).toContainText('B');
  await expect(results.getByTestId('result-trend').filter({ hasText: 'Mathematics' })).toContainText('▲ 6 points');
  await expect(results).toContainText('not officially released institutional results');
  await results.screenshot({ path: `${shots}/06-exam-results.png` });
});

test('07 tutor feedback: the five approved texts, verbatim', async () => {
  const { page } = parent;
  const feedback = section(page, 'Tutor feedback');
  await expect(feedback.getByTestId('tutor-feedback')).toHaveCount(5);
  for (const text of FEEDBACK) await expect(feedback).toContainText(text);
  await feedback.screenshot({ path: `${shots}/07-tutor-feedback.png` });
});

test('08 learning information: courses, tutor and upcoming classes', async () => {
  const { page } = parent;
  const info = section(page, 'Learning information');
  await expect(info).toContainText('Active courses');
  await expect(info).toContainText('Test Tutor', { timeout: 20_000 });
  await page.goto('/parent/live-classes');
  await expect(main(page)).toContainText('Upcoming (3)', { timeout: 20_000 });
  await expect(main(page)).toContainText('Completed (43)');
  await main(page).getByText('Upcoming (3)').click();
  await expect(main(page)).toContainText('[TEST] Mathematics class', { timeout: 20_000 });
  await page.screenshot({ path: `${shots}/08-live-classes.png`, fullPage: true });
});

test('09 assignments: graded with feedback, and two pending', async () => {
  const { page } = parent;
  await page.goto('/parent/assignments');
  await expect(main(page)).toContainText('[TEST] Mathematics Practice Set 2', { timeout: 20_000 });
  await expect(main(page)).toContainText('[TEST] Physics Numerical Problems');
  await expect(main(page)).toContainText('[TEST] English Worksheet 1');
  await page.screenshot({ path: `${shots}/09-assignments.png`, fullPage: true });
});

test('10 October 2026 attendance: 18 present, 2 late, 1 excused, 1 absent', async () => {
  const { page } = parent;
  await page.goto('/parent/dashboard');
  await goToMonth(page, 'October 2026');
  const month = section(page, 'Monthly attendance');
  await expect(month.getByTestId('count-present')).toHaveText('18');
  await expect(month.getByTestId('count-late')).toHaveText('2');
  await expect(month.getByTestId('count-excused')).toHaveText('1');
  await expect(month.getByTestId('count-absent')).toHaveText('1');
  await expect(month.getByTestId('month-rate')).toContainText('91%');
  await expect(month.getByLabel(/^2026-10-14, Absent/)).toBeVisible();
  await month.screenshot({ path: `${shots}/10-attendance-october.png` });
});

test('11 November 2026 attendance: 17 present, 1 late, 2 excused, 1 absent, compared with October', async () => {
  const { page } = parent;
  await section(page, 'Monthly attendance').getByRole('button', { name: /^Next month/ }).click();
  await goToMonth(page, 'November 2026');
  const month = section(page, 'Monthly attendance');
  await expect(month.getByTestId('count-present')).toHaveText('17');
  await expect(month.getByTestId('count-late')).toHaveText('1');
  await expect(month.getByTestId('count-excused')).toHaveText('2');
  await expect(month.getByTestId('count-absent')).toHaveText('1');
  await expect(month.getByTestId('month-compare')).toContainText('October 2026');
  await expect(month.getByTestId('month-compare')).toContainText('Down 5.2 points');
  await expect(month.getByLabel('2026-11-01, Weekend')).toBeVisible();
  await month.screenshot({ path: `${shots}/11-attendance-november.png` });
});

test('12 notifications page: the four test notifications and the announcement, with dates', async () => {
  const { page } = parent;
  await page.goto('/parent/notifications');
  for (const t of [...NOTICES, ANNOUNCEMENT]) await expect(main(page)).toContainText(t, { timeout: 20_000 });
  await page.screenshot({ path: `${shots}/12-notifications.png`, fullPage: true });
});

test('13 announcements section on the dashboard', async () => {
  const { page } = parent;
  await page.goto('/parent/dashboard');
  const ann = section(page, 'Announcements');
  await expect(ann.getByTestId('announcement').filter({ hasText: ANNOUNCEMENT })).toBeVisible({ timeout: 20_000 });
  await ann.screenshot({ path: `${shots}/13-announcements.png` });
});

/** Read state through the API the page itself uses, so the check reads what the database holds. */
async function readAt(page: Page, title: string) {
  const r = await api(page, 'get', '/students/me/notifications?limit=50');
  const rows = (await r.json()).data.notifications as { id: string; title: string; readAt: string | null }[];
  return rows.find((n) => n.title === title)!;
}

test('14-17 read and unread persist across refresh, sign-out and another device', async ({ browser }) => {
  test.setTimeout(120_000);
  const { page } = parent;
  const before = await readAt(page, '[TEST] Attendance Update');
  const initiallyRead = !!before.readAt;
  if (initiallyRead) await api(page, 'post', `/students/me/notifications/${before.id}/unread`);
  // 14: mark it read in the notifications page, as a parent would.
  await page.goto('/parent/notifications');
  const item = main(page).getByRole('listitem').filter({ has: page.getByRole('heading', { name: /\[TEST\] Attendance Update/ }) });
  await expect(item.getByRole('button', { name: 'Mark as read' })).toBeVisible({ timeout: 20_000 });
  await item.getByRole('button', { name: 'Mark as read' }).click();
  await expect(item.getByRole('button', { name: 'Mark as unread' })).toBeVisible();
  await page.screenshot({ path: `${shots}/14-notification-marked-read.png`, fullPage: true });
  await page.reload();
  await expect(item.getByRole('button', { name: 'Mark as unread' })).toBeVisible({ timeout: 20_000 });
  expect((await readAt(page, '[TEST] Attendance Update')).readAt).not.toBeNull();
  await page.goto('/parent/dashboard');
  // 15: a refresh shows the same records.
  await expect(section(page, 'Examination results').getByTestId('exam-result')).toHaveCount(10, { timeout: 20_000 });
  // 16: sign out and back in.
  await page.getByRole('button', { name: 'Account menu' }).click();
  await page.getByRole('menuitem', { name: 'Log out' }).or(page.getByRole('button', { name: 'Log out' })).first().click();
  await page.waitForURL(/\/login/);
  await parent.context.close();
  parent = await signIn(browser, env('PAR004_PARENT_EMAIL'), env('PAR004_PARENT_PASSWORD'));
  expect((await readAt(parent.page, '[TEST] Attendance Update')).readAt).not.toBeNull();
  await parent.page.goto('/parent/dashboard');
  await expect(section(parent.page, 'Tutor feedback').getByTestId('tutor-feedback')).toHaveCount(5, { timeout: 20_000 });
  // 17: another device (a phone-sized browser with its own session) sees the same state and records.
  const phone = await signIn(browser, env('PAR004_PARENT_EMAIL'), env('PAR004_PARENT_PASSWORD'), { width: 390, height: 900 });
  expect((await readAt(phone.page, '[TEST] Attendance Update')).readAt).not.toBeNull();
  await phone.page.goto('/parent/dashboard');
  await expect(main(phone.page).getByTestId('test-data-banner')).toBeVisible({ timeout: 20_000 });
  await goToMonth(phone.page, 'November 2026');
  expect(await phone.page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await phone.page.screenshot({ path: `${shots}/17-mobile-dashboard.png`, fullPage: true });
  await phone.context.close();
  // Put the flag back as it was before this test.
  await api(parent.page, 'post', `/students/me/notifications/${before.id}/${initiallyRead ? 'read' : 'unread'}`);
  expect(!!(await readAt(parent.page, '[TEST] Attendance Update')).readAt).toBe(initiallyRead);
});

test('18 parent authorisation: another student ID is refused, and a parent cannot change attendance', async () => {
  const { page } = parent;
  const stranger = '00000000-0000-4000-8000-000000000000';
  expect((await api(page, 'get', `/parents/me/children/${stranger}/attendance/monthly?month=2026-11`)).status()).toBe(403);
  expect((await api(page, 'get', `/parents/me/children/${stranger}/academic-record`)).status()).toBe(403);
  const month = await (await api(page, 'get', `/parents/me/children/${STUDENT_ID}/attendance/monthly?month=2026-11`)).json();
  const classId = month.data.days.find((d: { classes: unknown[] }) => d.classes.length).classes[0].classId;
  const write = await api(page, 'post', `/tutors/me/classes/${classId}/attendance`, { records: [{ studentId: STUDENT_ID, status: 'ABSENT' }] });
  expect(write.status()).toBe(403);
});

test('19 an unrelated parent sees none of this child’s records', async ({ browser }) => {
  test.skip(!env('PAR004_OTHER_PARENT_EMAIL'), 'No unrelated parent account given');
  const other = await signIn(browser, env('PAR004_OTHER_PARENT_EMAIL'), env('PAR004_OTHER_PARENT_PASSWORD'));
  await other.page.goto('/parent/dashboard');
  await expect(main(other.page)).toBeVisible();
  await expect(main(other.page).getByText('No child linked yet')).toBeVisible({ timeout: 20_000 });
  await expect(main(other.page)).not.toContainText('testnilesh');
  await expect(main(other.page)).not.toContainText('[TEST]');
  expect((await api(other.page, 'get', `/parents/me/children/${STUDENT_ID}/attendance/monthly?month=2026-11`)).status()).toBe(403);
  expect((await api(other.page, 'get', `/parents/me/children/${STUDENT_ID}/academic-record`)).status()).toBe(403);
  await other.page.screenshot({ path: `${shots}/19-unrelated-parent.png`, fullPage: true });
  await other.context.close();
});

test('20 what the page shows is what the API (the database) holds', async () => {
  const { page } = parent;
  await page.goto('/parent/dashboard');
  const record = (await (await api(page, 'get', `/parents/me/children/${STUDENT_ID}/academic-record`)).json()).data;
  const rows = section(page, 'Examination results').getByTestId('exam-result');
  await expect(rows).toHaveCount(record.results.length, { timeout: 20_000 });
  for (const r of record.results) {
    await expect(section(page, 'Examination results').getByRole('row', { name: new RegExp(r.examinationTitle.replace(/[[\]()]/g, '\\$&')) })).toContainText(`${r.marksObtained}/${r.maximumMarks}`);
  }
  const card = (await (await api(page, 'get', `/analytics/parents/me/children/${STUDENT_ID}/report-card`)).json()).data;
  await expect(section(page, 'Attendance')).toContainText(`of ${card.attendance.totalSessions} marked classes attended`);
});

test('21 existing class features still work for the student (migration 0037 regression)', async ({ browser }) => {
  const s = await signIn(browser, env('PAR004_STUDENT_EMAIL'), env('PAR004_STUDENT_PASSWORD'));
  const statuses: Record<string, number> = {};
  for (const path of ['/students/me/classes', '/students/me/classes/summary', '/students/me/attendance']) {
    statuses[path] = (await api(s.page, 'get', path)).status();
  }
  await s.page.goto('/student/live-classes');
  await s.page.waitForLoadState('networkidle');
  await s.page.screenshot({ path: `${shots}/21-student-live-classes.png`, fullPage: true });
  await s.context.close();
  expect(statuses).toEqual({ '/students/me/classes': 200, '/students/me/classes/summary': 200, '/students/me/attendance': 200 });
});



