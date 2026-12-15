import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

/**
 * Explore Courses against a real API. Skipped unless E2E_DISCOVERY_IDS points to the JSON written by
 * the seeding step. Use a disposable database only: it enrols student2@ in a course.
 *
 * Expected data: 17 published courses (one without a published version), one draft course named
 * "SECRET DRAFT course", subjects with categories, and a published tutor "Dr Meera Rao" linked to
 * "Mechanics and Motion", whose lesson has two learning objectives.
 */
const seed = process.env.E2E_DISCOVERY_IDS;
test.skip(!seed, 'Set E2E_DISCOVERY_IDS and E2E_PASSWORD to run against a seeded disposable backend');
test.describe.configure({ mode: 'serial' });

const ids: Record<string, string> = seed ? JSON.parse(readFileSync(seed, 'utf8')) : {};
const shots = '../../docs/frontend/screenshots';
const main = (page: Page) => page.getByRole('main');
const cards = (page: Page) => main(page).getByRole('listitem');

let page: Page;
test.beforeAll(async ({ browser }) => {
  // One sign-in for the whole file: the API throttles repeated logins.
  page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto('/login');
  await page.getByLabel('Email or Mobile').fill('student2@example.test');
  await page.getByLabel('Password', { exact: true }).fill(process.env.E2E_PASSWORD ?? '');
  await page.getByRole('button', { name: 'Log In' }).click();
  await expect(page).toHaveURL(/\/student\/dashboard/);
});
test.afterAll(async () => page.close());

/** Desktop and mobile pictures, with a check that nothing overflows sideways. */
async function shoot(name: string) {
  await page.screenshot({ path: `${shots}/edu-web-015-${name}-desktop.png`, fullPage: true });
  for (const [width, size] of [[768, null], [390, 'mobile']] as const) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    if (size) await page.screenshot({ path: `${shots}/edu-web-015-${name}-${size}.png`, fullPage: true });
  }
  await page.setViewportSize({ width: 1440, height: 900 });
}

test('catalogue, pagination and no drafts', async () => {
  await page.getByRole('navigation', { name: 'Student navigation' }).getByRole('link', { name: 'Explore Courses' }).click();
  await expect(cards(page)).toHaveCount(12);
  await expect(page.getByText('17 courses · page 1 of 2')).toBeVisible();
  await expect(page.getByText('SECRET DRAFT')).toHaveCount(0);
  await shoot('catalogue');
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(cards(page)).toHaveCount(5);
  await expect(page.getByText('17 courses · page 2 of 2')).toBeVisible();
  await expect(page.getByText('SECRET DRAFT')).toHaveCount(0);
  await expect(cards(page).filter({ hasText: 'Mechanics and Motion' })).toContainText('Tutor: Dr Meera Rao');
  await expect(cards(page).filter({ hasText: 'Mechanics and Motion' })).toContainText('Science · Physics');
});

test('search and filters against the database', async () => {
  await page.goto('/student/explore');
  await page.getByLabel('Search courses').fill('kinematics');
  await expect(cards(page)).toHaveCount(1);
  await expect(cards(page)).toContainText('Mechanics and Motion');
  await page.getByLabel('Search courses').fill('zzzz');
  await expect(page.getByText('No courses match your search')).toBeVisible();
  await shoot('no-results');
  await page.getByRole('button', { name: 'Clear search', exact: true }).click();
  await expect(cards(page)).toHaveCount(12);

  await page.getByLabel('Subject').selectOption({ label: 'Physics' });
  await expect(page.getByText('14 courses · page 1 of 2')).toBeVisible();
  await page.getByLabel('Subject').selectOption('');
  await page.getByLabel('Difficulty level').selectOption('ADVANCED');
  await expect(cards(page)).toHaveCount(1);
  await page.getByLabel('Subject').selectOption({ label: 'Physics' });
  await page.getByLabel('Difficulty level').selectOption('INTERMEDIATE');
  await page.getByLabel('Search courses').fill('Topic');
  await expect(cards(page)).toHaveCount(6);
  await shoot('filters');
});

test('details, enrolment and the course appearing under My Courses', async () => {
  await page.goto('/student/explore?q=mechanics');
  await cards(page).first().click();
  await expect(page).toHaveURL(`/student/explore/${ids.physics}?q=mechanics`);
  for (const text of ['Forces, momentum and energy', 'Describe motion with graphs', 'Apply Newton’s laws', 'Mechanics and Motion introduction', 'Dr Meera Rao', 'Physics teacher', '24 hours', 'Open for enrolment']) {
    await expect(main(page).getByText(text, { exact: false }).first()).toBeVisible();
  }
  await shoot('details');

  await page.getByRole('button', { name: 'Enrol in this course' }).click();
  await page.getByRole('button', { name: 'Confirm enrolment' }).click();
  await expect(page.getByText('You are enrolled in this course.')).toBeVisible();
  await page.reload();
  await expect(page.getByText('You are enrolled in this course.')).toBeVisible();
  await shoot('enrolled');
  await page.getByRole('link', { name: 'Go to course' }).click();
  await expect(page).toHaveURL(`/student/courses/${ids.physics}`);
  await expect(main(page).getByRole('heading', { name: 'Mechanics and Motion' })).toBeVisible();
});

test('unpublished, unknown and lesson-less courses', async () => {
  for (const id of [ids.draft, '00000000-0000-4000-8000-000000000000', 'not-a-uuid']) {
    await page.goto(`/student/explore/${id}`);
    await expect(page.getByText('This course is not available')).toBeVisible();
    await expect(page.getByText('SECRET DRAFT')).toHaveCount(0);
  }
  await shoot('unavailable');
  await page.goto(`/student/explore/${ids.noVersion}`);
  await expect(page.getByText('Curriculum not published yet')).toBeVisible();
  await expect(page.getByRole('button', { name: /Enrol/ })).toHaveCount(0);
});

test('the API refuses enrolment calls without a sign-in', async ({ request }) => {
  const enrol = await request.post('/api/v1/enrolments/courses', { data: { courseId: ids.physics } });
  expect(enrol.status()).toBe(401);
  expect((await request.get('/api/v1/enrolments/me/courses')).status()).toBe(401);
});

test('a visitor reads the course, then the tutor’s public profile', async ({ browser }) => {
  const visitor = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await visitor.goto('/courses');
  await expect(visitor.getByLabel('Tutor')).toContainText('Dr Meera Rao');
  await visitor.getByLabel('Tutor').selectOption({ label: 'Dr Meera Rao' });
  // The base data also links this tutor to Algebra, so every card shown must name them.
  await expect(cards(visitor).filter({ hasText: 'Mechanics and Motion' })).toBeVisible();
  await expect(cards(visitor).filter({ hasNotText: 'Tutor: Dr Meera Rao' })).toHaveCount(0);
  await visitor.screenshot({ path: `${shots}/edu-web-029-catalogue-desktop.png`, fullPage: true });
  await visitor.getByRole('link', { name: 'Mechanics and Motion' }).click();
  await expect(visitor.getByRole('link', { name: 'Log in to enrol' })).toBeVisible();
  await visitor.screenshot({ path: `${shots}/edu-web-029-course-desktop.png`, fullPage: true });
  await visitor.getByRole('link', { name: 'View profile of Dr Meera Rao' }).click();
  await expect(visitor.getByRole('heading', { name: 'Dr Meera Rao' })).toBeVisible();
  await expect(visitor.getByRole('link', { name: 'Mechanics and Motion' })).toBeVisible();
  await expect(visitor.getByText('@example.test')).toHaveCount(0);
  await visitor.screenshot({ path: `${shots}/edu-web-029-tutor-desktop.png`, fullPage: true });
  await visitor.setViewportSize({ width: 390, height: 844 });
  expect(await visitor.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await visitor.screenshot({ path: `${shots}/edu-web-029-tutor-mobile.png`, fullPage: true });
  await visitor.close();
});
