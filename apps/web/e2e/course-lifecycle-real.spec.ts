import { expect, test, type Browser, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

/**
 * EDU-COURSE-003: the course lifecycle through the browser against a REAL API and an isolated database. No mocking.
 * Skipped unless E2E_REAL_API=1. E2E_COURSE_SEED points at the JSON written by the seed script (synthetic accounts,
 * created through the API on a throwaway PostgreSQL). It creates accounts and cannot delete them: never point it at a real database.
 */
test.skip(process.env.E2E_REAL_API !== '1' || !process.env.E2E_COURSE_SEED, 'Needs E2E_REAL_API=1 and E2E_COURSE_SEED');
test.describe.configure({ mode: 'serial' });

const seed = process.env.E2E_COURSE_SEED ? JSON.parse(readFileSync(process.env.E2E_COURSE_SEED, 'utf8')) : ({} as Record<string, string>);
const shots = '../../docs/evidence/EDU-COURSE-003';
const title = `${seed.run} Class 10 Algebra`;

async function session(browser: Browser, email: string, width = 1366): Promise<Page> {
  const context = await browser.newContext({ viewport: { width, height: 850 }, baseURL: 'http://localhost:3001' });
  const page = await context.newPage();
  await page.goto('/login');
  await page.getByLabel('Email or Mobile').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(seed.password);
  await page.getByRole('button', { name: 'Log In' }).click();
  await page.waitForURL(/\/(tutor|admin|student|parent)\//);
  return page;
}

async function adminList(page: Page) {
  await page.goto('/admin/courses');
  await page.getByLabel('Search courses').fill(title);
  await page.getByRole('link', { name: title }).first().waitFor();
}

test('tutor builds a course, saves a draft and submits it for approval', async ({ browser }) => {
  const page = await session(browser, seed.tutor);
  await page.goto('/tutor/courses/new');
  await page.getByRole('button', { name: new RegExp(seed.subject) }).click();
  await page.screenshot({ path: `${shots}/01-tutor-course-creation.png`, fullPage: true });

  await page.getByRole('button', { name: '2. Course Information' }).click();
  await page.getByLabel('Course title *').fill(title);
  await page.getByLabel(/Description/).fill('A complete course on algebra for Class 10 learners, built for testing.');
  await page.getByRole('button', { name: '3. Learning Outcomes' }).click();
  await page.getByPlaceholder('Learning outcome 1').fill('Solve quadratic equations');
  await page.getByRole('button', { name: '4. Curriculum Builder' }).click();
  await page.getByLabel('Lesson 1 content').first().fill('Quadratic equations and how to factorise them.');
  await page.getByRole('button', { name: '7. Preview & Save' }).click();

  await page.getByRole('button', { name: 'Save Draft' }).click();
  await expect(page.getByText('Draft saved!')).toBeVisible();
  await page.screenshot({ path: `${shots}/02-saved-draft.png`, fullPage: true });

  await page.getByRole('button', { name: 'Submit for Admin Approval' }).click();
  await expect(page.getByText('Course submitted for administrator approval.')).toBeVisible();
  await page.screenshot({ path: `${shots}/03-submission-confirmation.png`, fullPage: true });
  await page.context().close();
});

test('admin sees the submission, approves it, and approval does not publish', async ({ browser }) => {
  const page = await session(browser, seed.admin);
  await adminList(page);
  await expect(page.getByText('Waiting for review').first()).toBeVisible();
  await page.screenshot({ path: `${shots}/04-admin-review-queue.png`, fullPage: true });

  await page.getByRole('link', { name: title }).first().click();
  const panel = page.getByTestId('review-panel');
  await expect(panel).toBeVisible();
  // Publishing is not offered until the course is approved.
  await expect(page.getByRole('button', { name: 'Publish', exact: true })).toHaveCount(0);
  await page.screenshot({ path: `${shots}/05-admin-review-panel.png`, fullPage: true });

  await panel.getByLabel(/Feedback for the tutor/).fill('Looks good.');
  await panel.getByRole('button', { name: 'Approve', exact: true }).click();
  await page.getByRole('button', { name: 'Yes, approve' }).click();
  await expect(page.getByTestId('approved-note')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Publish', exact: true })).toBeVisible();
  await page.screenshot({ path: `${shots}/06-course-approved-not-published.png`, fullPage: true });
  await page.context().close();
});

test('an approved but unpublished course is invisible to students', async ({ browser }) => {
  const page = await session(browser, seed.studentA);
  await page.goto('/student/explore');
  await page.getByLabel('Search courses').fill(title);
  await page.waitForTimeout(1500);
  await page.waitForLoadState('networkidle');
  await expect(page.getByText(title)).toHaveCount(0);
  await page.screenshot({ path: `${shots}/07-student-cannot-see-unpublished.png`, fullPage: true });
  await page.context().close();
});

test('admin publishes the approved course; students can then find and open it', async ({ browser }) => {
  const admin = await session(browser, seed.admin);
  await adminList(admin);
  await admin.getByRole('link', { name: title }).first().click();
  await admin.getByRole('button', { name: 'Publish', exact: true }).click();
  await admin.getByRole('button', { name: 'Yes, publish' }).click();
  await expect(admin.getByText('Published').first()).toBeVisible();
  await admin.screenshot({ path: `${shots}/08-course-published.png`, fullPage: true });
  await admin.context().close();

  for (const [email, name] of [[seed.studentA, 'student-a'], [seed.studentC, 'student-c']]) {
    const page = await session(browser, email);
    await page.goto('/student/explore');
    await page.getByLabel('Search courses').fill(title);
    await page.waitForTimeout(1500);
    await page.waitForLoadState('networkidle');
    await expect(page.getByText(title).first()).toBeVisible();
    if (name === 'student-a') {
      await page.screenshot({ path: `${shots}/09-student-course-discovery.png`, fullPage: true });
      await page.getByText(title).first().click();
      await expect(page.getByRole('heading', { name: title })).toBeVisible();
      await page.screenshot({ path: `${shots}/10-student-course-detail.png`, fullPage: true });
    }
    await page.context().close();
  }
});

test('mobile layouts of the review and discovery screens', async ({ browser }) => {
  const admin = await session(browser, seed.admin, 390);
  await adminList(admin);
  await admin.screenshot({ path: `${shots}/11-mobile-admin-courses.png`, fullPage: true });
  await admin.context().close();
  const student = await session(browser, seed.studentA, 390);
  await student.goto('/student/explore');
  await student.getByLabel('Search courses').fill(title);
  await student.waitForTimeout(1500);
  await student.waitForLoadState('networkidle');
  await expect(student.getByText(title).first()).toBeVisible();
  await student.screenshot({ path: `${shots}/12-mobile-student-discovery.png`, fullPage: true });
  await student.context().close();
});
