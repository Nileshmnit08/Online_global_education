import { mkdirSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

// The API is mocked here: these tests cover the student dashboard, not the backend.
// EDU-STUDENT-DASHBOARD-UI-001 redesigned the page; the tests of the removed widgets (stat tiles, Continue Learning, quick links,
// work summary) were replaced by the tests below, which check the same data through the new cards.
type Reply = { status?: number; data?: unknown; message?: string; delay?: number };

const SHOTS = '../../docs/evidence/EDU-STUDENT-DASHBOARD-UI-001/screenshots';

const learning = (courseId: string, courseName: string, completed: number, opened: string | null, subjectName: string | null = 'Physics') => ({
  courseId, courseName, shortDescription: `About ${courseName}`, totalRequiredLessons: 4, completedLessons: completed,
  progressPercentage: completed * 25, courseStatus: completed === 4 ? 'COMPLETED' : completed ? 'IN_PROGRESS' : 'NOT_STARTED', lastAccessedAt: opened,
  subjectName, educationLevelName: 'Class 10', estimatedHours: 10,
});
const enrolment = (courseId: string, title: string, status = 'ACTIVE') => ({
  id: `e-${courseId}`, courseId, status, createdAt: '2026-03-05T12:00:00Z', enrolmentSource: 'DIRECT', course: { title, status: 'PUBLISHED', subjectName: null },
});

const COURSES = [
  learning('c1', 'Mechanics', 1, '2026-12-10T10:00:00Z'),
  learning('c2', 'Optics', 4, '2026-12-01T10:00:00Z'),
  learning('c3', 'Algebra', 2, null, 'Mathematics'),
];

const at = (ms: number) => new Date(Date.now() + ms).toISOString();
const DAY = 8.64e7;

const klass = (id: string, over: object = {}) => ({
  id, title: `Class ${id}`, description: null, courseId: 'c1', courseTitle: 'Mechanics', bookingType: 'PRIVATE', deliveryFormat: 'ONLINE',
  tutor: { id: 't1', name: 'Dr Rao' }, student: { id: 'u1', name: 'Asha Verma' }, startAt: at(DAY), endAt: at(DAY + 36e5), timezone: 'UTC', status: 'SCHEDULED',
  cancellationReason: null, inProgress: false, awaitingReview: false, hasMeetingLink: true, meetingUrl: null, canJoin: false, joinOpensAt: at(DAY - 9e5),
  canReschedule: false, canCancel: false, canComplete: false, canEditLink: false, ...over,
});
const work = (id: string, dueAt: string, status?: string) => ({
  id, courseId: 'c1', title: id, dueAt, latestSubmission: status ? { submissionStatus: status, submittedAt: dueAt, isLate: false, attemptNumber: 1 } : null,
});
const exam = (id: string, startAt: string) => ({ id, courseId: 'c1', title: id, durationMinutes: 30, startAt, endAt: at(9e8), status: 'PUBLISHED', attemptLimit: 1, attempts: [] });
const TALLY = { present: 46, late: 0, excused: 0, absent: 4, totalSessions: 50, attendanceRate: 92 };

async function mockApi(page: Page, override: Record<string, Reply> = {}, role: string | null = 'STUDENT') {
  const calls: string[] = [];
  const replies: Record<string, Reply> = {
    '/identity/refresh': role
      ? { data: { accessToken: 't', expiresInSeconds: 900, user: { id: 'u1', email: 's@example.test', mobileNumber: null, accountStatus: 'ACTIVE', roles: [role] } } }
      : { status: 401, message: 'No session' },
    '/users/me/profile': { data: { profile: { firstName: 'Asha', lastName: 'Verma' } } },
    '/students/me/dashboard': { data: { activeContext: { educationLevelName: 'Class 10', pathwayName: 'CBSE' } } },
    '/students/me/notifications/unread-count': { data: { unreadCount: 3 } },
    '/students/me/assignments': { data: [work('Algebra Worksheet', at(DAY)), work('Late essay', at(-2 * DAY)), work('Sent already', at(DAY), 'SUBMITTED')] },
    '/students/me/examinations': { data: [exam('Chapter 5 Quiz', at(3 * DAY))] },
    '/students/me/learning-activity': { data: { events: [] } },
    '/students/me/classes': { data: { items: [klass('A', { canJoin: true, meetingUrl: 'https://meet.example.test/a' }), klass('B', { deliveryFormat: 'OFFLINE', startAt: at(2 * DAY), endAt: at(2 * DAY + 36e5) })], total: 2, page: 1, limit: 3 } },
    '/students/me/attendance': { data: { summary: TALLY, byCourse: [], items: [], total: 50, page: 1, limit: 1 } },
    '/learning/courses': { data: COURSES },
    '/enrolments/me/courses': { data: [enrolment('c1', 'Mechanics'), enrolment('c2', 'Optics'), enrolment('c3', 'Algebra'), enrolment('c4', 'Fields', 'DROPPED')] },
    '/learning/history': { data: [{ id: 'h1', courseId: 'c1', lessonId: 'l1', eventType: 'LESSON_COMPLETED', occurredAt: '2026-12-10T10:00:00Z' }] },
    '/discovery/tutors/search': { data: { tutors: [{ tutorId: 't1', displayName: 'Dr Rao', languages: [], courseIds: ['c1'] }], total: 1 } },
    ...override,
  };
  if (role) await page.addInitScript(() => localStorage.setItem('edu.session', '1'));
  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace('/api/v1', '');
    calls.push(path + url.search);
    const reply = replies[path] ?? { status: 404, message: 'Not mocked' };
    if (reply.delay) await new Promise((r) => setTimeout(r, reply.delay));
    const status = reply.status ?? 200;
    await route.fulfill({ status, json: status < 400 ? { data: reply.data, meta: {}, error: null } : { data: null, error: { code: 'X', message: reply.message ?? 'Failed' } } });
  });
  return { calls, replies };
}

const card = (page: Page, heading: string) => page.locator('section', { has: page.getByRole('heading', { name: heading, exact: true }) });
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test('the header shows the student, class and programme, the bell and the four ways onward', async ({ page }) => {
  await mockApi(page);
  await page.goto('/dashboard');
  await expect(page).toHaveURL('/student/dashboard');
  const welcome = page.getByRole('region', { name: 'Welcome' });
  await expect(welcome.getByRole('heading', { name: 'Welcome, Asha' })).toBeVisible();
  await expect(welcome).toContainText('Class 10 • CBSE');
  await expect(welcome).toContainText('Student dashboard');
  await expect(welcome.getByRole('link', { name: 'Notifications, 3 unread' })).toHaveAttribute('href', '/student/notifications');
  const nav = welcome.getByRole('navigation', { name: 'Quick navigation' });
  const links = await nav.getByRole('link').evaluateAll((all) => all.map((a) => [a.textContent?.trim(), a.getAttribute('href')]));
  expect(links).toEqual([['Overview', '/student/dashboard'], ['My Courses', '/student/courses'], ['Assignments', '/student/assignments'], ['Profile', '/student/profile']]);
  await expect(nav.getByRole('link', { name: 'Overview' })).toHaveAttribute('aria-current', 'page');
});

test('Academic Progress adds lessons per subject and opens the course or the list', async ({ page }) => {
  await mockApi(page);
  await page.goto('/student/dashboard');
  const c = card(page, 'Academic Progress');
  // Physics: Mechanics 1/4 + Optics 4/4 = 5/8; Mathematics: Algebra 2/4.
  await expect(c.getByRole('progressbar', { name: 'Physics progress' })).toHaveAttribute('aria-valuenow', '63');
  await expect(c.getByRole('progressbar', { name: 'Mathematics progress' })).toHaveAttribute('aria-valuenow', '50');
  await expect(c).toContainText('Overall: 58% · 7 of 12 lessons completed');
  await expect(c.getByRole('link', { name: /^Mathematics/ })).toHaveAttribute('href', '/student/courses/c3');
  await expect(c.getByRole('link', { name: /^Physics/ })).toHaveAttribute('href', '/student/courses');
});

test('Upcoming Classes lists the server’s upcoming classes and joins only where the server allows it', async ({ page }) => {
  const mock = await mockApi(page);
  await page.goto('/student/dashboard');
  const c = card(page, 'Upcoming Classes');
  await expect(c.getByRole('listitem')).toHaveCount(2);
  await expect(c.getByRole('listitem').first()).toContainText('Online');
  await expect(c.getByRole('listitem').nth(1)).toContainText('In person');
  await expect(c.getByRole('link', { name: 'Join class: Class A' })).toHaveAttribute('href', 'https://meet.example.test/a');
  await expect(c.getByRole('link', { name: /Join class/ })).toHaveCount(1);
  await expect(c.getByRole('link', { name: 'View All' })).toHaveAttribute('href', '/student/classes?tab=upcoming');
  expect(mock.calls.some((p) => p.startsWith('/students/me/classes?tab=upcoming&limit=3'))).toBe(true);
});

test('Assignments & Exams merges pending work soonest first, with urgency in words and links to the existing pages', async ({ page }) => {
  await mockApi(page);
  await page.goto('/student/dashboard');
  const c = card(page, 'Assignments & Exams');
  const rows = c.getByRole('listitem');
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toContainText('Late essay');
  await expect(rows.nth(0)).toContainText('Overdue');
  await expect(rows.nth(1)).toContainText('Algebra Worksheet');
  await expect(rows.nth(1)).toContainText('Due tomorrow');
  await expect(rows.nth(2)).toContainText('Chapter 5 Quiz');
  await expect(rows.nth(2)).toContainText('Starts in 3 days');
  await expect(c).not.toContainText('Sent already');
  await expect(c.getByRole('link', { name: 'Algebra Worksheet' })).toHaveAttribute('href', '/student/assignments/Algebra Worksheet');
  await expect(c.getByRole('link', { name: 'Chapter 5 Quiz' })).toHaveAttribute('href', '/student/examinations/Chapter 5 Quiz');
  await expect(c.getByRole('link', { name: 'View All' })).toHaveAttribute('href', '/student/assignments');
});

test('Attendance shows the server’s rate and counts, with a text description of the ring', async ({ page }) => {
  await mockApi(page);
  await page.goto('/student/dashboard');
  const c = card(page, 'Attendance');
  await expect(c.getByRole('img', { name: 'Attendance 92 percent: 46 of 50 marked classes attended' })).toBeVisible();
  const counts = await c.locator('dl > div').evaluateAll((rows) => rows.map((r) => r.textContent));
  expect(counts).toEqual(['Total classes50', 'Present46', 'Late0', 'Excused0', 'Absent4']);
});

test('Attendance with no marked classes says so instead of showing 0% or NaN', async ({ page }) => {
  await mockApi(page, { '/students/me/attendance': { data: { summary: { present: 0, late: 0, excused: 0, absent: 0, totalSessions: 0, attendanceRate: null }, byCourse: [], items: [], total: 0, page: 1, limit: 1 } } });
  await page.goto('/student/dashboard');
  await expect(card(page, 'Attendance')).toContainText('No classes marked yet');
  await expect(page.getByRole('main')).not.toContainText('NaN');
});

test('Learning Information and Recent Activity show the real records', async ({ page }) => {
  await mockApi(page);
  await page.goto('/student/dashboard');
  const info = card(page, 'Learning Information');
  await expect(info).toContainText('Enrolled Courses (3)');
  const mech = info.getByRole('listitem').filter({ hasText: 'Mechanics' });
  await expect(mech).toContainText('Physics • Class 10');
  await expect(mech).toContainText('Tutor: Dr Rao');
  await expect(mech.getByRole('link', { name: 'Mechanics' })).toHaveAttribute('href', '/student/courses/c1');
  const activity = card(page, 'Recent Activity');
  await expect(activity).toContainText('Completed a lesson in Mechanics');
});

test('a new student gets friendly empty states and no invented figures', async ({ page }) => {
  await mockApi(page, {
    '/learning/courses': { data: [] }, '/enrolments/me/courses': { data: [] }, '/learning/history': { data: [] }, '/students/me/assignments': { data: [] },
    '/students/me/examinations': { data: [] }, '/students/me/classes': { data: { items: [], total: 0, page: 1, limit: 3 } },
    '/students/me/attendance': { data: { summary: { ...TALLY, present: 0, absent: 0, totalSessions: 0, attendanceRate: null }, byCourse: [], items: [], total: 0, page: 1, limit: 1 } },
  });
  await page.goto('/student/dashboard');
  for (const text of ['No subject progress yet', 'No upcoming classes', 'No activity yet', 'No courses enrolled yet', 'Nothing pending', 'No classes marked yet']) await expect(page.getByText(text).first()).toBeVisible();
  await expect(card(page, 'Learning Information').getByRole('link', { name: 'Browse the catalogue' })).toHaveAttribute('href', '/student/explore');
});

test('one failing card does not break the others, and it can be retried', async ({ page }) => {
  const mock = await mockApi(page, { '/students/me/classes': { status: 500, delay: 300 } });
  await page.goto('/student/dashboard');
  await expect(card(page, 'Upcoming Classes').getByRole('alert')).toContainText("We're having a little trouble loading this information", { timeout: 15_000 });
  await expect(card(page, 'Academic Progress').getByRole('progressbar').first()).toBeVisible();
  await expect(card(page, 'Attendance')).toContainText('46');
  mock.replies['/students/me/classes'] = { data: { items: [klass('Z')], total: 1, page: 1, limit: 3 } };
  await card(page, 'Upcoming Classes').getByRole('button', { name: 'Try again' }).click();
  await expect(card(page, 'Upcoming Classes').getByRole('listitem')).toHaveCount(1);
});

test('the dashboard asks only for the signed-in student’s own records, once each', async ({ page }) => {
  const mock = await mockApi(page);
  await page.goto('/student/dashboard');
  await expect(card(page, 'Attendance')).toContainText('46');
  await expect(card(page, 'Assignments & Exams').getByRole('listitem')).toHaveCount(3);
  await page.waitForLoadState('networkidle');
  // No student id ever leaves the browser: every record comes from a "me" or token-scoped path.
  for (const call of mock.calls) expect(call).not.toMatch(/studentId|student_id|userId/i);
  const count = (path: string) => mock.calls.filter((c) => c.split('?')[0] === path).length;
  for (const path of ['/learning/courses', '/students/me/assignments', '/students/me/examinations', '/students/me/attendance', '/students/me/classes', '/students/me/dashboard', '/enrolments/me/courses']) {
    expect(count(path), path).toBe(1);
  }
  // Subjects and levels come with the learning list: no request per course.
  expect(mock.calls.filter((c) => /^\/courses\/c\d/.test(c))).toEqual([]);
});

test('signed-out visitors and other roles cannot open it', async ({ page }) => {
  await mockApi(page, {}, null);
  await page.goto('/dashboard');
  await expect(page).toHaveURL(`/login?next=${encodeURIComponent('/student/dashboard')}`);
});

test('another role is sent to its own portal', async ({ page }) => {
  await mockApi(page, {}, 'PARENT');
  await page.goto('/student/dashboard');
  await expect(page).toHaveURL(/\/parent\/dashboard/);
});

test('every card opens an existing page', async ({ page }) => {
  await mockApi(page);
  await page.goto('/student/dashboard');
  await expect(card(page, 'Attendance')).toContainText('46');
  const main = page.getByRole('main');
  const hrefs = new Set(await main.getByRole('link').evaluateAll((all) => all.map((a) => a.getAttribute('href') ?? '')));
  for (const href of ['/student/progress', '/student/classes?tab=upcoming', '/student/assignments', '/student/courses', '/student/analytics/attendance']) expect(hrefs, href).toContain(href);
  for (const [name, url] of [['Academic Progress', '/student/progress'], ['Attendance', '/student/analytics/attendance']] as const) {
    await card(page, name).getByRole('link', { name }).first().click();
    await expect(page).toHaveURL(url);
    await page.goBack();
  }
});

test('the dashboard can be used by keyboard and its controls are named', async ({ page }) => {
  await mockApi(page);
  await page.goto('/student/dashboard');
  const welcome = page.getByRole('region', { name: 'Welcome' });
  await welcome.getByRole('link', { name: 'My Courses' }).focus();
  await expect(welcome.getByRole('link', { name: 'My Courses' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL('/student/courses');
  // Every link and button in the dashboard has an accessible name.
  await page.goBack();
  await expect(card(page, 'Attendance')).toContainText('46');
  const unnamed = await page.getByRole('main').locator('a, button').evaluateAll((all) => all.filter((e) => !(e.textContent?.trim() || e.getAttribute('aria-label'))).length);
  expect(unnamed).toBe(0);
});

for (const [width, height] of [[1440, 1000], [1280, 900], [768, 1024], [390, 844], [360, 740]] as const) {
  test(`fits ${width}px with long names, no overflow and no overlapping cards`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const long = 'Anextraordinarilylongcoursenamewithnobreaks'.repeat(3);
    await mockApi(page, { '/learning/courses': { data: [{ ...learning('c1', long, 1, '2026-12-10T10:00:00Z'), shortDescription: long }, ...COURSES.slice(1)] } });
    await page.goto('/student/dashboard');
    await expect(card(page, 'Learning Information').getByRole('listitem').first()).toBeVisible();
    await expect(card(page, 'Attendance')).toContainText('46');
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    // Cards must not overlap each other.
    const boxes = await page.locator('[data-testid="student-composition"] > div > section, [data-testid="student-composition"] > section').evaluateAll((els) =>
      els.map((e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y + scrollY, w: r.width, h: r.height }; }));
    expect(boxes.length).toBeGreaterThanOrEqual(7);
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i], b = boxes[j];
      const overlap = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 1 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 1;
      expect(overlap, `cards ${i} and ${j} overlap at ${width}px`).toBe(false);
    }
  });

  test(`screenshot at ${width}px`, async ({ page }) => {
    mkdirSync(SHOTS, { recursive: true });
    await page.setViewportSize({ width, height });
    await mockApi(page);
    await page.goto('/student/dashboard');
    await expect(card(page, 'Attendance')).toContainText('46');
    await expect(card(page, 'Academic Progress').getByRole('progressbar').first()).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/student-dashboard-${width}.png`, fullPage: true });
  });
}
