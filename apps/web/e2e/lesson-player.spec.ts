import { expect, test, type Page } from '@playwright/test';

// The API is mocked here: these tests cover the learning screens, not the backend.
type Reply = { status?: number; data?: unknown; message?: string; delay?: number };

const lesson = (id: string, title: string, status?: string) => ({ id, title, lessonType: 'TEXT', durationMinutes: 10, isMandatory: true, progress: status ? { lessonStatus: status } : null });
const modules = [
  { id: 'm1', title: 'Module one', lessons: [lesson('l1', 'First lesson', 'COMPLETED'), lesson('l2', 'Second lesson')] },
  { id: 'm2', title: 'Module two', lessons: [lesson('l3', 'Third lesson')] },
];
const payload = (extra: object = {}) => ({
  lesson: { ...lesson('l2', 'Second lesson'), description: 'About the second lesson', learningObjectives: ['Explain the idea'] },
  courseId: 'c1', contentBlocks: [{ id: 'b', title: 'Reading', contentPayload: { text: 'Body of the second lesson' } }], resources: [], progress: null, ...extra,
});

async function mockApi(page: Page, override: Record<string, Reply> = {}, role: string | null = 'STUDENT') {
  const posts: string[] = [];
  const replies: Record<string, Reply> = {
    '/identity/refresh': role
      ? { data: { accessToken: 't', expiresInSeconds: 900, user: { id: 'u1', email: 's@example.test', mobileNumber: null, accountStatus: 'ACTIVE', roles: [role] } } }
      : { status: 401, message: 'No session' },
    '/users/me/profile': { data: { profile: { firstName: 'Asha', lastName: 'Verma' } } },
    '/students/me/notifications': { data: { unreadCount: 0, notifications: [] } },
    '/discovery/tutors/search': { data: { tutors: [{ tutorId: 't1', displayName: 'Dr Rao', languages: [], courseIds: ['c1'] }], total: 1 } },
    '/learning/courses': { data: [{ courseId: 'c1', courseName: 'Biology', totalRequiredLessons: 3, completedLessons: 1, progressPercentage: 33.33, courseStatus: 'IN_PROGRESS', lastAccessedLessonId: 'l2', lastAccessedAt: '2026-12-10T10:00:00Z' }] },
    '/learning/courses/c1/outline': { data: { course: { courseName: 'Biology' }, modules } },
    '/learning/courses/c1/continue': { data: { resumeLesson: { id: 'l2' } } },
    '/learning/lessons/l2': { data: payload() },
    '/learning/lessons/l2/start': { data: {} },
    '/learning/lessons/l2/complete': { data: {} },
    ...override,
  };
  if (role) await page.addInitScript(() => localStorage.setItem('edu.session', '1'));
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '');
    if (route.request().method() === 'POST' && path !== '/identity/refresh') posts.push(path);
    const reply = replies[path] ?? { status: 404, message: 'Not mocked' };
    if (reply.delay) await new Promise((r) => setTimeout(r, reply.delay));
    const status = reply.status ?? 200;
    await route.fulfill({ status, json: status < 400 ? { data: reply.data, meta: {}, error: null } : { data: null, error: { code: 'X', message: reply.message ?? 'Failed' } } });
  });
  return { posts, replies };
}

const main = (page: Page) => page.getByRole('main');
const card = (page: Page, heading: string) => page.locator('section', { has: page.getByRole('heading', { name: heading, exact: true }) }).last();

test('the course address opens the lesson to resume, with header, content and progress', async ({ page }) => {
  await mockApi(page);
  await page.goto('/dashboard/courses/c1/learn');
  await expect(page).toHaveURL('/student/learning/l2');
  for (const text of ['Biology', 'Tutor: Dr Rao · 2 modules · 3 lessons', 'About the second lesson', 'Learning objectives', 'Explain the idea', 'Body of the second lesson']) {
    await expect(main(page)).toContainText(text);
  }
  await expect(main(page).getByRole('progressbar', { name: 'Course progress' })).toHaveAttribute('aria-valuenow', '33');
  await expect(main(page).getByRole('link', { name: 'Back to My Courses' })).toHaveAttribute('href', '/student/courses');
  const panel = card(page, 'Your progress');
  for (const text of ['1 of 3', '33%', '1 of 2 lessons', 'Second lesson']) await expect(panel).toContainText(text);
  const contents = page.getByRole('complementary', { name: 'Course contents' });
  await expect(contents).toContainText('1 of 2 lessons completed');
  await expect(contents.getByRole('link', { name: /Second lesson/ })).toHaveAttribute('aria-current', 'page');
});

test('a signed-out visitor is sent to log in and back to the course', async ({ page }) => {
  await mockApi(page, {}, null);
  await page.goto('/dashboard/courses/c1/learn');
  await expect(page).toHaveURL(`/login?next=${encodeURIComponent('/student/courses/c1/learn')}`);
});

test('marking complete cannot be sent twice', async ({ page }) => {
  const mock = await mockApi(page, { '/learning/lessons/l2/complete': { data: {}, delay: 1500 } });
  await page.goto('/student/learning/l2');
  const button = main(page).getByRole('button', { name: 'Mark Complete' });
  await button.click();
  await expect(button).toBeDisabled();
  await button.click({ force: true });
  mock.replies['/learning/lessons/l2'] = { data: payload({ progress: { lessonStatus: 'COMPLETED' } }) };
  await expect(main(page).locator('p', { hasText: /^Completed$/ })).toBeVisible();
  await expect(button).toHaveCount(0);
  expect(mock.posts.filter((p) => p.endsWith('/complete'))).toHaveLength(1);
});

test('a course without lessons says so', async ({ page }) => {
  await mockApi(page, { '/learning/courses/c1/continue': { data: { resumeLesson: null } } });
  await page.goto('/student/courses/c1/learn');
  await expect(page.getByText('This course has no published lessons yet')).toBeVisible();
});

test('errors are explained and can be retried', async ({ page }) => {
  const mock = await mockApi(page, { '/learning/courses/c1/continue': { status: 500 } });
  await page.goto('/student/courses/c1/learn');
  await expect(main(page).getByRole('alert')).toContainText('service is unavailable', { timeout: 15_000 });
  mock.replies['/learning/courses/c1/continue'] = { data: { resumeLesson: { id: 'l2' } } };
  await main(page).getByRole('button', { name: 'Try again' }).click();
  await expect(page).toHaveURL('/student/learning/l2');
});

test('a course the student is not enrolled in is refused', async ({ page }) => {
  await mockApi(page, { '/learning/courses/c1/continue': { status: 403, message: 'Active course enrolment is required.' } });
  await page.goto('/student/courses/c1/learn');
  await expect(page.getByRole('heading', { name: 'You don’t have access to this course' })).toBeVisible();
});

test('a video that fails offers a retry', async ({ page }) => {
  let requests = 0;
  await page.context().route('https://media.example.test/**', (route) => { requests += 1; return route.fulfill({ status: 404 }); });
  const video = { id: 'v', resourceId: 'v', isDownloadable: false, signedUrl: null, videoPlayback: { playbackUrl: 'https://media.example.test/clip.mp4' }, resource: { resourceType: 'VIDEO', title: 'Clip', mimeType: null, fileSizeBytes: null, externalUrl: 'https://media.example.test/clip.mp4', accessLevel: 'ENROLLED', status: 'ACTIVE' } };
  await mockApi(page, { '/learning/lessons/l2': { data: payload({ resources: [video] }) } });
  await page.goto('/student/learning/l2');
  await expect(main(page).getByText('This video could not be loaded.')).toBeVisible();
  const before = requests;
  await main(page).getByRole('alert').getByRole('button', { name: 'Try again' }).click();
  await expect.poll(() => requests).toBeGreaterThan(before);
});

for (const width of [360, 768, 1440]) {
  test(`the lesson page fits ${width}px with very long names`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const long = 'Anextraordinarilylonglessonnamewithnobreaks'.repeat(3);
    await mockApi(page, {
      '/learning/lessons/l2': { data: payload({ lesson: { ...lesson('l2', long), learningObjectives: [long] } }) },
      '/learning/courses/c1/outline': { data: { course: { courseName: long }, modules: [{ id: 'm1', title: long, lessons: [lesson('l2', long)] }] } },
    });
    await page.goto('/student/learning/l2');
    await expect(main(page).getByRole('heading', { level: 2 }).first()).toBeVisible();
    await expect(card(page, 'Your progress')).toContainText(long);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await expect(page.getByText('Course contents', { exact: true }).first()).toBeVisible({ visible: width < 1024 });
  });
}
