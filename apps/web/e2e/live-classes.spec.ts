import { expect, test, type Page } from '@playwright/test';

const EVIDENCE = '../../docs/evidence/EDU-LIVE-001';

const now = Date.now();
const isoOffset = (mins: number) => new Date(now + mins * 60_000).toISOString();

function makeClasses() {
  return [
    {
      id: '11111111-1111-4111-8111-111111111111',
      title: 'Algebra — Session 4',
      description: 'Quadratic equations and discriminant analysis.',
      courseId: 'c1',
      courseTitle: 'Class 11 Mathematics',
      tutor: { id: 't1', name: 'Kirti Sharma' },
      student: { id: 's1', name: 'Aarav Patel' },
      startAt: isoOffset(-10),
      endAt: isoOffset(50),
      timezone: 'UTC',
      status: 'SCHEDULED',
      cancellationReason: null,
      inProgress: true,
      awaitingReview: false,
      hasMeetingLink: true,
      meetingUrl: 'https://meet.example.test/algebra-session-4',
      canJoin: true,
      joinOpensAt: isoOffset(-25),
      canReschedule: false,
      canCancel: false,
      canComplete: true,
      canEditLink: true,
    },
    {
      id: '22222222-2222-4222-8222-222222222222',
      title: 'Physics — Motion',
      description: 'Kinematics graphs and uniform acceleration.',
      courseId: 'c2',
      courseTitle: 'Class 11 Physics',
      tutor: { id: 't1', name: 'Kirti Sharma' },
      student: { id: 's2', name: 'Diya Rao' },
      startAt: isoOffset(90),
      endAt: isoOffset(150),
      timezone: 'UTC',
      status: 'SCHEDULED',
      cancellationReason: null,
      inProgress: false,
      awaitingReview: false,
      hasMeetingLink: true,
      meetingUrl: null,
      canJoin: false,
      joinOpensAt: isoOffset(75),
      canReschedule: true,
      canCancel: true,
      canComplete: false,
      canEditLink: true,
    },
    {
      id: '33333333-3333-4333-8333-333333333333',
      title: 'Biology — Cell Structure',
      description: 'Completed overview of eukaryotic organelles.',
      courseId: 'c3',
      courseTitle: 'Class 11 Biology',
      tutor: { id: 't1', name: 'Kirti Sharma' },
      student: { id: 's1', name: 'Aarav Patel' },
      startAt: isoOffset(-180),
      endAt: isoOffset(-120),
      timezone: 'UTC',
      status: 'COMPLETED',
      cancellationReason: null,
      inProgress: false,
      awaitingReview: false,
      hasMeetingLink: true,
      meetingUrl: null,
      canJoin: false,
      joinOpensAt: isoOffset(-195),
      canReschedule: false,
      canCancel: false,
      canComplete: false,
      canEditLink: false,
    },
  ];
}

async function setupAuth(page: Page, role: 'TUTOR' | 'STUDENT' | 'SUPER_ADMIN', options?: { failList?: boolean; empty?: boolean }) {
  const classes = options?.empty ? [] : makeClasses();
  let completed = false;
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => localStorage.setItem('edu.session', '1'));

  await page.route('**/api/v1/**', (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace('/api/v1', '');
    if (path === '/identity/refresh') {
      return route.fulfill({
        json: {
          data: {
            accessToken: 'test-token',
            expiresInSeconds: 900,
            user: { id: 'u1', email: `${role.toLowerCase()}@example.test`, roles: [role], fullName: role === 'TUTOR' ? 'Kirti Sharma' : 'Aarav Patel' },
          },
          meta: {},
          error: null,
        },
      });
    }
    if (path === '/users/me/profile') {
      return route.fulfill({ json: { data: { profile: { preferredLanguage: null } }, meta: {}, error: null } });
    }
    if (path.endsWith('/classes/summary')) {
      return route.fulfill({
        json: {
          data: {
            today: options?.empty ? 0 : 2,
            upcoming: options?.empty ? 0 : 2,
            completed: options?.empty ? 0 : completed ? 2 : 1,
            cancelled: 0,
            review: 0,
            scheduled: options?.empty ? 0 : 2,
            total: options?.empty ? 0 : 3,
            next: classes[0] ?? null,
            recentCompleted: classes[2] ? [classes[2]] : [],
          },
          meta: {},
          error: null,
        },
      });
    }
    if (path.endsWith('/complete') && route.request().method() === 'POST') {
      completed = true;
      classes[0] = { ...classes[0], status: 'COMPLETED', inProgress: false, canJoin: false, canComplete: false, meetingUrl: null };
      return route.fulfill({ json: { data: classes[0], meta: {}, error: null } });
    }
    // EDU-TUTOR-E2E-004: a started class's details page now shows the tutor's attendance register (EDU-TUTOR-E2E-003),
    // so it is answered with the register the API returns, not the notification catch-all below.
    const register = /\/classes\/([0-9a-f-]+)\/attendance$/.exec(path);
    if (register) {
      const found = classes.find((c) => c.id === register[1]) ?? classes[0];
      return route.fulfill({
        json: {
          data: { id: found.id, deliveryFormat: 'ONLINE', bookingType: 'PRIVATE', venueName: null, participants: [{ studentId: found.student.id, studentName: found.student.name, studentCode: 'STU-0000AAAA', attendanceStatus: 'PENDING', notes: null }] },
          meta: {},
          error: null,
        },
      });
    }
    if (/\/classes\/[0-9a-f-]+$/.test(path)) {
      const id = path.split('/').pop();
      const found = classes.find((c) => c.id === id) ?? classes[0];
      return route.fulfill({
        json: {
          data: { ...found, history: [{ type: 'CREATED', at: isoOffset(-1440), by: 'Kirti Sharma', previousStartAt: null, newStartAt: found.startAt, reason: null }] },
          meta: {},
          error: null,
        },
      });
    }
    if (path.endsWith('/classes')) {
      if (options?.failList) {
        return route.fulfill({ status: 503, json: { data: null, error: { code: 'SERVICE_UNAVAILABLE', message: 'Classes service unavailable' } } });
      }
      const tab = url.searchParams.get('tab');
      const filtered = tab === 'upcoming'
        ? classes.filter((c) => c.status === 'SCHEDULED')
        : tab === 'completed'
          ? classes.filter((c) => c.status === 'COMPLETED')
          : tab === 'today'
            ? classes.filter((c) => c.inProgress)
            : classes;
      return route.fulfill({ json: { data: { items: filtered, total: filtered.length, page: 1, limit: 50 }, meta: {}, error: null } });
    }
    return route.fulfill({ json: { data: { unreadCount: 0, notifications: [] }, meta: {}, error: null } });
  });

  return { errors };
}

test('admin live-classes remains a coming soon preview', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const { errors } = await setupAuth(page, 'SUPER_ADMIN');
  await page.goto('/admin/live-classes');
  await expect(page.getByRole('main').getByRole('heading', { name: 'Live Classes Are Coming Soon' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('tutor live-classes replaces Coming Soon with real dashboard, filters, classroom link, and end-class flow', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const { errors } = await setupAuth(page, 'TUTOR');
  await page.goto('/tutor/live-classes');

  const main = page.getByRole('main');
  await expect(main.getByRole('heading', { name: 'Live Classes', level: 1 })).toBeVisible();
  await expect(main.getByText('Live Classes Are Coming Soon')).toHaveCount(0);
  await expect(main.getByText('Algebra — Session 4')).toBeVisible();
  await expect(main.getByRole('link', { name: 'Join classroom: Algebra — Session 4' })).toHaveAttribute('href', 'https://meet.example.test/algebra-session-4');
  await page.screenshot({ path: `${EVIDENCE}/tutor-live-classes-desktop.png`, fullPage: true });

  // Filter Ongoing & Completed
  await main.getByRole('tab', { name: 'Ongoing' }).click();
  await expect(main.getByText('Algebra — Session 4')).toBeVisible();
  await expect(main.getByText('Biology — Cell Structure')).toHaveCount(0);

  await main.getByRole('tab', { name: 'Completed' }).click();
  await expect(main.getByText('Biology — Cell Structure')).toBeVisible();
  await page.screenshot({ path: `${EVIDENCE}/tutor-live-classes-completed.png`, fullPage: true });

  // End class
  await main.getByRole('tab', { name: 'All Classes' }).click();
  await main.getByRole('button', { name: 'End Class' }).click();
  await main.getByRole('button', { name: 'End Class' }).click();
  await expect(main.getByText('Class session marked as completed.')).toBeVisible();

  // Class details
  await page.goto('/tutor/classes/11111111-1111-4111-8111-111111111111');
  await expect(main.getByRole('heading', { name: 'Class details', level: 1 })).toBeVisible();
  await expect(main.getByText('Attendance register')).toBeVisible();
  await expect(main.getByText('Aarav Patel').first()).toBeVisible();
  await page.screenshot({ path: `${EVIDENCE}/tutor-class-details.png`, fullPage: true });
  expect(errors).toEqual([]);
});

test('tutor live-classes shows empty and error states cleanly', async ({ page }) => {
  await setupAuth(page, 'TUTOR', { empty: true });
  await page.goto('/tutor/live-classes');
  await expect(page.getByRole('main').getByText('No classes found')).toBeVisible();

  await page.unroute('**/api/v1/**');
  await setupAuth(page, 'TUTOR', { failList: true });
  await page.goto('/tutor/live-classes');
  await expect(page.getByRole('main').getByRole('button', { name: 'Try again' })).toBeVisible({ timeout: 10_000 });
});

test('student live-classes shows joinable live session, waiting state, and mobile responsive layout', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const { errors } = await setupAuth(page, 'STUDENT');
  await page.goto('/student/live-classes');

  const main = page.getByRole('main');
  await expect(main.getByRole('heading', { name: 'Live Classes', level: 1 })).toBeVisible();
  await expect(main.getByText('Live Classes Are Coming Soon')).toHaveCount(0);
  await expect(main.getByRole('link', { name: 'Join classroom: Algebra — Session 4' })).toHaveAttribute('href', 'https://meet.example.test/algebra-session-4');
  await expect(main.getByText('Waiting for classroom window — opens 15 minutes before start.')).toBeVisible();
  await page.screenshot({ path: `${EVIDENCE}/student-live-classes-desktop.png`, fullPage: true });

  await page.setViewportSize({ width: 375, height: 812 });
  await expect(main.getByRole('heading', { name: 'Live Classes', level: 1 })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: `${EVIDENCE}/student-live-classes-mobile.png`, fullPage: true });
  expect(errors).toEqual([]);
});

test('unauthenticated user is redirected to login from tutor live-classes', async ({ page }) => {
  await page.goto('/tutor/live-classes');
  await expect(page).toHaveURL(/\/login\?next=%2Ftutor%2Flive-classes/);
});
