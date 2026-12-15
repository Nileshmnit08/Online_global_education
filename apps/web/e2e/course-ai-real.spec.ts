import { expect, test, type Browser, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

/**
 * EDU-COURSE-004: the AI-assisted Course Builder in a browser against the REAL API and an isolated PostgreSQL.
 * The API runs with COURSE_AI_PROVIDER=simulated, so every "AI" answer is a deterministic canned fixture, NOT live AI.
 * Skipped unless E2E_REAL_API=1 and E2E_COURSE_SEED names the seed JSON (synthetic accounts on a throwaway database).
 */
test.skip(process.env.E2E_REAL_API !== '1' || !process.env.E2E_COURSE_SEED, 'Needs E2E_REAL_API=1 and E2E_COURSE_SEED');
test.describe.configure({ mode: 'serial' });

const seed = process.env.E2E_COURSE_SEED ? JSON.parse(readFileSync(process.env.E2E_COURSE_SEED, 'utf8')) : ({} as Record<string, string>);
const shots = '../../docs/evidence/EDU-COURSE-004';
const title = `${seed.run} AI Algebra`;

async function session(browser: Browser, width = 1366): Promise<Page> {
  const context = await browser.newContext({ viewport: { width, height: 900 }, baseURL: 'http://localhost:3001' });
  const page = await context.newPage();
  await page.goto('/login');
  await page.getByLabel('Email or Mobile').fill(seed.tutor);
  await page.getByLabel('Password', { exact: true }).fill(seed.password);
  await page.getByRole('button', { name: 'Log In' }).click();
  await page.waitForURL(/\/tutor\//);
  return page;
}

test('tutor drafts, reviews, edits and saves a course with AI assistance (simulated provider)', async ({ browser }) => {
  const page = await session(browser);
  await page.goto('/tutor/courses/new');
  await page.getByRole('button', { name: new RegExp(seed.subject) }).first().click();
  await expect(page.getByTestId('ai-simulated')).toContainText('SIMULATED');
  await page.screenshot({ path: `${shots}/01-course-builder-with-ai.png`, fullPage: true });

  await page.getByRole('button', { name: '2. Course Information' }).click();
  await page.getByLabel('Course title *').fill(title);
  const desc = page.getByLabel(/Description \(min 20/);
  await desc.fill('My own opening paragraph, written by the tutor.');

  // A. Description: preview, edit, accept. The tutor's text is kept.
  await page.getByRole('button', { name: 'Generate course description' }).click();
  const preview = page.getByTestId('ai-preview');
  await expect(preview.getByLabel('Overview')).toHaveValue(/\[Simulated\]/);
  await page.screenshot({ path: `${shots}/02-generated-description.png`, fullPage: true });
  await preview.getByLabel('Overview').fill('[Simulated] Edited by the tutor before accepting.');
  await page.getByRole('button', { name: 'Accept' }).click();
  await expect(page.getByTestId('ai-done')).toBeVisible();
  await expect(desc).toHaveValue(/^My own opening paragraph, written by the tutor\.\n\n\[Simulated\] Edited by the tutor/);

  // B. Curriculum
  await page.getByRole('button', { name: '4. Curriculum Builder' }).click();
  await page.getByRole('button', { name: 'Generate curriculum' }).click();
  await expect(preview.getByLabel('Generated module 1 title')).toBeVisible();
  await page.screenshot({ path: `${shots}/03-generated-curriculum.png`, fullPage: true });
  await preview.getByLabel('Generated module 1 title').fill('Tutor-edited first module');
  await page.getByRole('button', { name: 'Accept' }).click();
  await expect(page.getByLabel('Module 1 title')).toHaveValue('Tutor-edited first module');
  await expect(page.getByLabel('Module 2 title')).toBeVisible();

  // C. Lesson content for module 1 / lesson 1
  await page.getByLabel('AI target module').selectOption('0');
  await page.getByLabel('AI target lesson').selectOption('0');
  await page.getByRole('button', { name: 'Generate lesson content' }).click();
  await expect(preview.getByLabel('Explanation')).toHaveValue(/\[Simulated\]/);
  await page.screenshot({ path: `${shots}/04-generated-lesson-content.png`, fullPage: true });
  await preview.getByLabel('Introduction').fill('Introduction edited by the tutor.');
  await page.screenshot({ path: `${shots}/05-tutor-editing-generated-content.png`, fullPage: true });
  await page.getByRole('button', { name: 'Accept' }).click();
  await expect(page.getByLabel('Lesson 1 content').first()).toHaveValue(/Introduction edited by the tutor\./);

  // D. Practice questions: reviewable, kept in the builder, not saved
  await page.getByRole('button', { name: 'Generate practice questions' }).click();
  await expect(preview).toContainText('not grading');
  await page.getByRole('button', { name: 'Accept' }).click();
  await page.getByRole('button', { name: '6. Assessments' }).click();
  await expect(page.getByTestId('question-drafts')).toContainText('not saved');

  // Accept & save: through the existing Save Draft; the course stays a DRAFT.
  await page.getByRole('button', { name: '7. Preview & Save' }).click();
  await page.getByRole('button', { name: 'Save Draft' }).click();
  await expect(page.getByText('Draft saved!')).toBeVisible();
  await page.screenshot({ path: `${shots}/06-accepted-and-saved.png`, fullPage: true });
  await page.getByRole('link', { name: 'Open saved course' }).click();
  await page.getByRole('link', { name: 'Curriculum', exact: true }).first().click();
  await expect(page.getByText('Tutor-edited first module').first()).toBeVisible();
  await page.screenshot({ path: `${shots}/07-saved-course-contents.png`, fullPage: true });
  await page.context().close();
});

test('mobile: the AI assistant works on a phone-width screen without horizontal scrolling', async ({ browser }) => {
  const page = await session(browser, 390);
  await page.goto('/tutor/courses/new');
  await page.getByRole('button', { name: new RegExp(seed.subject) }).first().click();
  await page.getByRole('button', { name: '4. Curriculum Builder' }).click();
  await page.getByRole('button', { name: 'Generate lesson content' }).click();
  await expect(page.getByTestId('ai-preview')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  await page.screenshot({ path: `${shots}/14-mobile-real-api-preview.png`, fullPage: true });
  await page.context().close();
});
