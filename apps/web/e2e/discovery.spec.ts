import { expect, test, type Page } from '@playwright/test';

// The API is mocked here: these tests cover the Explore Courses pages, not the backend.
const C1 = '11111111-1111-4111-8111-111111111111';
const C2 = '22222222-2222-4222-8222-222222222222';
const SUBJECT = '33333333-3333-4333-8333-333333333333';

const course = (id: string, courseName: string, extra: object = {}) => ({
  id, courseCode: 'PHY', courseName, shortDescription: `About ${courseName}`, difficultyLevel: 'BEGINNER', languageCode: 'en', estimatedHours: 12,
  status: 'PUBLISHED', subjectId: SUBJECT, subjectName: 'Physics', educationLevelName: null, publishedVersionId: 'v1', moduleCount: 1, lessonCount: 2, ...extra,
});

type Reply = { status?: number; data?: unknown; message?: string; delay?: number };
interface Mock { replies: Record<string, Reply>; calls: URL[]; posts: unknown[] }

async function mockApi(page: Page, override: Record<string, Reply> = {}, role: string | null = 'STUDENT'): Promise<Mock> {
  const mock: Mock = {
    calls: [],
    posts: [],
    replies: {
      '/identity/refresh': role
        ? { data: { accessToken: 't', expiresInSeconds: 900, user: { id: 'u1', email: 's@example.test', mobileNumber: null, accountStatus: 'ACTIVE', roles: [role] } } }
        : { status: 401, message: 'No session' },
      '/users/me/profile': { data: { profile: { firstName: 'Test', lastName: 'Student' } } },
      '/students/me/notifications': { data: { unreadCount: 0, notifications: [] } },
      '/courses/catalogue': { data: { items: [course(C1, 'Mechanics'), course(C2, 'Optics')], total: 2, page: 1, limit: 12 } },
      '/academic/subjects': { data: { items: [{ id: SUBJECT, name: 'Physics', subjectCategory: 'Science', isActive: true }] } },
      '/discovery/tutors/search': { data: { tutors: [{ tutorId: 't1', displayName: 'Dr Rao', headline: 'Physics teacher', biography: null, experienceYears: 8, verified: true, languages: ['en'], courseIds: [C1] }], total: 1 } },
      '/enrolments/me/courses': { data: [] },
      [`/courses/${C1}`]: { data: course(C1, 'Mechanics') },
      [`/courses/${C1}/content`]: { data: { modules: [{ id: 'm1', title: 'Motion', lessons: [
        { id: 'l1', title: 'Speed and velocity', lessonType: 'VIDEO', durationMinutes: 10, learningObjectives: ['Describe motion'] },
        { id: 'l2', title: 'Acceleration', lessonType: 'TEXT', durationMinutes: 0, learningObjectives: [] },
      ] }] } },
      ...override,
    },
  };
  if (role) await page.addInitScript(() => localStorage.setItem('edu.session', '1'));
  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace('/api/v1', '');
    mock.calls.push(url);
    if (route.request().method() === 'POST' && path !== '/identity/refresh') mock.posts.push(route.request().postDataJSON());
    const key = `${route.request().method()} ${path}`;
    const reply = mock.replies[key] ?? mock.replies[path] ?? { status: 404, message: 'Not mocked' };
    if (reply.delay) await new Promise((r) => setTimeout(r, reply.delay));
    const status = reply.status ?? 200;
    await route.fulfill({ status, json: status < 400 ? { data: reply.data, meta: {}, error: null } : { data: null, error: { code: 'X', message: reply.message ?? 'Failed' } } });
  });
  return mock;
}

const main = (page: Page) => page.getByRole('main');
const cards = (page: Page) => main(page).getByRole('listitem');
const catalogueCalls = (mock: Mock) => mock.calls.filter((u) => u.pathname.endsWith('/courses/catalogue'));
const lastCatalogue = (mock: Mock) => Object.fromEntries(catalogueCalls(mock).at(-1)!.searchParams);

test.describe('explore courses', () => {
  test('shows a skeleton, then cards with the fields the API provides', async ({ page }) => {
    const mock = await mockApi(page, { '/courses/catalogue': { data: { items: [course(C1, 'Mechanics'), course(C2, 'Optics')], total: 2, page: 1, limit: 12 }, delay: 1200 } });
    await page.goto('/student/explore');
    await expect(page.getByRole('status').filter({ hasText: 'Loading courses' })).toBeAttached();
    await expect(cards(page)).toHaveCount(2);
    const first = cards(page).first();
    for (const text of ['Mechanics', 'About Mechanics', 'Science · Physics', 'Tutor: Dr Rao', 'Beginner · 12 hours · 2 lessons']) await expect(first).toContainText(text);
    await expect(cards(page).nth(1)).not.toContainText('Tutor:');
    expect(lastCatalogue(mock)).toEqual({ status: 'PUBLISHED', page: '1', limit: '12' });
    // One tutor request and one subject request, however many cards there are.
    expect(mock.calls.filter((u) => u.pathname.endsWith('/discovery/tutors/search'))).toHaveLength(1);
    expect(mock.calls.filter((u) => u.pathname.endsWith('/academic/subjects'))).toHaveLength(1);
  });

  test('empty catalogue', async ({ page }) => {
    await mockApi(page, { '/courses/catalogue': { data: { items: [], total: 0 } } });
    await page.goto('/student/explore');
    await expect(page.getByText('No courses published yet')).toBeVisible();
  });

  test('search waits for a pause, can be cleared, and reports no results', async ({ page }) => {
    const mock = await mockApi(page);
    await page.goto('/student/explore');
    await expect(cards(page)).toHaveCount(2);
    const before = catalogueCalls(mock).length;

    mock.replies['/courses/catalogue'] = { data: { items: [], total: 0 } };
    await page.getByLabel('Search courses').pressSequentially('quantum', { delay: 60 });
    await expect(page.getByText('No courses match your search')).toBeVisible();
    expect(catalogueCalls(mock).length - before).toBe(1);
    expect(lastCatalogue(mock).search).toBe('quantum');
    await expect(page).toHaveURL('/student/explore?q=quantum');

    await page.getByRole('button', { name: 'Clear search', exact: true }).click();
    await expect(page).toHaveURL('/student/explore');
    await expect(page.getByLabel('Search courses')).toHaveValue('');
    await expect(cards(page)).toHaveCount(2);
  });

  test('filters are applied by the server, alone and combined', async ({ page }) => {
    const mock = await mockApi(page);
    await page.goto('/student/explore');
    await page.getByLabel('Subject').selectOption(SUBJECT);
    await expect.poll(() => lastCatalogue(mock)).toEqual({ status: 'PUBLISHED', page: '1', limit: '12', subjectId: SUBJECT });
    await page.getByLabel('Subject').selectOption('');
    await page.getByLabel('Difficulty level').selectOption('ADVANCED');
    await expect.poll(() => lastCatalogue(mock)).toEqual({ status: 'PUBLISHED', page: '1', limit: '12', difficultyLevel: 'ADVANCED' });
    await page.getByLabel('Subject').selectOption(SUBJECT);
    await page.getByLabel('Search courses').fill('optics');
    await expect.poll(() => lastCatalogue(mock)).toEqual({ status: 'PUBLISHED', page: '1', limit: '12', difficultyLevel: 'ADVANCED', subjectId: SUBJECT, search: 'optics' });
    await page.getByRole('button', { name: 'Clear search and filters' }).click();
    await expect(page).toHaveURL('/student/explore');
    await expect(page.getByLabel('Search courses')).toHaveValue('');
    await expect(page.getByLabel('Difficulty level')).toHaveValue('');
  });

  test('pages through results and returns to page one when a filter changes', async ({ page }) => {
    const mock = await mockApi(page, { '/courses/catalogue': { data: { items: [course(C1, 'Mechanics')], total: 25, page: 1, limit: 12 } } });
    await page.goto('/student/explore');
    await expect(page.getByRole('button', { name: 'Previous' })).toBeDisabled();
    await page.getByRole('button', { name: 'Next' }).click();
    await expect(page).toHaveURL('/student/explore?page=2');
    await expect.poll(() => lastCatalogue(mock).page).toBe('2');
    await page.getByLabel('Difficulty level').selectOption('BEGINNER');
    await expect(page).toHaveURL('/student/explore?level=BEGINNER');
    await expect.poll(() => lastCatalogue(mock).page).toBe('1');
  });

  test('a page past the end offers the first page', async ({ page }) => {
    await mockApi(page, { '/courses/catalogue': { data: { items: [], total: 2, page: 9, limit: 12 } } });
    await page.goto('/student/explore?page=9');
    await page.getByRole('button', { name: 'Go to the first page' }).click();
    await expect(page).toHaveURL('/student/explore');
  });

  test('API failure can be retried', async ({ page }) => {
    const mock = await mockApi(page, { '/courses/catalogue': { status: 500 } });
    await page.goto('/student/explore');
    await expect(main(page).getByRole('alert')).toContainText('unavailable');
    mock.replies['/courses/catalogue'] = { data: { items: [course(C1, 'Mechanics')], total: 1, page: 1, limit: 12 } };
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(cards(page)).toHaveCount(1);
  });

  test('a card opens the details and the back link keeps the search', async ({ page }) => {
    await mockApi(page);
    await page.goto('/student/explore?level=BEGINNER');
    await cards(page).first().click();
    await expect(page).toHaveURL(`/student/explore/${C1}?level=BEGINNER`);
    for (const text of ['About Mechanics', 'Describe motion', 'Speed and velocity', 'Video · 10 min', 'Dr Rao', 'Not published', 'Open for enrolment', 'Science']) {
      await expect(main(page).getByText(text, { exact: false }).first()).toBeVisible();
    }
    await main(page).getByRole('link', { name: '← Explore Courses' }).click();
    await expect(page).toHaveURL('/student/explore?level=BEGINNER');
  });

  for (const status of [400, 403, 404]) {
    test(`an unavailable course id (${status}) is explained, without a retry`, async ({ page }) => {
      await mockApi(page, { '/courses/nope': { status } });
      await page.goto('/student/explore/nope');
      await expect(page.getByText('This course is not available')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0);
    });
  }

  test('a failed course request can be retried', async ({ page }) => {
    const mock = await mockApi(page, { [`/courses/${C1}`]: { status: 500 } });
    await page.goto(`/student/explore/${C1}`);
    await expect(main(page).getByRole('alert')).toBeVisible();
    mock.replies[`/courses/${C1}`] = { data: course(C1, 'Mechanics') };
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByRole('heading', { name: 'Mechanics' })).toBeVisible();
  });

  test('enrolment asks first, sends the course id and then links to the course', async ({ page }) => {
    const mock = await mockApi(page, { 'POST /enrolments/courses': { status: 201, data: { status: 'ACTIVE' } } });
    await page.goto(`/student/explore/${C1}`);
    await page.getByRole('button', { name: 'Enrol in this course' }).click();
    await page.getByRole('button', { name: 'Cancel' }).click();
    expect(mock.posts).toHaveLength(0);
    await page.getByRole('button', { name: 'Enrol in this course' }).click();
    mock.replies['/enrolments/me/courses'] = { data: [{ id: 'e1', courseId: C1, status: 'ACTIVE' }] };
    await page.getByRole('button', { name: 'Confirm enrolment' }).click();
    await expect(page.getByText('You are enrolled in this course.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Go to course' })).toHaveAttribute('href', `/student/courses/${C1}`);
    expect(mock.posts).toEqual([{ courseId: C1 }]);
  });

  test('a refused enrolment says why and links the prerequisite', async ({ page }) => {
    await mockApi(page, { 'POST /enrolments/courses': { status: 400, message: `Missing required prerequisite course: ${C2}` } });
    await page.goto(`/student/explore/${C1}`);
    await page.getByRole('button', { name: 'Enrol in this course' }).click();
    await page.getByRole('button', { name: 'Confirm enrolment' }).click();
    await expect(main(page).getByRole('alert')).toContainText('take a prerequisite course');
    await expect(page.getByRole('link', { name: 'View the prerequisite course' })).toHaveAttribute('href', `/student/explore/${C2}`);
  });

  test('a course without a published version offers no enrolment or curriculum', async ({ page }) => {
    const mock = await mockApi(page, { [`/courses/${C1}`]: { data: course(C1, 'Mechanics', { publishedVersionId: null, lessonCount: 0 }) } });
    await page.goto(`/student/explore/${C1}`);
    await expect(page.getByText('Curriculum not published yet')).toBeVisible();
    await expect(page.getByText('Enrolment is not open', { exact: false })).toBeVisible();
    await expect(page.getByRole('button', { name: /Enrol/ })).toHaveCount(0);
    expect(mock.calls.some((u) => u.pathname.endsWith('/content'))).toBe(false);
  });

  test('no enrolment button while the enrolment status is unknown', async ({ page }) => {
    await mockApi(page, { '/enrolments/me/courses': { status: 500 } });
    await page.goto(`/student/explore/${C1}`);
    await expect(page.getByText('Your enrolment status could not be checked.')).toBeVisible();
    await expect(page.getByRole('button', { name: /Enrol/ })).toHaveCount(0);
  });

  test('signed-out visitors and other roles cannot open the pages', async ({ page }) => {
    await mockApi(page, {}, null);
    await page.goto(`/student/explore/${C1}`);
    await expect(page).toHaveURL(`/login?next=${encodeURIComponent(`/student/explore/${C1}`)}`);
    await page.unroute('**/api/v1/**');
    const mock = await mockApi(page, {}, 'TUTOR');
    await page.goto('/student/explore');
    await expect(page).toHaveURL('/tutor/dashboard');
    expect(catalogueCalls(mock)).toHaveLength(0);
  });

  for (const width of [360, 768, 1440]) {
    test(`fits a ${width}px screen`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      const long = 'An-unusually-long-course-title-without-any-spaces-to-break-on-'.repeat(2);
      await mockApi(page, {
        '/courses/catalogue': { data: { items: [course(C1, long)], total: 40, page: 1, limit: 12 } },
        [`/courses/${C1}`]: { data: course(C1, long) },
      });
      for (const path of ['/student/explore', `/student/explore/${C1}`]) {
        await page.goto(path);
        await expect(main(page).getByText(long).first()).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
      }
    });
  }
});

test.describe('public discovery', () => {
  const TUTOR = '44444444-4444-4444-8444-444444444444';
  const LEVEL = '55555555-5555-4555-8555-555555555555';
  const tutor = { tutorId: TUTOR, seoSlug: 'dr-rao', displayName: 'Dr Rao', headline: 'Physics teacher', biography: null, experienceYears: 8, verified: true, languages: ['en'], courseIds: [C1], subjectIds: [SUBJECT], teachingFormats: ['LIVE_ONLINE'], serviceTypes: ['ONE_TO_ONE'] };
  const extras = {
    '/discovery/tutors/search': { data: { tutors: [tutor], total: 1 } },
    '/academic/levels': { data: { items: [{ id: LEVEL, name: 'Grade 8' }] } },
    '/courses/catalogue': { data: { items: [course(C1, 'Mechanics')], total: 1, page: 1, limit: 12, languages: ['en', 'es'] } },
  };

  test('level, language, tutor and sort are sent, kept in the address, and cleared', async ({ page }) => {
    const mock = await mockApi(page, extras, null);
    await page.goto('/courses');
    await expect(cards(page).filter({ hasText: 'Mechanics' })).toContainText('Tutor: Dr Rao');
    await page.getByLabel('Academic level').selectOption(LEVEL);
    await page.getByRole('main').getByLabel('Language', { exact: true }).selectOption({ label: 'Spanish' });
    await page.getByLabel('Tutor').selectOption({ label: 'Dr Rao' });
    await page.getByLabel('Sort by').selectOption('title');
    await expect.poll(() => lastCatalogue(mock)).toMatchObject({ educationLevelId: LEVEL, languageCode: 'es', tutorId: TUTOR, sort: 'title', status: 'PUBLISHED' });
    await expect(page).toHaveURL(new RegExp(`grade=${LEVEL}&lang=es&tutor=${TUTOR}&sort=title`));
    await page.reload();
    await expect(page.getByRole('main').getByLabel('Language', { exact: true })).toHaveValue('es');
  });

  test('a course page shows prerequisites, the free preview and a link to the tutor', async ({ page }) => {
    await mockApi(page, {
      ...extras,
      '/discovery/tutors/dr-rao': { data: { tutorId: TUTOR, displayName: 'Dr Rao', headline: null, biography: null, verified: true, experienceYears: 8, city: null, qualifications: [], expertise: [{ subjectId: SUBJECT }], languages: [], publishedServices: [] } },
      [`/courses/${C1}`]: { data: course(C1, 'Mechanics', { prerequisites: [{ id: C2, title: 'Optics' }, { id: 'x', title: null }] }) },
      [`/courses/${C1}/content`]: { data: { modules: [{ id: 'm1', title: 'Motion', lessons: [
        { id: 'l1', title: 'Free taster', lessonType: 'TEXT', durationMinutes: 5, isPreview: true, contentBlocks: [{ contentPayload: { text: 'Speed is distance over time.' } }] },
        { id: 'l2', title: 'The rest', lessonType: 'TEXT', durationMinutes: 5, isPreview: false },
      ] }] } },
    }, null);
    await page.goto(`/courses/${C1}`);
    await expect(page.getByRole('link', { name: 'Optics' })).toHaveAttribute('href', `/courses/${C2}`);
    await expect(page.getByText('A course that is not currently available')).toBeVisible();
    await expect(page.getByText('Free preview')).toHaveCount(1);
    await expect(page.getByText('Speed is distance over time.')).toBeHidden();
    await page.getByText('Read the preview').click();
    await expect(page.getByText('Speed is distance over time.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'View profile of Dr Rao' })).toHaveAttribute('href', '/tutors/dr-rao');
    await expect(main(page).getByText('One to one')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Log in to enrol' })).toBeVisible();
    // Moving on within the app keeps what was already loaded; the profile must cope with that.
    await page.getByRole('link', { name: 'View profile of Dr Rao' }).click();
    await expect(page).toHaveURL('/tutors/dr-rao');
    await expect(page.getByRole('heading', { name: 'Dr Rao' })).toBeVisible();
    await expect(main(page).getByText('Physics', { exact: true })).toBeVisible();
  });

  test('a signed-in student enrols on the course page itself', async ({ page }) => {
    const mock = await mockApi(page, { ...extras, 'POST /enrolments/courses': { data: { id: 'e1' } } });
    await page.goto(`/courses/${C1}`);
    await page.getByRole('button', { name: 'Enrol in this course' }).click();
    mock.replies['/enrolments/me/courses'] = { data: [{ id: 'e1', courseId: C1, status: 'ACTIVE', createdAt: '2026-01-01T00:00:00Z' }] };
    await page.getByRole('button', { name: 'Confirm enrolment' }).click();
    await expect(page.getByText('Enrolment confirmed. The course is now in My Courses.')).toBeVisible();
    await expect(page.getByText('Mechanics · 2 lessons · 12 hours · Beginner level')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Continue browsing' })).toHaveAttribute('href', '/courses');
    expect(mock.posts).toEqual([{ courseId: C1 }]);
  });

  test('a tutor profile shows its public facts and courses, and a hidden one says so', async ({ page }) => {
    const mock = await mockApi(page, {
      ...extras,
      '/discovery/tutors/dr-rao': { data: { tutorId: TUTOR, displayName: 'Dr Rao', headline: 'Physics teacher', biography: 'I teach mechanics.', verified: true, experienceYears: 8, city: null, qualifications: [], expertise: [{ subjectId: SUBJECT }], languages: [{ languageCode: 'en' }], publishedServices: [{ id: 's1', serviceTitle: 'Weekly lesson', serviceDescription: null, serviceType: 'ONE_TO_ONE', teachingFormat: 'LIVE_ONLINE' }] } },
    }, null);
    await page.goto('/tutors/dr-rao');
    await expect(page.getByRole('heading', { name: 'Dr Rao' })).toBeVisible();
    for (const text of ['I teach mechanics.', 'Physics', 'Weekly lesson', 'One to one · Live online']) await expect(main(page).getByText(text).first()).toBeVisible();
    await expect(page.getByRole('link', { name: 'Mechanics' })).toHaveAttribute('href', `/courses/${C1}`);
    expect(mock.calls.find((u) => u.pathname.endsWith('/courses/catalogue'))!.searchParams.get('tutorId')).toBe(TUTOR);
    await page.goto('/tutors/nobody');
    await expect(page.getByText('This profile is not available')).toBeVisible();
  });

  test('the course and tutor pages fit a phone', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await mockApi(page, extras, null);
    for (const path of ['/courses', `/courses/${C1}`]) {
      await page.goto(path);
      await expect(main(page).getByText('Mechanics').first()).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), path).toBeLessThanOrEqual(0);
    }
  });
});
