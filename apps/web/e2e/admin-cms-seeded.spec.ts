import { expect, test, type Locator, type Page } from '@playwright/test';

/**
 * Real API, throwaway database only: these tests create, publish and archive a course.
 * Needs admin@ (SUPER_ADMIN), student@example.test and an approved tutor, with E2E_PASSWORD; run with E2E_CMS=1.
 */
test.skip(!process.env.E2E_CMS, 'set E2E_CMS=1 against a throwaway database');
test.describe.configure({ mode: 'serial' });

const PASSWORD = process.env.E2E_PASSWORD ?? '';
const stamp = Date.now().toString(36);
const TITLE = `UI course ${stamp}`;
const SHOTS = '../../docs/frontend/screenshots/edu-web-015-admin';
const SHOTS_028 = '../../docs/frontend/screenshots/edu-web-028';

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

async function shot_028(name: string) {
  await page.screenshot({ path: `${SHOTS_028}-${name}-desktop.png`, fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, `${name} scrolls sideways on a phone`).toBeLessThanOrEqual(1);
  await page.screenshot({ path: `${SHOTS_028}-${name}-mobile.png`, fullPage: true });
  await page.setViewportSize({ width: 1280, height: 900 });
}

const confirm = async (action: string, scope: Page | Locator = page) => {
  await scope.getByRole('button', { name: action, exact: true }).first().click();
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

  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByRole('heading', { name: 'Academic information' })).toBeVisible();
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Assign a tutor' }).click();
  const dialog = page.getByRole('dialog', { name: 'Assign a tutor' });
  await expect(dialog.getByText('Teaching services:').first()).toBeVisible();
  await page.screenshot({ path: `${SHOTS_028}-assign-tutor-desktop.png` });
  await dialog.getByRole('button', { name: /^Assign / }).first().click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('button', { name: 'Change tutor' })).toBeVisible();
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByRole('definition').filter({ hasText: TITLE })).toBeVisible();
  await expect(page.getByText('Not assigned')).toHaveCount(0);
  await page.screenshot({ path: `${SHOTS_028}-wizard-review-desktop.png`, fullPage: true });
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

test('describes, reorders and adds resources to the curriculum, and keeps it after a reload', async () => {
  await page.getByRole('button', { name: 'Edit module' }).click();
  await page.getByLabel('Module description').fill('What the first module covers.');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('What the first module covers.')).toBeVisible();

  await page.getByRole('button', { name: '+ Add lesson' }).click();
  await page.getByLabel('Lesson title').fill('Extra reading');
  await page.getByLabel('Required to complete the course').uncheck();
  await page.getByRole('button', { name: 'Save lesson' }).click();
  await expect(page.getByText('finishes its 1 required lesson (of 2)')).toBeVisible();
  // A lesson without content blocks review and publication until it has some.
  await expect(page.getByText('Lesson "Extra reading" has no content.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Submit for review' })).toHaveCount(0);
  await page.locator('li li').filter({ hasText: 'Extra reading' }).getByRole('button', { name: 'Edit lesson' }).click();
  await page.getByLabel('Lesson content').fill('Optional further reading.');
  await page.getByRole('button', { name: 'Save lesson' }).click();
  await expect(page.getByRole('button', { name: 'Submit for review' })).toBeVisible();

  const curriculum = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Curriculum' }) });
  const lessons = curriculum.locator('li li');
  await page.getByRole('button', { name: 'Move Extra reading up' }).click();
  await expect(lessons.first()).toContainText('Extra reading');
  await page.getByRole('button', { name: 'Move Extra reading down' }).click();
  await expect(lessons.first()).toContainText('First lesson');

  await lessons.first().getByRole('button', { name: 'Edit lesson' }).click();
  await page.getByLabel('Resource title').fill('Further reading');
  await page.getByLabel('Resource link').fill('http://example.org/insecure');
  await expect(page.getByRole('button', { name: 'Add link' })).toBeDisabled();
  await page.getByLabel('Resource link').fill('https://example.org/reading');
  await page.getByLabel('Resource link').press('Enter');
  await expect(page.getByText('https://example.org/reading')).toBeVisible();
  await shot_028('resources');
  await page.getByRole('button', { name: 'Cancel' }).click();

  await page.getByLabel('New module title').fill('Second module');
  await page.getByRole('button', { name: 'Add module' }).click();
  await page.getByRole('button', { name: 'Move Second module up' }).click();
  await expect(curriculum.getByRole('heading', { level: 3 }).first()).toHaveText('Second module');
  await page.reload();
  await expect(curriculum.getByRole('heading', { level: 3 }).first()).toHaveText('Second module');
  await expect(page.getByText('1 resource')).toBeVisible();
  await confirm('Delete module', curriculum.locator('li').filter({ hasText: 'Second module' }).first());
  await expect(curriculum.getByRole('heading', { level: 3 })).toHaveCount(1);
});

test('submits the draft for review', async () => {
  await page.getByRole('button', { name: 'Submit for review' }).click();
  await expect(page.getByText('A version is waiting for review.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Submit for review' })).toHaveCount(0);
  await shot_028('waiting-for-review');

  await page.goto('/admin/courses');
  await page.getByLabel('Status').selectOption('IN_REVIEW');
  await expect(page.getByRole('row').filter({ hasText: TITLE })).toBeVisible();
  for (const filter of ['Subject', 'Level']) {
    await page.getByLabel(filter, { exact: true }).selectOption({ label: `${filter} ${stamp}` });
  }
  await page.getByLabel('Tutor', { exact: true }).selectOption({ index: 1 });
  await expect(page.getByRole('row').filter({ hasText: TITLE })).toBeVisible();
  await shot_028('filters');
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
