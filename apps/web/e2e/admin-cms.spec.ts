import { expect, test, type Page } from '@playwright/test';

// The API is mocked here: failure handling on the public catalogue, and who the admin sign-in lets through.
type Reply = { status?: number; data?: unknown; message?: string; delay?: number };

const course = (id: string, name: string) => ({
  id, courseCode: 'C', courseName: name, shortDescription: 'About it', difficultyLevel: 'BEGINNER', languageCode: 'en',
  estimatedHours: 3, status: 'PUBLISHED', subjectId: 's1', subjectName: 'Maths', educationLevelName: 'Level 1',
  publishedVersionId: 'v1', moduleCount: 1, lessonCount: 2,
});
const catalogue = (...items: unknown[]) => ({ items, total: items.length, page: 1, limit: 12 });
const session = (role: string) => ({
  accessToken: 't', expiresInSeconds: 900,
  user: { id: 'u1', email: 'person@example.test', mobileNumber: null, accountStatus: 'ACTIVE', roles: [role] },
});

async function mockApi(page: Page, replies: Record<string, Reply>) {
  const calls: URL[] = [];
  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url());
    calls.push(url);
    const path = url.pathname.replace('/api/v1', '');
    const reply: Reply = replies[path]
      ?? (path === '/academic/subjects' ? { data: { items: [] } } : path === '/identity/refresh' ? { status: 401 } : { status: 404, message: 'Not mocked' });
    if (reply.delay) await new Promise((r) => setTimeout(r, reply.delay));
    const status = reply.status ?? 200;
    await route.fulfill({
      status,
      json: status < 400 ? { data: reply.data, meta: {}, error: null } : { data: null, error: { code: 'X', message: reply.message ?? 'Failed' } },
    });
  });
  return { calls, replies };
}

test.describe('public catalogue', () => {
  test('shows a skeleton, then courses that link to their page', async ({ page }) => {
    const mock = await mockApi(page, { '/courses/catalogue': { data: catalogue(course('c1', 'Algebra')), delay: 1000 } });
    await page.goto('/courses');
    await expect(page.getByRole('status').filter({ hasText: 'Loading courses' })).toBeAttached();
    await expect(page.getByRole('link', { name: 'Algebra' })).toHaveAttribute('href', '/courses/c1');
    expect(mock.calls.find((u) => u.pathname.endsWith('/courses/catalogue'))!.searchParams.get('status')).toBe('PUBLISHED');
  });

  test('an empty catalogue says so', async ({ page }) => {
    await mockApi(page, { '/courses/catalogue': { data: catalogue() } });
    await page.goto('/courses');
    await expect(page.getByText('No courses are available yet')).toBeVisible();
  });

  for (const [name, broken] of [
    ['a server error', { status: 500 }],
    ['an unexpected response', { data: { rows: [] } }],
  ] as const) {
    test(`${name} ends in an error with a working retry`, async ({ page }) => {
      const mock = await mockApi(page, { '/courses/catalogue': broken });
      await page.goto('/courses');
      const retry = page.getByRole('button', { name: 'Try again' });
      await expect(retry).toBeVisible();
      await expect(page.getByText('Loading courses')).toHaveCount(0);
      mock.replies['/courses/catalogue'] = { data: catalogue(course('c1', 'Algebra')) };
      await retry.click();
      await expect(page.getByRole('link', { name: 'Algebra' })).toBeVisible();
    });
  }

  test('a server that never answers does not leave the page loading', async ({ page }) => {
    test.setTimeout(60_000);
    await page.route('**/api/v1/**', () => {});
    await page.goto('/courses');
    // 15 seconds per attempt, one retry.
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible({ timeout: 40_000 });
  });

  test('search is sent to the server and kept in the address', async ({ page }) => {
    const mock = await mockApi(page, { '/courses/catalogue': { data: catalogue(course('c1', 'Algebra')) } });
    await page.goto('/courses');
    await page.getByRole('searchbox', { name: 'Search courses' }).fill('alg');
    await expect(page).toHaveURL('/courses?q=alg');
    await expect.poll(() => mock.calls.some((u) => u.searchParams.get('search') === 'alg')).toBe(true);
  });

  test('an unavailable course says so', async ({ page }) => {
    await mockApi(page, { '/courses/nope': { status: 403 } });
    await page.goto('/courses/nope');
    await expect(page.getByText('This course is not available')).toBeVisible();
  });
});

test.describe('administrator sign-in', () => {
  const fill = async (page: Page) => {
    await page.getByLabel('Email').fill('person@example.test');
    await page.getByRole('textbox', { name: 'Password' }).or(page.locator('input[name="password"]')).first().fill('Whatever-Passw0rd');
    await page.getByRole('button', { name: 'Sign in' }).click();
  };

  test('signed-out visitors to admin pages land on it', async ({ page }) => {
    await mockApi(page, {});
    await page.goto('/admin/courses');
    await expect(page).toHaveURL('/admin/login?next=%2Fadmin%2Fcourses');
    await expect(page.getByRole('heading', { name: 'Administrator sign in' })).toBeVisible();
    await expect(page.getByRole('link', { name: /create|register an account/i })).toHaveCount(0);
  });

  test('a wrong password is reported', async ({ page }) => {
    await mockApi(page, { '/identity/login': { status: 401, message: 'Invalid credentials' } });
    await page.goto('/admin/login');
    await fill(page);
    await expect(page.getByText('Invalid credentials')).toBeVisible();
    await expect(page).toHaveURL('/admin/login');
  });

  test('a non-administrator is refused and signed out again', async ({ page }) => {
    const mock = await mockApi(page, { '/identity/login': { data: session('STUDENT') }, '/identity/logout': { data: {} } });
    await page.goto('/admin/login');
    await fill(page);
    await expect(page.getByText('This account does not have administrator access.')).toBeVisible();
    await expect(page).toHaveURL('/admin/login');
    expect(mock.calls.some((u) => u.pathname.endsWith('/identity/logout'))).toBe(true);
  });
});
