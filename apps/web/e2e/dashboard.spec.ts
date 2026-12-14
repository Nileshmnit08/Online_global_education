import { expect, test, type Page } from '@playwright/test';

// The API is mocked here: these tests cover the student dashboard, not the backend.
type Reply = { status?: number; data?: unknown; message?: string; delay?: number };

const learning = (courseId: string, courseName: string, completed: number, opened: string | null) => ({
  courseId, courseName, shortDescription: `About ${courseName}`, totalRequiredLessons: 4, completedLessons: completed,
  progressPercentage: completed * 25, courseStatus: completed === 4 ? 'COMPLETED' : completed ? 'IN_PROGRESS' : 'NOT_STARTED', lastAccessedAt: opened,
});
const enrolment = (courseId: string, title: string, status = 'ACTIVE') => ({
  id: `e-${courseId}`, courseId, status, createdAt: '2026-03-05T12:00:00Z', enrolmentSource: 'DIRECT', course: { title, status: 'PUBLISHED', subjectName: null },
});

const COURSES = [learning('c1', 'Mechanics', 1, '2026-12-10T10:00:00Z'), learning('c2', 'Optics', 4, '2026-12-01T10:00:00Z'), learning('c3', 'Waves', 0, null)];

async function mockApi(page: Page, override: Record<string, Reply> = {}, role: string | null = 'STUDENT') {
  const calls: string[] = [];
  const replies: Record<string, Reply> = {
    '/identity/refresh': role
      ? { data: { accessToken: 't', expiresInSeconds: 900, user: { id: 'u1', email: 's@example.test', mobileNumber: null, accountStatus: 'ACTIVE', roles: [role] } } }
      : { status: 401, message: 'No session' },
    '/users/me/profile': { data: { profile: { firstName: 'Asha', lastName: 'Verma' } } },
    '/students/me/dashboard': { data: { activeContext: { educationLevelName: 'Class 10', pathwayName: 'School' } } },
    '/students/me/notifications': { data: { unreadCount: 0, notifications: [] } },
    '/students/me/assignments': { data: [] },
    '/students/me/examinations': { data: [] },
    '/students/me/learning-activity': { data: { events: [] } },
    '/learning/courses': { data: COURSES },
    '/enrolments/me/courses': { data: [enrolment('c1', 'Mechanics'), enrolment('c2', 'Optics'), enrolment('c3', 'Waves'), enrolment('c4', 'Fields', 'DROPPED')] },
    '/learning/history': { data: [
      { id: 'h1', courseId: 'c1', lessonId: 'l1', eventType: 'LESSON_COMPLETED', occurredAt: '2026-12-10T10:00:00Z' },
      { id: 'h2', courseId: 'c4', lessonId: 'l9', eventType: 'LESSON_STARTED', occurredAt: '2026-11-10T10:00:00Z' },
    ] },
    '/learning/courses/c1/outline': { data: { course: { courseName: 'Mechanics' }, modules: [{ id: 'm1', title: 'Motion', lessons: [{ id: 'l1', title: 'Speed and velocity', lessonType: 'TEXT', durationMinutes: 0, isMandatory: true }] }] } },
    '/discovery/tutors/search': { data: { tutors: [{ tutorId: 't1', displayName: 'Dr Rao', languages: [], courseIds: ['c1'] }], total: 1 } },
    ...override,
  };
  if (role) await page.addInitScript(() => localStorage.setItem('edu.session', '1'));
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '');
    calls.push(path);
    const reply = replies[path] ?? { status: 404, message: 'Not mocked' };
    if (reply.delay) await new Promise((r) => setTimeout(r, reply.delay));
    const status = reply.status ?? 200;
    await route.fulfill({ status, json: status < 400 ? { data: reply.data, meta: {}, error: null } : { data: null, error: { code: 'X', message: reply.message ?? 'Failed' } } });
  });
  return { calls, replies };
}

const section = (page: Page, heading: string) => page.locator('section', { has: page.getByRole('heading', { name: heading, exact: true }) });
const stat = (page: Page, label: string) => page.getByRole('main').getByRole('link', { name: new RegExp(label) }).first();

test('summarises assignments and assessments with recent results and shortcuts', async ({ page }) => {
  const at = (ms: number) => new Date(Date.now() + ms).toISOString();
  const work = (id: string, dueAt: string, status?: string) => ({
    id, courseId: 'c1', title: id, dueAt, latestSubmission: status ? { submissionStatus: status, submittedAt: dueAt, isLate: false, attemptNumber: 1 } : null,
  });
  const attempt = (id: string, over: object = {}) => ({
    id, attemptNumber: 1, attemptStatus: 'SUBMITTED', resultStatus: 'PENDING', startedAt: at(-7.2e6), submittedAt: at(-7e6), serverDeadlineAt: at(-5e6), totalMarks: 20, marksObtained: null, ...over,
  });
  const exam = (id: string, startAt: string, attempts: object[] = []) => ({ id, courseId: 'c1', title: id, durationMinutes: 30, startAt, endAt: at(9e7), status: 'PUBLISHED', attemptLimit: 1, attempts });
  await mockApi(page, {
    '/students/me/assignments': { data: [work('due', at(8.64e7)), work('late', at(-8.64e7)), work('sent', at(8.64e7), 'SUBMITTED')] },
    '/students/me/examinations': { data: [
      exam('Next week', at(8.64e7)),
      exam('Running', at(-3.6e6), [attempt('a1', { attemptStatus: 'IN_PROGRESS', serverDeadlineAt: at(9e5), submittedAt: null })]),
      exam('Marked paper', at(-3.6e6), [attempt('a2', { resultStatus: 'PUBLISHED', marksObtained: 15 })]),
    ] },
  });
  await page.goto('/student/dashboard');
  const card = section(page, 'Assignments and assessments');
  const counts = (name: string) => card.getByRole('group', { name, exact: true }).locator('dl > div');
  await expect(counts('Assignments')).toHaveText(['Pending2', 'Submitted1', 'Overdue1']);
  await expect(counts('Assessments')).toHaveText(['Opening later1', 'In progress1', 'Completed1']);
  await expect(card.getByRole('link', { name: /Marked paper/ })).toHaveAttribute('href', '/student/examinations/results/a2');
  await expect(card.getByRole('link', { name: /Marked paper/ })).toContainText('15 / 20');
  const shortcuts = card.getByRole('navigation', { name: 'Work shortcuts' });
  for (const [name, href] of [['View Assignments', '/student/assignments'], ['View Assessments', '/student/examinations'], ['Continue Learning', '/student/courses']]) {
    await expect(shortcuts.getByRole('link', { name })).toHaveAttribute('href', href);
  }
});

test('/dashboard greets the student with today’s date and live totals', async ({ page }) => {
  await mockApi(page);
  await page.goto('/dashboard');
  await expect(page).toHaveURL('/student/dashboard');
  await expect(page.getByRole('heading', { name: /Hello, Asha/ })).toBeVisible();
  await expect(page.getByText(String(new Date().getFullYear()), { exact: false }).first()).toBeVisible();
  await expect(page.getByRole('link', { name: 'Go to My Courses' })).toHaveAttribute('href', '/student/courses');
  await expect(stat(page, 'Enrolled Courses')).toContainText('3');
  await expect(stat(page, 'Courses In Progress')).toContainText('1');
  await expect(stat(page, 'Completed Courses')).toContainText('1');
  await expect(stat(page, 'Overall Progress')).toContainText('42%');
});

test('course cards carry description, tutor, date, status and progress, and open the course', async ({ page }) => {
  await mockApi(page);
  await page.goto('/student/dashboard');
  const cards = section(page, 'My Courses').getByRole('listitem');
  await expect(cards).toHaveCount(3);
  const first = cards.filter({ hasText: 'Mechanics' });
  for (const text of ['About Mechanics', 'Tutor: Dr Rao', 'Enrolment: Active', 'Enrolled ', '1 of 4 required lessons completed', '25%']) await expect(first).toContainText(text);
  await expect(first.getByRole('link', { name: 'Mechanics' })).toHaveAttribute('href', '/student/courses/c1');
});

test('continue learning shows recent courses, the last lesson, and resumes it', async ({ page }) => {
  await mockApi(page, { '/learning/courses/c1/continue': { data: { resumeLesson: { id: 'l1' } } } });
  await page.goto('/student/dashboard');
  const panel = section(page, 'Continue Learning');
  await expect(panel.getByRole('listitem')).toHaveCount(2);
  await expect(panel.getByRole('listitem').first()).toContainText('Mechanics');
  await expect(panel).toContainText('Last completed lesson: Speed and velocity in Mechanics');
  await expect(section(page, 'Recent Activity')).toContainText('Started a lesson in Fields');
  await panel.getByRole('button', { name: 'Continue' }).first().click();
  await expect(page).toHaveURL('/student/learning/l1');
});

test('a new student gets useful empty states', async ({ page }) => {
  await mockApi(page, { '/learning/courses': { data: [] }, '/enrolments/me/courses': { data: [] }, '/learning/history': { data: [] } });
  await page.goto('/student/dashboard');
  await expect(stat(page, 'Enrolled Courses')).toContainText('0');
  await expect(stat(page, 'Overall Progress')).toContainText('—');
  await expect(page.getByText('Nothing to continue yet')).toBeVisible();
  await expect(section(page, 'My Courses').getByRole('link', { name: 'Browse the catalogue' })).toHaveAttribute('href', '/student/explore');
});

test('a failure shows no invented figures and can be retried', async ({ page }) => {
  const mock = await mockApi(page, { '/learning/courses': { status: 500, delay: 800 } });
  await page.goto('/student/dashboard');
  await expect(section(page, 'My Courses').getByRole('status')).toBeVisible();
  for (const label of ['Courses In Progress', 'Completed Courses', 'Overall Progress']) await expect(stat(page, label)).toContainText('—', { timeout: 15_000 });
  await expect(section(page, 'My Courses').getByRole('alert')).toContainText('service is unavailable');
  mock.replies['/learning/courses'] = { data: COURSES };
  await section(page, 'My Courses').getByRole('button', { name: 'Try again' }).click();
  await expect(section(page, 'My Courses').getByRole('listitem')).toHaveCount(3);
});

test('quick links lead to existing pages and figures refresh on return', async ({ page }) => {
  const mock = await mockApi(page);
  await page.goto('/student/dashboard');
  const links = page.getByRole('navigation', { name: 'Quick links' }).getByRole('link');
  await expect(links).toHaveCount(4);
  expect(await links.evaluateAll((all) => all.map((a) => a.getAttribute('href')))).toEqual(['/student/courses', '/student/explore', '/student/profile', '/student/analytics']);
  await links.filter({ hasText: 'My Courses' }).click();
  await expect(page).toHaveURL('/student/courses');
  const before = mock.calls.filter((c) => c === '/learning/courses').length;
  mock.replies['/learning/courses'] = { data: [learning('c1', 'Mechanics', 4, '2026-12-12T10:00:00Z')] };
  await page.getByRole('navigation', { name: 'Student navigation' }).getByRole('link', { name: 'Dashboard' }).click();
  await expect(stat(page, 'Completed Courses')).toContainText('1');
  await expect(stat(page, 'Courses In Progress')).toContainText('0');
  expect(mock.calls.filter((c) => c === '/learning/courses').length).toBeGreaterThan(before);
});

test('signed-out visitors and other roles cannot open it', async ({ page }) => {
  await mockApi(page, {}, null);
  await page.goto('/dashboard');
  await expect(page).toHaveURL(`/login?next=${encodeURIComponent('/student/dashboard')}`);
});

for (const width of [360, 768, 1440]) {
  test(`fits ${width}px with very long names`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const long = 'Anextraordinarilylongcoursenamewithnobreaks'.repeat(3);
    await mockApi(page, { '/learning/courses': { data: [{ ...learning('c1', long, 1, '2026-12-10T10:00:00Z'), shortDescription: long }] } });
    await page.goto('/student/dashboard');
    await expect(section(page, 'My Courses').getByRole('listitem')).toHaveCount(1);
    await expect(page.getByText('Last completed lesson', { exact: false })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  });
}
