import { expect, test, type Page } from '@playwright/test';

const EVIDENCE = '../../docs/evidence/EDU-ASSIGN-001';
const COURSE = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ok = (data: unknown) => ({ json: { data, meta: {}, error: null } });

async function setup(page: Page, opts: { expertise?: boolean; empty?: boolean } = {}) {
  const expertise = opts.expertise ?? true;
  const posted: { path: string; body: unknown }[] = [];
  await page.addInitScript(() => localStorage.setItem('edu.session', '1'));
  await page.route('**/api/v1/**', (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname.replace('/api/v1', '');
    if (path === '/identity/refresh') return route.fulfill(ok({ accessToken: 't', expiresInSeconds: 900, user: { id: 'tutor-1', email: 't@example.test', roles: ['TUTOR'], fullName: 'Kirti Sharma' } }));
    if (path === '/users/me/profile') return route.fulfill(ok({ profile: { preferredLanguage: null } }));
    if (path === '/tutors/me/assignments/options') {
      return route.fulfill(ok(expertise
        ? { hasProfile: true, hasExpertise: true, subjects: [{ id: 's-math', name: 'Mathematics' }, { id: 's-phy', name: 'Physics' }], courses: [{ id: COURSE, title: 'Class 10 Mathematics', subjectId: 's-math' }] }
        : { hasProfile: true, hasExpertise: false, subjects: [], courses: [] }));
    }
    if (path === '/tutors/me/assignments/overview') {
      const due = new Date(Date.now() + 5 * 864e5).toISOString();
      return route.fulfill(ok(opts.empty
        ? { totals: { totalAssignments: 0, pending: 0, submitted: 0, evaluated: 0, overdue: 0 }, items: [] }
        : {
            totals: { totalAssignments: 1, pending: 1, submitted: 1, evaluated: 1, overdue: 0 },
            items: [{ id: 'as-1', title: 'Algebra Chapter 2', status: 'PUBLISHED', courseTitle: 'Class 10 Mathematics', subjectId: 's-math', subjectName: 'Mathematics', assignedStudents: 3, counts: { PENDING: 1, IN_PROGRESS: 0, SUBMITTED: 1, RETURNED: 0, EVALUATED: 1, OVERDUE: 0 }, dueAt: due, createdAt: new Date().toISOString() }],
          }));
    }
    if (path === '/tutors/me/assignments/eligible-students') {
      return route.fulfill(ok({ items: [
        { studentId: 'u-rahul', name: 'Rahul', studentCode: 'STU-001', courses: [] },
        { studentId: 'u-amit', name: 'Amit', studentCode: 'STU-002', courses: [] },
      ] }));
    }
    if (path === '/assignments' && req.method() === 'POST') {
      posted.push({ path, body: req.postDataJSON() });
      return route.fulfill(ok({ id: 'as-new' }));
    }
    if (path.endsWith('/publish')) { posted.push({ path, body: null }); return route.fulfill(ok({ id: 'as-new', status: 'PUBLISHED' })); }
    if (path === '/assignments' || path === '/tutors/me/assignments/submissions') return route.fulfill(ok([]));
    return route.fulfill(ok({ items: [] }));
  });
  return posted;
}

test('dashboard shows real figures, expertise filters and create navigation', async ({ page }) => {
  await setup(page);
  await page.goto('/tutor/assignments');
  await expect(page.getByRole('link', { name: 'Algebra Chapter 2' })).toBeVisible();
  const stats = page.getByTestId('assignment-stats');
  await expect(stats).toContainText('Total Assignments');
  await expect(page.getByRole('button', { name: 'Physics' })).toBeVisible();
  await page.getByRole('button', { name: 'Physics' }).click();
  await expect(page.getByText('No assignments match these filters.')).toBeVisible();
  await page.getByRole('button', { name: 'All', exact: true }).click();
  await page.screenshot({ path: `${EVIDENCE}/01-tutor-dashboard.png`, fullPage: true });
  await page.getByRole('link', { name: 'Create Assignment' }).first().click();
  await expect(page).toHaveURL(/\/tutor\/assignments\/new/);
});

test('empty state', async ({ page }) => {
  await setup(page, { empty: true });
  await page.goto('/tutor/assignments');
  await expect(page.getByText('Share meaningful practice with your students.')).toBeVisible();
});

test('wizard blocks tutors without expertise', async ({ page }) => {
  await setup(page, { expertise: false });
  await page.goto('/tutor/assignments/new');
  await expect(page.getByTestId('no-expertise')).toBeVisible();
  await page.screenshot({ path: `${EVIDENCE}/02-no-expertise.png` });
});

test('wizard creates and publishes an assignment for two students', async ({ page }) => {
  const posted = await setup(page);
  await page.goto('/tutor/assignments/new');
  await page.getByLabel('Mathematics').check();
  await page.screenshot({ path: `${EVIDENCE}/03-subject-selection.png` });
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByLabel('Course').selectOption(COURSE);
  await page.screenshot({ path: `${EVIDENCE}/04-course-selection.png` });
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByLabel(/Rahul/).check();
  await page.getByLabel(/Amit/).check();
  await expect(page.getByText('2 selected')).toBeVisible();
  await page.screenshot({ path: `${EVIDENCE}/05-student-selection.png` });
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByLabel('Assignment title').fill('Algebra Chapter 2');
  await page.getByLabel(/Instructions and questions/).fill('1. Solve x^2 - 5x + 6 = 0');
  await page.screenshot({ path: `${EVIDENCE}/06-assignment-builder.png` });
  await page.getByRole('button', { name: 'Next' }).click();
  const due = new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10);
  await page.getByLabel('Due date').fill(due);
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByTestId('assignment-preview')).toContainText('Rahul, Amit');
  await expect(page.getByRole('button', { name: 'Assign Now' })).toBeDisabled();
  await page.screenshot({ path: `${EVIDENCE}/07-assignment-preview.png`, fullPage: true });
  await page.getByLabel(/I confirm/).check();
  await page.getByRole('button', { name: 'Assign Now' }).click();
  await expect(page.getByTestId('assignment-done')).toBeVisible();
  const create = posted.find((p) => p.path === '/assignments')!.body as { courseId: string; targets: { targetType: string; targetId: string }[] };
  expect(create.courseId).toBe(COURSE);
  expect(create.targets).toEqual([{ targetType: 'STUDENT', targetId: 'u-rahul' }, { targetType: 'STUDENT', targetId: 'u-amit' }]);
  expect(posted.some((p) => p.path.endsWith('/publish'))).toBe(true);
});

test('mobile layout', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setup(page);
  await page.goto('/tutor/assignments');
  await expect(page.getByRole('link', { name: 'Algebra Chapter 2' })).toBeVisible();
  await page.screenshot({ path: `${EVIDENCE}/08-mobile-dashboard.png`, fullPage: true });
  await page.goto('/tutor/assignments/new');
  await expect(page.getByLabel('Mathematics')).toBeVisible();
  await page.screenshot({ path: `${EVIDENCE}/09-mobile-wizard.png` });
});
