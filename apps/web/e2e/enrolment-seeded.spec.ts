import { expect, test, type APIRequestContext, type Browser, type Page } from '@playwright/test';

/**
 * The whole enrolment journey against a real API. Throwaway database only: it creates courses and an
 * account. Needs admin@ (SUPER_ADMIN) and student@example.test with E2E_PASSWORD; run with E2E_ENROL=1.
 */
test.skip(!process.env.E2E_ENROL, 'set E2E_ENROL=1 against a throwaway database');
test.describe.configure({ mode: 'serial' });

const PASSWORD = process.env.E2E_PASSWORD ?? '';
const stamp = Date.now().toString(36);
const TITLE = `Enrolment journey ${stamp}`;
const SHOTS = '../../docs/frontend/screenshots/edu-web-016';

let page: Page;
const ids = { open: '', draft: '', archived: '' };

const main = (p: Page) => p.getByRole('main');
const history = (p: Page) => p.getByRole('list', { name: 'Enrolment history' }).getByRole('listitem').filter({ hasText: TITLE });

async function seed(request: APIRequestContext) {
  let token = '';
  const call = async (method: 'get' | 'post', path: string, data?: object) => {
    const response = await request[method](`/api/v1${path}`, { data, headers: token ? { Authorization: `Bearer ${token}` } : {} });
    expect(response.ok(), `${method} ${path} → ${response.status()}`).toBe(true);
    return (await response.json()).data;
  };
  token = (await call('post', '/identity/login', { identifier: 'admin@example.test', password: PASSWORD })).accessToken;
  const options = await call('get', '/admin/courses/options');
  const subject = await call('post', '/admin/courses/subjects', { name: `Enrolment ${stamp}`, category: 'Science' });
  const level = await call('post', '/admin/courses/levels', { name: `Level ${stamp}`, pathwayId: options.pathways[0].id });
  for (const key of ['open', 'draft', 'archived'] as const) {
    const course = await call('post', '/admin/courses', {
      title: key === 'open' ? TITLE : `${key} ${stamp}`, description: 'Motion, forces and energy, one lesson at a time.',
      subjectId: subject.id, educationLevelId: level.id, estimatedDurationHours: 6,
    });
    ids[key] = course.id;
    const module = await call('post', `/courses/${course.id}/modules`, { title: 'Getting started' });
    for (const [n, title] of ['Welcome', 'First steps'].entries()) {
      await call('post', `/modules/${module.id}/lessons`, {
        title, lessonType: 'TEXT', contentBlocks: [{ blockType: 'TEXT', contentPayload: { text: `Lesson ${n + 1}` }, sequenceNumber: 1 }],
      });
    }
    if (key !== 'draft') await call('post', `/admin/courses/${course.id}/publish`);
  }
  await call('post', `/admin/courses/${ids.archived}/archive`);
}

async function shot(p: Page, name: string) {
  await p.screenshot({ path: `${SHOTS}-${name}-desktop.png`, fullPage: true });
  await p.setViewportSize({ width: 390, height: 844 });
  const overflow = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, `${name} scrolls sideways on a phone`).toBeLessThanOrEqual(1);
  await p.screenshot({ path: `${SHOTS}-${name}-mobile.png`, fullPage: true });
  await p.setViewportSize({ width: 1280, height: 900 });
}

const newPage = (browser: Browser) => browser.newPage({ viewport: { width: 1280, height: 900 } });

test.beforeAll(async ({ browser, request }) => {
  await seed(request);
  page = await newPage(browser);
});
test.afterAll(async () => page?.close());

async function enrol(p: Page) {
  await p.getByRole('button', { name: 'Enrol in this course' }).click();
  await p.getByRole('button', { name: 'Confirm enrolment' }).click();
  await expect(p.getByText('Enrolment confirmed. The course is now in My Courses.')).toBeVisible();
}

test('a visitor logs in from the course page, returns to it and enrols', async () => {
  await page.goto(`/courses/${ids.open}`);
  await expect(main(page).getByText('There is 1 module in this course.')).toBeVisible();
  await shot(page, 'public-course');
  await page.getByRole('link', { name: 'Log in to enrol' }).click();
  await page.getByLabel('Email or Mobile').fill('student@example.test');
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Log In' }).click();
  await expect(page).toHaveURL(`/student/explore/${ids.open}`);
  await enrol(page);
  await expect(page.getByText(/Enrolled on .+ · Status: Active/)).toBeVisible();
  await shot(page, 'enrolled');
});

test('the course is in My Courses and its lessons open', async () => {
  await page.goto('/dashboard/my-courses');
  await expect(page).toHaveURL('/student/courses');
  const card = main(page).getByRole('listitem').filter({ hasText: TITLE });
  for (const text of ['Enrolment: Active', 'Enrolled ', '0 of 2 required lessons completed', 'Tutor: ']) await expect(card).toContainText(text);
  await shot(page, 'my-courses');
  await card.getByRole('button', { name: 'Start Learning' }).or(card.getByRole('link', { name: 'Start Learning' })).click();
  await expect(page).toHaveURL(/\/student\/learning\//);
});

test('cancelling keeps the record and removes access, and enrolling again works', async () => {
  await page.goto('/student/courses');
  await page.getByRole('button', { name: 'Enrolment history' }).click();
  await history(page).getByRole('button', { name: 'Cancel enrolment' }).click();
  await history(page).getByRole('button', { name: 'Yes, cancel enrolment' }).click();
  await expect(history(page)).toContainText('Cancelled');
  await page.getByRole('button', { name: 'My courses' }).click();
  await expect(main(page).getByRole('listitem').filter({ hasText: TITLE })).toHaveCount(0);

  await page.goto(`/student/explore/${ids.open}`);
  await expect(page.getByText('You cancelled your enrolment on', { exact: false })).toBeVisible();
  await enrol(page);
  await page.getByRole('link', { name: 'View My Courses' }).click();
  await page.getByRole('button', { name: 'Enrolment history' }).click();
  await expect(history(page)).toHaveCount(2);
  await shot(page, 'history');
});

test('draft and archived courses cannot be opened or enrolled in', async () => {
  for (const id of [ids.draft, ids.archived, 'not-a-course']) {
    await page.goto(`/student/explore/${id}`);
    await expect(page.getByText('This course is not available')).toBeVisible();
    await expect(page.getByRole('button', { name: /Enrol/ })).toHaveCount(0);
  }
});

test('another student sees none of it', async ({ browser, request }) => {
  const email = `other-${stamp}@example.test`;
  expect((await request.post('/api/v1/identity/register', { data: { email, password: PASSWORD, role: 'STUDENT' } })).status()).toBe(201);
  const other = await newPage(browser);
  await other.goto('/login');
  await other.getByLabel('Email or Mobile').fill(email);
  await other.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await other.getByRole('button', { name: 'Log In' }).click();
  await expect(other).toHaveURL(/\/student\/dashboard/);
  await other.goto('/student/courses');
  await expect(other.getByText('No courses enrolled yet')).toBeVisible();
  await other.getByRole('button', { name: 'Enrolment history' }).click();
  await expect(other.getByText('No enrolments yet')).toBeVisible();
  await other.close();
});

test('the administrator sees the count and the records', async ({ browser }) => {
  const admin = await newPage(browser);
  await admin.goto('/admin/login');
  await admin.getByLabel('Email').fill('admin@example.test');
  await admin.locator('input[name="password"]').fill(PASSWORD);
  await admin.getByRole('button', { name: 'Sign in' }).click();
  await expect(admin).toHaveURL('/admin/dashboard');
  await admin.goto(`/admin/courses/${ids.open}`);
  await expect(admin.getByText('1 enrolled learner.')).toBeVisible();
  await admin.getByRole('button', { name: 'Show enrolment records' }).click();
  const rows = admin.getByRole('row').filter({ hasText: 'student@example.test' });
  await expect(rows).toHaveCount(2);
  await expect(rows.filter({ hasText: 'Active' })).toHaveCount(1);
  await expect(rows.filter({ hasText: 'Cancelled' })).toHaveCount(1);
  await shot(admin, 'admin-records');
  await admin.close();
});
