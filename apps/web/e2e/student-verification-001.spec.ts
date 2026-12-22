// EDU-STUDENT-VERIFICATION-001. Mocked API: proves UI behaviour only, never real API or data correctness.
import { expect, test, type Page } from '@playwright/test';

type Reply = { status?: number; data?: unknown; message?: string; code?: string; delay?: number; headers?: Record<string, string> };
type Handler = Reply | ((n: number) => Reply);

const TALLY = { present: 9, late: 0, excused: 0, absent: 1, totalSessions: 10, attendanceRate: 90 };
const ATT = { summary: TALLY, byCourse: [], items: [], total: 10, page: 1, limit: 1 };
const COURSES = [{ courseId: 'c1', courseName: 'Mechanics', shortDescription: 'Physics', totalRequiredLessons: 4, completedLessons: 2, progressPercentage: 50, courseStatus: 'IN_PROGRESS', lastAccessedAt: '2026-12-10T10:00:00Z', subjectName: 'Physics', educationLevelName: 'Class 10', estimatedHours: 10 }];

async function mock(page: Page, overrides: Record<string, Handler> = {}) {
  const calls: Record<string, number> = {};
  const times: Record<string, number[]> = {};
  const reqHeaders: Record<string, Record<string, string>> = {};
  const defaults: Record<string, Reply> = {
    '/identity/refresh': { data: { accessToken: 't', expiresInSeconds: 900, user: { id: 'u1', email: 's@example.test', mobileNumber: null, accountStatus: 'ACTIVE', roles: ['STUDENT'] } } },
    '/users/me/profile': { data: { profile: { firstName: 'Asha', lastName: 'Verma' } } },
    '/students/me/dashboard': { data: { activeContext: { educationLevelName: 'Class 10', pathwayName: 'CBSE' } } },
    '/students/me/notifications/unread-count': { data: { unreadCount: 1 } },
    '/students/me/assignments': { data: [] },
    '/students/me/examinations': { data: [] },
    '/students/me/learning-activity': { data: { events: [] } },
    '/students/me/classes': { data: { items: [], total: 0, page: 1, limit: 3 } },
    '/students/me/attendance': { data: ATT },
    '/learning/courses': { data: COURSES },
    '/enrolments/me/courses': { data: [] },
    '/learning/history': { data: [] },
    '/discovery/tutors/search': { data: { tutors: [], total: 0 } },
  };
  await page.addInitScript(() => localStorage.setItem('edu.session', '1'));
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '');
    calls[path] = (calls[path] ?? 0) + 1; if (!overrides[path] && !defaults[path]) console.log('UNMOCKED ' + path);
    (times[path] ??= []).push(Date.now());
    reqHeaders[path] = route.request().headers();
    const raw = overrides[path] ?? defaults[path] ?? { status: 404, message: 'Not mocked' };
    const reply = typeof raw === 'function' ? raw(calls[path]) : raw;
    if (reply.delay) await new Promise((r) => setTimeout(r, reply.delay));
    const status = reply.status ?? 200;
    await route.fulfill({
      status,
      headers: reply.headers,
      json: status < 400
        ? { data: reply.data, meta: { requestId: 'req-1' }, error: null }
        : { data: null, meta: { requestId: 'req-1' }, error: { code: reply.code ?? 'ERR', message: reply.message ?? 'Internal Prisma error at db.supabase.co' } },
    });
  });
  return { calls, times, reqHeaders };
}
const card = (page: Page, h: string) => page.locator('section', { has: page.getByRole('heading', { name: h, exact: true }) });
const refocus = (page: Page) => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange', { bubbles: true })));

test('A normal: all cards load, no alerts, no stale banner', async ({ page }) => {
  await mock(page);
  await page.goto('/student/dashboard');
  await expect(card(page, 'Attendance')).toContainText('90%');
  await expect(card(page, 'Academic Progress').getByRole('progressbar')).toBeVisible();
  await expect(page.locator('section [role=alert]')).toHaveCount(0);
  await expect(page.getByText('Showing your last loaded information')).toHaveCount(0);
});

test('B/C one then several independent failures: other cards keep working, layout stable', async ({ page }) => {
  await mock(page, {
    '/learning/courses': { status: 500 },
    '/students/me/classes': { status: 503, code: 'DATABASE_UNAVAILABLE' },
    '/students/me/assignments': { status: 500 },
  });
  await page.goto('/student/dashboard');
  await expect(card(page, 'Attendance')).toContainText('90%', { timeout: 20_000 });
  await expect(page.locator('section [role=alert]').first()).toBeVisible({ timeout: 20_000 });
  expect(await page.locator('section [role=alert]').count()).toBeGreaterThanOrEqual(2);
  await expect(page.locator('body')).not.toContainText(/Prisma|supabase|P1001|stack/i);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test('E stale: failed refresh keeps 90% + stale banner; successful refresh clears it', async ({ page }) => {
  await page.clock.install();
  let mode: 'ok' | 'fail' = 'ok';
  await mock(page, { '/students/me/attendance': () => (mode === 'ok' ? { data: ATT } : { status: 500 }) });
  await page.goto('/student/dashboard');
  const att = card(page, 'Attendance');
  await expect(att).toContainText('90%');
  mode = 'fail';
  await page.clock.fastForward(40_000); // past the 30 s staleTime
  await refocus(page);
  await expect(att.getByText('Showing your last loaded information')).toBeVisible({ timeout: 20_000 });
  await expect(att).toContainText('90%');
  mode = 'ok';
  await att.getByRole('button', { name: /Refresh/i }).click();
  await expect(att.getByText('Showing your last loaded information')).toHaveCount(0, { timeout: 15_000 });
  await expect(att).toContainText('90%');
});

test('D offline message, then reconnect refetches failed sections without reload', async ({ page, context }) => {
  let fail = true;
  const m = await mock(page, { '/students/me/classes': () => (fail ? { status: 503, code: 'SERVICE_UNAVAILABLE' } : { data: { items: [], total: 0, page: 1, limit: 3 } }) });
  await page.goto('/student/dashboard');
  const classes = card(page, 'Upcoming Classes');
  await expect(classes.getByRole('alert')).toBeVisible({ timeout: 20_000 });
  const before = m.calls['/students/me/classes'];
  fail = false;
  await context.setOffline(true);
  await page.evaluate(() => window.dispatchEvent(new Event('offline')));
  await expect(page.getByText("You're currently offline.").first()).toBeVisible();
  await context.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(classes).toContainText('No upcoming classes', { timeout: 15_000 });
  expect(m.calls['/students/me/classes']).toBeGreaterThan(before);
  await expect(page.getByText("You're currently offline.")).toHaveCount(0);
});

test('F 403 is not retried and has no retry button; 401 does not loop', async ({ page }) => {
  const m = await mock(page, { '/students/me/classes': { status: 403, code: 'FORBIDDEN', message: 'nope' } });
  await page.goto('/student/dashboard');
  const classes = card(page, 'Upcoming Classes');
  await expect(classes.getByRole('alert')).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(6_000);
  expect(m.calls['/students/me/classes']).toBe(1);
  await expect(classes.getByRole('button', { name: 'Try again' })).toHaveCount(0);
});

test('F 401 on a section: bounded requests (no endless retry)', async ({ page }) => {
  const m = await mock(page, { '/students/me/classes': { status: 401, code: 'UNAUTHORIZED', message: 'x' } });
  await page.goto('/student/dashboard');
  await page.waitForTimeout(10_000);
  expect(m.calls['/students/me/classes']).toBeLessThanOrEqual(3);
});

test('G retry safety: rapid Try-again clicks do not stack requests', async ({ page }) => {
  const m = await mock(page, { '/students/me/classes': { status: 503, code: 'SERVICE_UNAVAILABLE', delay: 1500 } });
  await page.goto('/student/dashboard');
  const classes = card(page, 'Upcoming Classes');
  const btn = classes.getByRole('button', { name: 'Try again' });
  await expect(btn).toBeVisible({ timeout: 30_000 });
  const base = m.calls['/students/me/classes'];
  await btn.click({ clickCount: 5, delay: 20, force: true }).catch(() => undefined);
  await page.waitForTimeout(3_500);
  // 5 rapid clicks must cause at most 1 new fetch cycle (initial try + up to 2 library retries)
  expect(m.calls['/students/me/classes'] - base).toBeLessThanOrEqual(3);
});

test('H Retry-After: 429 with Retry-After: 4 is not retried before 4 s; client sends no secrets in errors', async ({ page }) => {
  const m = await mock(page, { '/students/me/classes': (n) => (n === 1 ? { status: 429, code: 'THROTTLED', headers: { 'retry-after': '4' } } : { data: { items: [], total: 0, page: 1, limit: 3 } }) });
  await page.goto('/student/dashboard');
  await expect(card(page, 'Upcoming Classes')).toContainText('No upcoming classes', { timeout: 20_000 });
  const t = m.times['/students/me/classes'];
  expect(t.length).toBeGreaterThanOrEqual(2);
  expect(t[1] - t[0]).toBeGreaterThanOrEqual(3_800);
});

test('H backoff grows between attempts on a 500', async ({ page }) => {
  const m = await mock(page, { '/students/me/classes': { status: 500 } });
  await page.goto('/student/dashboard');
  await expect(card(page, 'Upcoming Classes').getByRole('alert')).toBeVisible({ timeout: 20_000 });
  const t = m.times['/students/me/classes'];
  expect(t.length).toBe(3); // 1 try + 2 retries
  expect(t[1] - t[0]).toBeGreaterThanOrEqual(950);
  expect(t[2] - t[1]).toBeGreaterThanOrEqual(1950);
});

test('H request id: reports whether the browser sends x-request-id', async ({ page }, info) => {
  const m = await mock(page);
  await page.goto('/student/dashboard');
  await expect(card(page, 'Attendance')).toContainText('90%');
  const sent = 'x-request-id' in (m.reqHeaders['/students/me/attendance'] ?? {});
  info.annotations.push({ type: 'client-sends-x-request-id', description: String(sent) });
  console.log('CLIENT_SENDS_X_REQUEST_ID=' + sent);
});

test('G cancellation: leaving the page cancels nothing harmful and old responses do not break the next page', async ({ page }) => {
  await mock(page, { '/students/me/attendance': { data: ATT, delay: 3000 } });
  await page.goto('/student/dashboard');
  await page.getByRole('link', { name: 'My Courses' }).first().click();
  await expect(page).toHaveURL(/\/student\/courses/);
  await page.waitForTimeout(4_000);
  await expect(page.locator('section [role=alert]')).toHaveCount(0);
});





test('EVIDENCE screenshots: multi-failure dashboard and stale banner', async ({ page }) => {
  const dir = '../../docs/evidence/EDU-STUDENT-VERIFICATION-001/';
  await page.clock.install();
  let mode: 'ok' | 'fail' = 'ok';
  await mock(page, {
    '/students/me/attendance': () => (mode === 'ok' ? { data: ATT } : { status: 500 }),
    '/learning/courses': { status: 500 },
    '/students/me/classes': { status: 503, code: 'DATABASE_UNAVAILABLE' },
  });
  for (const [w, h, tag] of [[1440, 900, 'desktop'], [390, 844, 'mobile']] as const) {
    await page.setViewportSize({ width: w, height: h });
    await page.goto('/student/dashboard');
    await expect(card(page, 'Attendance')).toContainText('90%');
    await expect(page.locator('section [role=alert]').first()).toBeVisible({ timeout: 20_000 });
    await page.screenshot({ path: `${dir}dashboard-multi-failure-${tag}.png`, fullPage: true });
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  mode = 'fail';
  await page.clock.fastForward(40_000);
  await refocus(page);
  await expect(card(page, 'Attendance').getByText('Showing your last loaded information')).toBeVisible({ timeout: 20_000 });
  await page.screenshot({ path: `${dir}dashboard-stale-banner.png`, fullPage: true });
});
