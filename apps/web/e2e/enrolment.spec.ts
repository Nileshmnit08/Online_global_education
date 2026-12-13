import { expect, test, type Page } from '@playwright/test';

// The API is mocked here: these tests cover My Courses and enrolment management, not the backend.
const C1 = '11111111-1111-4111-8111-111111111111';
const C2 = '22222222-2222-4222-8222-222222222222';

type Reply = { status?: number; data?: unknown; message?: string; delay?: number };

const enrolment = (id: string, courseId: string, title: string, extra: object = {}) => ({
  id, courseId, status: 'ACTIVE', enrolmentSource: 'DIRECT', createdAt: '2026-03-05T12:00:00Z', actualEndDate: null,
  course: { title, status: 'PUBLISHED', subjectName: 'Physics' }, canCancel: true, ...extra,
});
const learning = (courseId: string, courseName: string) => ({
  courseId, courseName, shortDescription: null, totalRequiredLessons: 4, completedLessons: 1, progressPercentage: 25, courseStatus: 'PUBLISHED', lastAccessedAt: null,
});

async function mockApi(page: Page, override: Record<string, Reply> = {}, role: string | null = 'STUDENT') {
  const posts: string[] = [];
  const replies: Record<string, Reply> = {
    '/identity/refresh': role
      ? { data: { accessToken: 't', expiresInSeconds: 900, user: { id: 'u1', email: 's@example.test', mobileNumber: null, accountStatus: 'ACTIVE', roles: [role] } } }
      : { status: 401, message: 'No session' },
    '/users/me/profile': { data: { profile: { firstName: 'Test', lastName: 'Student' } } },
    '/students/me/notifications': { data: { unreadCount: 0, notifications: [] } },
    '/learning/courses': { data: [learning(C1, 'Mechanics')] },
    '/enrolments/me/courses': { data: [enrolment('e1', C1, 'Mechanics')] },
    '/discovery/tutors/search': { data: { tutors: [{ tutorId: 't1', displayName: 'Dr Rao', languages: [], courseIds: [C1] }], total: 1 } },
    [`/courses/${C1}`]: { data: { id: C1, courseName: 'Mechanics', subjectName: 'Physics', estimatedHours: 12 } },
    ...override,
  };
  if (role) await page.addInitScript(() => localStorage.setItem('edu.session', '1'));
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '');
    if (route.request().method() === 'POST' && path !== '/identity/refresh') posts.push(path);
    const reply = replies[`${route.request().method()} ${path}`] ?? replies[path] ?? { status: 404, message: 'Not mocked' };
    const status = reply.status ?? 200;
    await route.fulfill({ status, json: status < 400 ? { data: reply.data, meta: {}, error: null } : { data: null, error: { code: 'X', message: reply.message ?? 'Failed' } } });
  });
  return { posts, replies };
}

const main = (page: Page) => page.getByRole('main');
const history = (page: Page) => page.getByRole('list', { name: 'Enrolment history' }).getByRole('listitem');
const openHistory = async (page: Page) => {
  await page.goto('/student/courses');
  await page.getByRole('button', { name: 'Enrolment history' }).click();
};

test('the dashboard address shows the course with tutor, date, status and progress', async ({ page }) => {
  await mockApi(page);
  await page.goto('/dashboard/my-courses');
  await expect(page).toHaveURL('/student/courses');
  const card = main(page).getByRole('listitem');
  for (const text of ['Mechanics', 'Tutor: Dr Rao', 'Enrolment: Active', 'Enrolled ', '1 of 4 required lessons completed', '25%']) await expect(card).toContainText(text);
});

test('a signed-out visitor is sent to log in and back', async ({ page }) => {
  await mockApi(page, {}, null);
  await page.goto('/dashboard/my-courses');
  await expect(page).toHaveURL(`/login?next=${encodeURIComponent('/student/courses')}`);
});

test('history lists every record and offers cancellation only where the API allows it', async ({ page }) => {
  await mockApi(page, {
    '/enrolments/me/courses': { data: [
      enrolment('e1', C1, 'Mechanics'),
      enrolment('e2', C2, 'Optics', { status: 'DROPPED', actualEndDate: '2026-03-09T12:00:00Z', canCancel: false }),
      enrolment('e3', C2, 'Waves', { status: 'COMPLETED', canCancel: false }),
      enrolment('e4', C2, 'Fields', { status: 'PENDING' }),
      enrolment('e5', C2, 'Atoms', { enrolmentSource: 'ADMIN', canCancel: false }),
    ] },
  });
  await openHistory(page);
  await expect(history(page)).toHaveCount(5);
  for (const [i, label] of ['Active', 'Cancelled', 'Completed', 'Pending approval', 'Active'].entries()) await expect(history(page).nth(i)).toContainText(label);
  await expect(page.getByRole('button', { name: 'Cancel enrolment' })).toHaveCount(2);
  await expect(history(page).nth(4)).toContainText('Contact them to change it');
  await expect(page.getByRole('link', { name: 'View Mechanics' })).toHaveAttribute('href', `/student/courses/${C1}`);
  await expect(page.getByRole('link', { name: 'View Optics' })).toHaveAttribute('href', `/student/explore/${C2}`);
});

test('cancelling asks first and then shows the new status', async ({ page }) => {
  const mock = await mockApi(page, { 'POST /enrolments/courses/e1/cancel': { status: 201, data: {} } });
  await openHistory(page);
  await page.getByRole('button', { name: 'Cancel enrolment' }).click();
  await page.getByRole('button', { name: 'Keep enrolment' }).click();
  expect(mock.posts).toEqual([]);
  await page.getByRole('button', { name: 'Cancel enrolment' }).click();
  mock.replies['/enrolments/me/courses'] = { data: [enrolment('e1', C1, 'Mechanics', { status: 'DROPPED', canCancel: false })] };
  mock.replies['/learning/courses'] = { data: [] };
  await page.getByRole('button', { name: 'Yes, cancel enrolment' }).click();
  await expect(history(page)).toContainText('Cancelled');
  await expect(page.getByRole('button', { name: 'Cancel enrolment' })).toHaveCount(0);
  expect(mock.posts).toEqual(['/enrolments/courses/e1/cancel']);
});

test('a refused cancellation says why', async ({ page }) => {
  await mockApi(page, { 'POST /enrolments/courses/e1/cancel': { status: 409, message: 'This enrolment can no longer be cancelled' } });
  await openHistory(page);
  await page.getByRole('button', { name: 'Cancel enrolment' }).click();
  await page.getByRole('button', { name: 'Yes, cancel enrolment' }).click();
  await expect(main(page).getByRole('alert')).toContainText('can no longer be cancelled');
});

test('a failed history can be retried, and an empty one says so', async ({ page }) => {
  const mock = await mockApi(page, { '/enrolments/me/courses': { status: 500, message: 'Database is busy' } });
  await openHistory(page);
  await expect(main(page).getByRole('alert')).toContainText('The service is unavailable right now.');
  mock.replies['/enrolments/me/courses'] = { data: [] };
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText('No enrolments yet')).toBeVisible();
});

for (const width of [390, 768]) {
  test(`neither view scrolls sideways at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    const long = 'Anextraordinarilylongcoursenamewithnobreaks'.repeat(3);
    await mockApi(page, { '/learning/courses': { data: [learning(C1, long)] }, '/enrolments/me/courses': { data: [enrolment('e1', C1, long)] } });
    const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    await page.goto('/student/courses');
    await expect(main(page).getByRole('listitem')).toHaveCount(1);
    expect(await overflow()).toBeLessThanOrEqual(0);
    await page.getByRole('button', { name: 'Enrolment history' }).click();
    await expect(history(page)).toHaveCount(1);
    expect(await overflow()).toBeLessThanOrEqual(0);
  });
}
