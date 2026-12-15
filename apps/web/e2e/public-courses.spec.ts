import { expect, test, type Page, type Route } from '@playwright/test';

// The API is mocked here: these tests cover what the public Courses page shows for each kind of answer.
const course = { id: '11111111-1111-4111-8111-111111111111', courseCode: 'PHY101', courseName: 'Mechanics', shortDescription: 'Motion and forces', difficultyLevel: 'BEGINNER', languageCode: 'en', estimatedHours: 12, status: 'PUBLISHED', subjectId: '33333333-3333-4333-8333-333333333333', publishedVersionId: 'v1', moduleCount: 1, lessonCount: 2 };
const ok = (data: unknown) => (route: Route) => route.fulfill({ json: { data, meta: {}, error: null } });
const listed = (items: unknown[]) => ok({ items, total: items.length, page: 1, limit: 12 });

/** `catalogue` answers the course list; the pickers succeed so only the list is under test. */
async function open(page: Page, catalogue: (route: Route, call: number) => unknown, path = '/courses') {
  const calls: URL[] = [];
  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/courses/catalogue')) {
      calls.push(url);
      return void (await catalogue(route, calls.length));
    }
    if (url.pathname.endsWith('/identity/refresh')) return void (await route.fulfill({ status: 401, json: { data: null, error: { code: 'UNAUTHORIZED', message: 'No session' } } }));
    await ok({ items: [], tutors: [] })(route);
  });
  await page.goto(path);
  return calls;
}

const empty = (page: Page) => page.getByText('No courses are available yet');

test.describe('public courses page', () => {
  test('shows a loading state, then the courses', async ({ page }) => {
    await open(page, async (route) => {
      await new Promise((r) => setTimeout(r, 1000));
      await listed([course])(route);
    });
    await expect(page.getByRole('status').filter({ hasText: 'Loading courses' })).toBeAttached();
    await expect(page.getByRole('main').getByText('Mechanics', { exact: true })).toBeVisible();
    await expect(empty(page)).toBeHidden();
  });

  test('says no courses are available only when the API answers with none', async ({ page }) => {
    await open(page, listed([]));
    await expect(empty(page)).toBeVisible();
  });

  test('an unreachable API is an error, never an empty catalogue, and Try again asks again', async ({ page }) => {
    let down = true;
    // What Vercel returns when the proxied deployment does not exist.
    const calls = await open(page, (route) => (down
      ? route.fulfill({ status: 404, contentType: 'text/plain', body: 'The deployment could not be found on Vercel.\n\nDEPLOYMENT_NOT_FOUND' })
      : listed([course])(route)));
    await expect(page.getByText('The service could not be reached right now.')).toBeVisible({ timeout: 20_000 });
    await expect(empty(page)).toBeHidden();

    const before = calls.length;
    down = false;
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByRole('main').getByText('Mechanics', { exact: true })).toBeVisible();
    expect(calls.length).toBeGreaterThan(before);
  });

  test('sends the search and filters to the API together, and clearing restores the catalogue', async ({ page }) => {
    const calls = await open(page, (route) => {
      const url = new URL(route.request().url());
      return listed(url.searchParams.has('search') ? [] : [course])(route);
    }, `/courses?q=phy&subject=${course.subjectId}&level=BEGINNER`);
    await expect(page.getByText('No courses match your search')).toBeVisible();
    expect(Object.fromEntries(calls.at(-1)!.searchParams)).toEqual({ status: 'PUBLISHED', page: '1', limit: '12', search: 'phy', subjectId: course.subjectId, difficultyLevel: 'BEGINNER' });

    await page.getByRole('button', { name: 'Clear search and filters' }).click();
    await expect(page.getByRole('main').getByText('Mechanics', { exact: true })).toBeVisible();
    expect(Object.fromEntries(calls.at(-1)!.searchParams)).toEqual({ status: 'PUBLISHED', page: '1', limit: '12' });
  });
});
