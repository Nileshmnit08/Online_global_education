import { expect, test, type Page } from '@playwright/test';

type Reply = { status?: number; data?: unknown; message?: string; code?: string; delay?: number; headers?: Record<string, string> };

const COURSES = [
  {
    courseId: 'c1',
    courseName: 'Mechanics',
    shortDescription: 'Physics',
    totalRequiredLessons: 4,
    completedLessons: 2,
    progressPercentage: 50,
    courseStatus: 'IN_PROGRESS',
    lastAccessedAt: '2026-12-10T10:00:00Z',
    subjectName: 'Physics',
    educationLevelName: 'Class 10',
    estimatedHours: 10,
  },
];

const TALLY = { present: 9, late: 0, excused: 0, absent: 1, totalSessions: 10, attendanceRate: 90 };

async function mockDashboard(page: Page, overrides: Record<string, Reply | ((callIndex: number) => Reply)> = {}) {
  const calls: Record<string, number> = {};
  const defaults: Record<string, Reply> = {
    '/identity/refresh': { data: { accessToken: 't', expiresInSeconds: 900, user: { id: 'u1', email: 's@example.test', mobileNumber: null, accountStatus: 'ACTIVE', roles: ['STUDENT'] } } },
    '/users/me/profile': { data: { profile: { firstName: 'Asha', lastName: 'Verma' } } },
    '/students/me/dashboard': { data: { activeContext: { educationLevelName: 'Class 10', pathwayName: 'CBSE' } } },
    '/students/me/notifications/unread-count': { data: { unreadCount: 1 } },
    '/students/me/assignments': { data: [] },
    '/students/me/examinations': { data: [] },
    '/students/me/learning-activity': { data: { events: [] } },
    '/students/me/classes': { data: { items: [], total: 0, page: 1, limit: 3 } },
    '/students/me/attendance': { data: { summary: TALLY, byCourse: [], items: [], total: 10, page: 1, limit: 1 } },
    '/learning/courses': { data: COURSES },
    '/enrolments/me/courses': { data: [] },
    '/learning/history': { data: [] },
    '/discovery/tutors/search': { data: { tutors: [], total: 0 } },
  };

  await page.addInitScript(() => localStorage.setItem('edu.session', '1'));
  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace('/api/v1', '');
    calls[path] = (calls[path] ?? 0) + 1;
    const raw = overrides[path] ?? defaults[path] ?? { status: 404, message: 'Not mocked' };
    const reply = typeof raw === 'function' ? raw(calls[path]) : raw;
    if (reply.delay) await new Promise((r) => setTimeout(r, reply.delay));
    const status = reply.status ?? 200;
    await route.fulfill({
      status,
      headers: reply.headers,
      json:
        status < 400
          ? { data: reply.data, meta: { requestId: 'req-1' }, error: null }
          : { data: null, meta: { requestId: 'req-1' }, error: { code: reply.code ?? 'ERR', message: reply.message ?? 'Internal Prisma error' } },
    });
  });

  return { calls, overrides };
}

const card = (page: Page, heading: string) =>
  page.locator('section', { has: page.getByRole('heading', { name: heading, exact: true }) });

test('DATABASE_UNAVAILABLE shows calm friendly message without technical DB wording', async ({ page }) => {
  await mockDashboard(page, {
    '/students/me/attendance': { status: 503, code: 'DATABASE_UNAVAILABLE', message: 'Prisma P1001 db.supabase.co failed' },
  });
  await page.goto('/student/dashboard');
  const attendance = card(page, 'Attendance');
  await expect(attendance.getByRole('alert')).toContainText("We're having a little trouble loading this information", { timeout: 15_000 });
  await expect(attendance).not.toContainText(/Prisma|supabase|database/i);
  await expect(card(page, 'Academic Progress').getByRole('progressbar')).toBeVisible();
});

test('403 forbidden shows access restricted message without retry button', async ({ page }) => {
  await mockDashboard(page, {
    '/students/me/classes': { status: 403, code: 'FORBIDDEN', message: 'Forbidden' },
  });
  await page.goto('/student/dashboard');
  const classes = card(page, 'Upcoming Classes');
  await expect(classes.getByRole('alert')).toContainText("You don't have permission to view this section right now.");
  await expect(classes.getByRole('button', { name: 'Try again' })).toHaveCount(0);
});

test('preserves previously loaded data with stale banner when a refresh fails', async ({ page }) => {
  await mockDashboard(page, {
    '/students/me/attendance': (n) =>
      n === 1
        ? { data: { summary: TALLY, byCourse: [], items: [], total: 10, page: 1, limit: 1 } }
        : { status: 500, code: 'INTERNAL_SERVER_ERROR' },
  });
  await page.goto('/student/dashboard');
  const attendance = card(page, 'Attendance');
  await expect(attendance).toContainText('90%');

  // Navigate away and back to trigger refetch, or trigger offline/online recovery
  await page.getByRole('link', { name: 'My Courses' }).first().click();
  await expect(page).toHaveURL('/student/courses');
  await page.goBack();
  await expect(page).toHaveURL('/student/dashboard');

  // Previously loaded 90% remains visible alongside the calm stale notice
  await expect(attendance).toContainText('90%');
  await expect(attendance).toContainText('Showing your last loaded information', { timeout: 15_000 });
});

test('recovers automatically when browser comes back online', async ({ page, context }) => {
  let failClasses = true;
  await mockDashboard(page, {
    '/students/me/classes': () =>
      failClasses
        ? { status: 503, code: 'SERVICE_UNAVAILABLE' }
        : { data: { items: [], total: 0, page: 1, limit: 3 } },
  });
  await page.goto('/student/dashboard');
  const classes = card(page, 'Upcoming Classes');
  await expect(classes.getByRole('alert')).toBeVisible({ timeout: 15_000 });

  failClasses = false;
  await context.setOffline(true);
  await page.evaluate(() => window.dispatchEvent(new Event('offline')));
  await expect(page.getByText("You're currently offline.")).toBeVisible();

  await context.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(classes).toContainText('No upcoming classes', { timeout: 15_000 });
});
