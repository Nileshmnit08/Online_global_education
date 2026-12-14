import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

/**
 * Student dashboard against a real API with seeded data. Skipped unless E2E_SEED_IDS points to the
 * JSON written by the seeding step. Use a disposable database only: it completes a lesson.
 *
 * Expected data: student@ has two courses (2 of 2 and 0 of 18 lessons), three unfinished
 * assignments (one overdue), one submitted, one evaluated, one upcoming examination and one stored
 * notification (seven more are built from those records). student2@ has records of their own, all marked "PRIVATE-B" or "Second Student".
 * The course content step adds two Biology modules, text blocks and materials, including a
 * tutor-only file on Algebra lesson 1.
 */
const seed = process.env.E2E_SEED_IDS;
test.skip(!seed, 'Set E2E_SEED_IDS and E2E_PASSWORD to run against a seeded disposable backend');
test.describe.configure({ mode: 'serial' });

const ids: Record<string, string> = seed ? JSON.parse(readFileSync(seed, 'utf8')) : {};
const shots = '../../docs/frontend/screenshots';

async function logIn(page: Page, email = 'student@example.test') {
  await page.goto('/login');
  await page.getByLabel('Email or Mobile').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(process.env.E2E_PASSWORD ?? '');
  await page.getByRole('button', { name: 'Log In' }).click();
  await expect(page).toHaveURL(/\/student\/dashboard/);
  await page.waitForLoadState('networkidle');
  await expect(page.getByRole('status')).toHaveCount(0);
}

const card = (page: Page, label: string) => page.getByRole('main').getByRole('link', { name: new RegExp(label) }).first();
const section = (page: Page, heading: string) => page.locator('section', { has: page.getByRole('heading', { name: heading, exact: true }) });

test('dashboard shows this student’s own figures', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await logIn(page);

  await expect(page.getByText('Hello, Demo!')).toBeVisible();
  await expect(card(page, 'Enrolled Courses')).toContainText('2');
  // Weighted by lessons: 2 of 20. A plain average of the two courses would claim 50%.
  await expect(card(page, 'Overall Progress')).toContainText('10%');
  await expect(card(page, 'Overall Progress')).toContainText('2 of 20 required lessons');
  await expect(card(page, 'Pending Assignments')).toContainText('3');
  await expect(card(page, 'Upcoming Exams')).toContainText('1');
  await expect(card(page, 'Upcoming Classes')).toContainText('0'); // confirmed by the class records: none is seeded

  const courses = section(page, 'My Courses');
  await expect(courses).toContainText('Algebra Basics');
  await expect(courses).toContainText('Mathematics');
  await expect(courses).toContainText('Enrolment: Active');
  await expect(courses).toContainText('Biology of Cells');

  const assignments = section(page, 'Upcoming Assignments');
  await expect(assignments.getByRole('listitem')).toHaveCount(3);
  await expect(assignments.getByRole('listitem').first()).toContainText('Cell diagram');
  await expect(assignments.getByRole('listitem').first()).toContainText('Overdue');
  await expect(assignments).toContainText('Draft');
  await expect(assignments).toContainText('Not Submitted');

  await expect(section(page, 'Upcoming Examinations')).toContainText('Mid-term mathematics');
  await expect(section(page, 'Upcoming Examinations')).toContainText('45 minutes');
  await expect(section(page, 'Learning Progress')).toContainText('2 of 2 lessons');
  await expect(section(page, 'Learning Progress')).toContainText('0 of 18 lessons');

  const activity = section(page, 'Recent Activity');
  await expect(activity).toContainText('Completed a lesson in Algebra Basics');
  await expect(activity).toContainText('Submitted “Number patterns”');
  await expect(activity).toContainText('“Warm-up quiz” was evaluated');
  await expect(activity).toContainText('Enrolled in Biology of Cells');

  await expect(page.getByRole('link', { name: 'Notifications, 8 unread' })).toBeVisible();
  await expect(page.getByText(/PRIVATE-B|Second Student|EVALUATOR-PRIVATE-NOTE/)).toHaveCount(0);

  await page.screenshot({ path: `${shots}/edu-web-002-student-desktop.png`, fullPage: true });
  for (const [width, name] of [[768, 'tablet'], [390, 'mobile']] as const) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `${shots}/edu-web-002-student-${name}.png`, fullPage: true });
  }
});

test('view actions open the student’s own records', async ({ page }) => {
  await logIn(page);
  await page.getByRole('link', { name: 'View assignment Cell diagram' }).click();
  await expect(page.getByRole('heading', { name: 'Cell diagram' })).toBeVisible();
  await expect(page.getByText('Answer in your own words.')).toBeVisible();

  await page.goBack();
  await page.getByRole('link', { name: 'View details of Mid-term mathematics' }).click();
  await expect(page.getByRole('heading', { name: 'Mid-term mathematics' })).toBeVisible();
  await expect(page.getByText('45 minutes')).toBeVisible();

  await page.goBack();
  await page.getByRole('link', { name: 'Algebra Basics', exact: true }).click();
  await expect(page).toHaveURL(`/student/courses/${ids.algebra}`);
  await expect(page.getByRole('heading', { name: 'Module one' })).toBeVisible();
  await expect(page.getByText('Algebra Basics lesson 2')).toBeVisible();
});

test('another student’s records cannot be opened by URL', async ({ page }) => {
  await logIn(page);
  for (const path of [
    `/student/assignments/${ids.assignmentOfB}`,
    `/student/examinations/${ids.examOfB}`,
    `/student/courses/${ids.secretCourse}`,
    `/student/courses/${ids.secretCourse}/curriculum`,
    `/student/courses/${ids.secretCourse}/materials`,
    `/student/learning/${ids.secretLesson}`,
  ]) {
    await page.goto(path);
    await expect(page.getByRole('main').getByRole('alert')).toBeVisible();
    await expect(page.getByText(/PRIVATE-B|titration|chemistry test|Second Student/)).toHaveCount(0);
  }
});

test('completing a lesson updates the dashboard', async ({ page }) => {
  await logIn(page);
  await page.goto(`/student/learning/${ids.bioLesson1}`);
  await expect(page.getByText('Cells are the unit of life.')).toBeVisible();
  // Opened, not completed.
  await expect(page.getByRole('main').getByRole('button', { name: 'Mark Complete' })).toBeEnabled();
  await page.getByRole('button', { name: 'Mark Complete' }).click();
  await expect(page.getByRole('main').getByRole('button', { name: 'Mark Complete' })).toHaveCount(0);

  await page.getByRole('navigation', { name: 'Student navigation' }).getByRole('link', { name: 'Dashboard' }).click();
  await expect(card(page, 'Overall Progress')).toContainText('3 of 20 required lessons');
});

test('the second student sees only their own dashboard', async ({ page }) => {
  await logIn(page, 'student2@example.test');
  await expect(card(page, 'Enrolled Courses')).toContainText('1');
  await expect(section(page, 'Upcoming Assignments')).toContainText('PRIVATE-B titration notes');
  await expect(page.getByText(/Algebra Basics|Biology of Cells|Cell diagram/)).toHaveCount(0);
});

const noOverflow = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

test('course pages show real data, and navigation follows the curriculum', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await logIn(page);
  const main = page.getByRole('main');
  const capture = async (name: string) => {
    await page.waitForLoadState('networkidle');
    await expect(page.getByRole('status')).toHaveCount(0);
    await page.screenshot({ path: `${shots}/edu-web-003-${name}-desktop.png`, fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    await noOverflow(page);
    await page.screenshot({ path: `${shots}/edu-web-003-${name}-mobile.png`, fullPage: true });
    await page.setViewportSize({ width: 1440, height: 900 });
  };

  await page.goto('/student/courses');
  await expect(main.getByRole('listitem')).toHaveCount(2);
  await expect(main.getByRole('listitem').first()).toContainText('Biology of Cells'); // the course opened last
  await expect(main.getByRole('button', { name: 'Completed (1)' })).toBeVisible();
  await page.getByLabel('Search courses').fill('mathematics');
  await expect(main.getByRole('listitem')).toHaveCount(1);
  await page.getByLabel('Search courses').fill('');
  await capture('courses');

  await page.goto(`/student/courses/${ids.biology}`);
  await expect(main.getByText('1 of 18 required lessons completed')).toBeVisible();
  await expect(main.getByRole('heading', { name: 'Module two' })).toBeVisible();
  await expect(main.getByText('Cell diagram')).toBeVisible();
  await capture('course-details');

  await page.goto(`/student/courses/${ids.algebra}/curriculum`);
  await expect(main.getByRole('link', { name: /Algebra Basics lesson 1/ })).toContainText('2 resources');
  await capture('curriculum');

  await page.goto(`/student/courses/${ids.algebra}/materials`);
  await expect(main.getByText('PDF · 240 KB · Algebra Basics lesson 1')).toBeVisible();
  await expect(main.getByText(/TUTOR-ONLY|UNSCANNED/)).toHaveCount(0);
  await capture('materials');

  // The real API issues the link; the destinations are stubbed, as no file storage exists.
  await page.context().route(/example\.com|storage\.private\.edu-platform\.internal/, (route) => route.fulfill({ contentType: 'text/plain', body: 'file' }));
  for (const [title, url] of [['Variables explained', /^https:\/\/example\.com\/variables$/], ['Algebra worksheet', /\/download\/.+expires=\d+&sig=[0-9a-f]+$/]] as const) {
    const popup = page.waitForEvent('popup');
    await page.getByRole('button', { name: `Open ${title}` }).click();
    const tab = await popup;
    await expect(tab).toHaveURL(url);
    await tab.close();
  }

  // Lesson 12 is the last of module one; next crosses into module two.
  await page.goto(`/student/learning/${ids.bioLesson12}`);
  await main.getByRole('link', { name: 'Next lesson →' }).click();
  await expect(page).toHaveURL(`/student/learning/${ids.bioLesson13}`);
  await expect(main.getByRole('navigation', { name: 'Breadcrumb' })).toContainText('Module two');
  await capture('lesson');

  // Continue resumes the lesson opened last.
  await page.goto(`/student/courses/${ids.biology}`);
  await page.getByRole('button', { name: 'Continue Learning' }).click();
  await expect(page).toHaveURL(`/student/learning/${ids.bioLesson13}`);
});

// Needs the submissions step, which removes the broken assignment_submissions foreign key from the
// disposable database. Without that the API answers 500 to every save.
test('assignments: list, submit a written answer, history and released marks', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await logIn(page);
  const main = page.getByRole('main');
  const capture = async (name: string) => {
    await page.waitForLoadState('networkidle');
    await page.screenshot({ path: `${shots}/edu-web-004-${name}-desktop.png`, fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    await noOverflow(page);
    await page.screenshot({ path: `${shots}/edu-web-004-${name}-mobile.png`, fullPage: true });
    await page.setViewportSize({ width: 1440, height: 900 });
  };

  await page.goto('/student/assignments');
  const cards = main.getByRole('listitem');
  await expect(cards).toHaveCount(5);
  for (const name of ['Pending (3)', 'Submitted (1)', 'Evaluated (1)', 'Overdue (1)']) await expect(main.getByRole('button', { name })).toBeVisible();
  await expect(cards.filter({ hasText: 'Warm-up quiz' })).toContainText('8 / 10');
  await expect(cards.filter({ hasText: 'Cell diagram' })).toContainText('Overdue');
  await page.getByLabel('Search assignments').fill('mathematics');
  await expect(cards).toHaveCount(4);
  await page.getByLabel('Search assignments').fill('');
  await expect(page.getByText(/PRIVATE-B|EVALUATOR-PRIVATE-NOTE/)).toHaveCount(0);
  await capture('assignments');

  await page.getByRole('link', { name: 'View Linear equations' }).click();
  await expect(main.getByText('Answer in your own words.')).toBeVisible();
  await expect(main.getByText('3 of 3')).toBeVisible();
  await capture('details');

  await main.getByRole('link', { name: 'Submit Assignment' }).click();
  await page.getByLabel('Written answer').fill('Subtract three from both sides, then halve: x = 4.');
  // The real upload endpoint fails on the current schema; the page has to say so and keep the answer.
  await page.getByLabel('Files', { exact: true }).setInputFiles({ name: 'working.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 test') });
  await expect(main.getByRole('alert').filter({ hasText: 'Upload failed' })).toBeVisible({ timeout: 15_000 });
  await capture('submit');
  await page.getByRole('button', { name: 'Remove working.pdf' }).click();
  await page.getByRole('button', { name: 'Review and submit' }).click();
  await capture('confirm');
  const submitted = page.waitForResponse((r) => /\/assignments\/submissions\/[^/]+\/submit$/.test(r.url()));
  await page.getByRole('button', { name: 'Confirm submission' }).click();
  const attemptId: string = (await (await submitted).json()).data.id;
  await expect(page.getByText('Submission received')).toBeVisible();
  await expect(main.getByText(attemptId, { exact: true })).toBeVisible();
  await capture('submitted');

  // The seeded assignment allows resubmission, so the next visit offers a second attempt.
  await page.goto(page.url());
  await expect(main.getByText('Attempt 2 of 3')).toBeVisible();

  await page.goto('/student/submissions');
  await expect(main.getByRole('listitem')).toHaveCount(3);
  await expect(main.getByRole('listitem').first()).toContainText('Linear equations');
  await capture('history');
  await main.getByRole('link', { name: /Warm-up quiz/ }).click();
  await expect(main.getByText('8 / 10')).toBeVisible();
  await expect(main.getByText('80%')).toBeVisible();
  await expect(page.getByText('EVALUATOR-PRIVATE-NOTE')).toHaveCount(0);
  await capture('feedback');
  const evaluated = page.url();

  await page.goto(`/student/assignments/${ids.assignmentLate}/submit`);
  await expect(main.getByRole('alert')).toContainText('late submissions are not accepted');

  await page.getByRole('button', { name: 'Account menu' }).click();
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page).toHaveURL(/\/login/);
  await logIn(page, 'student2@example.test');
  for (const path of [evaluated, `/student/submissions/${attemptId}`]) {
    await page.goto(path);
    await expect(page.getByRole('heading', { name: 'You don’t have access to this submission' })).toBeVisible();
    await expect(page.getByText(/Warm-up|Linear equations|x = 4/)).toHaveCount(0);
  }
  await page.goto('/student/submissions');
  await expect(page.getByText('You have not submitted anything yet')).toBeVisible();
});
