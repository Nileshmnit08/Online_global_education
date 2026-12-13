import { expect, test, type Page } from '@playwright/test';

/**
 * Real API, throwaway database only: these tests create, publish and archive a course.
 * Needs admin@ (SUPER_ADMIN) and student@example.test with E2E_PASSWORD; run with E2E_CMS=1.
 */
test.skip(!process.env.E2E_CMS, 'set E2E_CMS=1 against a throwaway database');
test.describe.configure({ mode: 'serial' });

const PASSWORD = process.env.E2E_PASSWORD ?? '';
const stamp = Date.now().toString(36);
const TITLE = `UI course ${stamp}`;
const SHOTS = '../../docs/frontend/screenshots/edu-web-015-admin';

let page: Page;
let courseId = '';

test.beforeAll(async ({ browser }) => {
  page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
});
test.afterAll(() => page.close());

async function shot(name: string) {
  await page.screenshot({ path: `${SHOTS}-${name}-desktop.png`, fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, `${name} scrolls sideways on a phone`).toBeLessThanOrEqual(1);
  await page.screenshot({ path: `${SHOTS}-${name}-mobile.png`, fullPage: true });
  await page.setViewportSize({ width: 1280, height: 900 });
}

async function signIn(identifier: string, password: string) {
  await page.getByLabel('Email').fill(identifier);
  await page.locator('input[name="password"]').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

const confirm = async (action: string) => {
  await page.getByRole('button', { name: action, exact: true }).click();
  await page.getByRole('button', { name: `Yes, ${action.toLowerCase()}` }).click();
};

test('wrong password and non-admin accounts are refused', async () => {
  await page.goto('/admin/login');
  await signIn('admin@example.test', 'Not-The-Passw0rd');
  await expect(page.getByRole('alert').first()).toBeVisible();
  await signIn('student@example.test', PASSWORD);
  await expect(page.getByText('This account does not have administrator access.')).toBeVisible();
  await page.goto('/admin/dashboard');
  await expect(page).toHaveURL(/\/admin\/login/);
});

test('the administrator signs in and sees the dashboard', async () => {
  await page.goto('/admin/login');
  await shot('login');
  await signIn('admin@example.test', PASSWORD);
  await expect(page).toHaveURL('/admin/dashboard');
  await expect(page.getByText('Draft Courses')).toBeVisible();
  await expect(page.getByText('Recent course activity')).toBeVisible();
  await shot('dashboard');
});

test('creates a draft, adding the subject and level it needs', async () => {
  await page.goto('/admin/courses/new');
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.getByText('Enter a title of 3 to 200 characters.')).toBeVisible();

  await page.getByLabel('Title', { exact: true }).fill(TITLE);
  await page.getByLabel('Description').fill('A course created through the admin screens.');
  await page.getByRole('button', { name: '+ Add subject' }).click();
  await page.getByLabel('New subject name').fill(`Subject ${stamp}`);
  await page.getByLabel('Category').fill('STEM');
  await page.getByRole('button', { name: 'Save subject' }).click();
  await expect(page.getByLabel('Subject', { exact: true })).not.toHaveValue('');
  await page.getByRole('button', { name: '+ Add level' }).click();
  await page.getByLabel('New level name').fill(`Level ${stamp}`);
  await page.getByLabel('Pathway').selectOption({ index: 1 });
  await page.getByRole('button', { name: 'Save level' }).click();
  await expect(page.getByLabel('Education level')).not.toHaveValue('');
  await page.getByLabel('Duration (hours)').fill('6');
  await page.getByRole('button', { name: 'Save draft' }).click();

  await expect(page).toHaveURL(/\/admin\/courses\/[0-9a-f-]{36}$/);
  courseId = page.url().split('/').pop()!;
  await expect(page.getByText('Add at least one module.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Publish', exact: true })).toHaveCount(0);
});

test('edits the draft and builds its curriculum', async () => {
  await page.getByLabel('Description').fill('An edited description of the course.');
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.getByText('Draft saved.')).toBeVisible();

  await page.getByLabel('New module title').fill('First module');
  await page.getByRole('button', { name: 'Add module' }).click();
  await page.getByRole('button', { name: '+ Add lesson' }).click();
  await page.getByLabel('Lesson title').fill('First lesson');
  await page.getByLabel('Lesson content').fill('The written content of the first lesson.');
  await page.getByLabel('Learning outcomes (one per line)').fill('Explain the first idea');
  await page.getByRole('button', { name: 'Save lesson' }).click();
  await expect(page.getByRole('button', { name: 'Publish', exact: true })).toBeVisible();
  await shot('editor');
});

test('previews the draft, which the public cannot see', async ({ browser }) => {
  await page.goto(`/admin/courses/${courseId}/preview`);
  await expect(page.getByText('The course is not public.')).toBeVisible();
  await expect(page.getByText('The written content of the first lesson.')).toBeVisible();
  await shot('preview');

  const visitor = await browser.newPage();
  await visitor.goto(`/courses?q=${encodeURIComponent(TITLE)}`);
  await expect(visitor.getByText('No courses match your search')).toBeVisible();
  await visitor.goto(`/courses/${courseId}`);
  await expect(visitor.getByText('This course is not available')).toBeVisible();
  await visitor.close();
});

test('publishes, and the course appears on the public site', async ({ browser }) => {
  await page.goto(`/admin/courses/${courseId}`);
  await confirm('Publish');
  await expect(page.getByRole('link', { name: 'View public page' })).toBeVisible();

  const visitor = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await visitor.goto('/courses');
  await visitor.getByRole('searchbox', { name: 'Search courses' }).fill(TITLE);
  await expect(visitor.getByRole('link', { name: TITLE })).toBeVisible();
  await visitor.screenshot({ path: `${SHOTS}-public-catalogue-desktop.png`, fullPage: true });
  await visitor.getByRole('link', { name: TITLE }).click();
  await expect(visitor.getByRole('heading', { name: TITLE })).toBeVisible();
  await expect(visitor.getByText('Explain the first idea')).toBeVisible();
  await expect(visitor.getByRole('link', { name: 'Log in to enrol' })).toBeVisible();
  await expect(visitor.getByText('The written content of the first lesson.')).toHaveCount(0);
  await visitor.screenshot({ path: `${SHOTS}-public-details-desktop.png`, fullPage: true });
  await visitor.setViewportSize({ width: 390, height: 844 });
  expect(await visitor.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
  await visitor.screenshot({ path: `${SHOTS}-public-details-mobile.png`, fullPage: true });
  await visitor.close();
});

test('lists, unpublishes and archives the course', async () => {
  await page.goto('/admin/courses');
  await page.getByRole('searchbox', { name: 'Search courses' }).fill(TITLE);
  const row = page.getByRole('row').filter({ hasText: TITLE });
  await expect(page.getByRole('row')).toHaveCount(2); // the header and the one match
  await expect(row.getByText('Published')).toBeVisible();
  await shot('courses');

  await confirm('Unpublish');
  await expect(row.getByText('Draft')).toBeVisible();
  await page.goto(`/courses/${courseId}`);
  await expect(page.getByText('This course is not available')).toBeVisible();

  await page.goto(`/admin/courses/${courseId}`);
  await confirm('Archive');
  await expect(page.getByText('Archived courses are read-only.')).toBeVisible();
});

test('logging out ends the admin session', async () => {
  await page.getByRole('button', { name: 'Account menu' }).click();
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page).toHaveURL(/\/admin\/login/);
  await page.goto('/admin/courses');
  await expect(page).toHaveURL(/\/admin\/login/);
});
