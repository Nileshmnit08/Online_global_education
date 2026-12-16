import { expect, test, type Page } from '@playwright/test';

const EVIDENCE = '../../docs/evidence/EDU-COURSE-002';

async function setupTutorAuth(page: Page, options?: { hasExpertise?: boolean }) {
  const hasExpertise = options?.hasExpertise ?? true;
  const savedCourses: unknown[] = [];
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => localStorage.setItem('edu.session', '1'));

  await page.route('**/api/v1/**', (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname.replace('/api/v1', '');
    if (path === '/identity/refresh') {
      return route.fulfill({
        json: {
          data: {
            accessToken: 'test-token',
            expiresInSeconds: 900,
            user: { id: 'tutor-1', email: 'tutor@example.test', roles: ['TUTOR'], fullName: 'Kirti Sharma' },
          },
          meta: {},
          error: null,
        },
      });
    }
    if (path === '/users/me/profile') {
      return route.fulfill({ json: { data: { profile: { preferredLanguage: null } }, meta: {}, error: null } });
    }
    if (path === '/tutors/me/courses/options') {
      return route.fulfill({
        json: {
          data: {
            hasProfile: true,
            hasExpertise,
            expertise: hasExpertise
              ? [
                  {
                    id: 'exp-1',
                    subjectId: 'sub-math',
                    subjectName: 'Mathematics',
                    educationLevelId: 'lvl-10',
                    educationLevelName: 'Grade 10',
                    experienceYears: 6,
                    expertiseDescription: 'IGCSE & A-Level Mathematics',
                  },
                ]
              : [],
            educationLevels: [{ id: 'lvl-10', name: 'Grade 10' }],
            languages: ['en', 'hi'],
          },
          meta: {},
          error: null,
        },
      });
    }
    if (path === '/tutors/me/courses' && req.method() === 'POST') {
      const body = req.postDataJSON() as { title: string };
      const created = {
        courseId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        versionId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
        title: body.title,
        status: 'DRAFT',
      };
      savedCourses.push(created);
      return route.fulfill({ json: { data: created, meta: {}, error: null } });
    }
    if (path.endsWith('/submit') && req.method() === 'POST') {
      return route.fulfill({
        json: {
          data: {
            submitted: true,
            courseId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
            versionId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
            reviewId: 'rev-1',
            status: 'IN_REVIEW',
          },
          meta: {},
          error: null,
        },
      });
    }
    if (path === '/tutors/me/courses') {
      return route.fulfill({ json: { data: savedCourses, meta: {}, error: null } });
    }
    if (path === '/tutors/me/classes/summary') {
      return route.fulfill({ json: { data: { today: 0, upcoming: 0, completed: 0, cancelled: 0, review: 0, scheduled: 0, total: 0, next: null, recentCompleted: [] }, meta: {}, error: null } });
    }
    if (path === '/tutors/me/profile') {
      return route.fulfill({ json: { data: { profile: { headline: 'Mathematics Tutor', verificationStatus: 'VERIFIED' }, categories: [] }, meta: {}, error: null } });
    }
    if (path === '/tutors/me/dashboard/summary') {
      return route.fulfill({ json: { data: { students: { total: 0 }, assignments: { total: 0 }, submissions: { total: 0, pendingEvaluation: 0, byStatus: {} }, pendingEvaluations: [], recentActivity: [], recentEnrolments: [] }, meta: {}, error: null } });
    }
    if (path === '/analytics/tutors/me/students' || path === '/assignments' || path === '/tutors/me/assignments/submissions' || path === '/tutors/me/students') {
      return route.fulfill({ json: { data: [], meta: {}, error: null } });
    }
    return route.fulfill({ json: { data: { items: [], unreadCount: 0, notifications: [] }, meta: {}, error: null } });
  });

  return { errors };
}

test('tutor dashboard shows Create New Course CTA and empty state, and opens builder', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const { errors } = await setupTutorAuth(page);
  await page.goto('/tutor/dashboard');

  const main = page.getByRole('main');
  await expect(main.getByRole('link', { name: 'Create New Course' })).toBeVisible();
  await expect(main.getByText('Start sharing your expertise with students.')).toBeVisible();
  await expect(main.getByRole('link', { name: 'Create Your First Course' })).toBeVisible();
  await page.screenshot({ path: `${EVIDENCE}/tutor-dashboard-create-course.png`, fullPage: true });

  await main.getByRole('link', { name: 'Create New Course' }).click();
  await expect(page).toHaveURL('/tutor/courses/new');
  await expect(main.getByRole('heading', { name: 'Create New Course', level: 1 })).toBeVisible();
  await expect(main.getByText('Mathematics')).toBeVisible();
  await page.screenshot({ path: `${EVIDENCE}/expertise-selection.png`, fullPage: true });
  expect(errors).toEqual([]);
});

test('tutor with missing expertise sees profile completion prompt', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await setupTutorAuth(page, { hasExpertise: false });
  await page.goto('/tutor/courses/new');
  const main = page.getByRole('main');
  await expect(main.getByText('Add your teaching expertise first')).toBeVisible();
  await expect(main.getByRole('link', { name: 'Update Teaching Expertise' })).toHaveAttribute('href', '/tutor/profile/edit');
  await page.screenshot({ path: `${EVIDENCE}/missing-expertise.png`, fullPage: true });
});

test('tutor creates draft course under expertise, builds curriculum, saves draft, and submits for approval', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const { errors } = await setupTutorAuth(page);
  await page.goto('/tutor/courses/new');
  const main = page.getByRole('main');

  // Step 1 -> Step 2
  await main.getByRole('button', { name: 'Next Step' }).click();
  await main.getByLabel('Course title *').fill('IGCSE Algebra Foundations');
  await main.getByLabel('Description (min 20 chars for submission)').fill('Comprehensive algebra fundamentals covering linear equations, quadratics, and graphing.');

  // Step 3 Outcomes
  await main.getByRole('button', { name: 'Next Step' }).click();
  await main.getByPlaceholder('Learning outcome 1').fill('Solve quadratic equations using factoring and formula');

  // Step 4 Curriculum
  await main.getByRole('button', { name: 'Next Step' }).click();
  await main.getByRole('button', { name: 'Add Lesson' }).click();
  await page.screenshot({ path: `${EVIDENCE}/course-builder-curriculum.png`, fullPage: true });

  // Step 5 -> 6 -> 7 Preview, Save & Submit
  await main.getByRole('button', { name: 'Next Step' }).click();
  await main.getByRole('button', { name: 'Next Step' }).click();
  await main.getByRole('button', { name: 'Next Step' }).click();
  await expect(main.getByRole('heading', { name: 'IGCSE Algebra Foundations' })).toBeVisible();

  await main.getByRole('button', { name: 'Save Draft' }).click();
  await expect(main.getByText('Draft saved!')).toBeVisible();

  await main.getByRole('button', { name: 'Submit for Admin Approval' }).click();
  await expect(main.getByText('Course submitted for administrator approval.')).toBeVisible();
  await page.screenshot({ path: `${EVIDENCE}/course-preview-submit.png`, fullPage: true });
  expect(errors).toEqual([]);
});

test('unauthenticated user cannot access /tutor/courses/new', async ({ page }) => {
  await page.goto('/tutor/courses/new');
  await expect(page).toHaveURL(/\/login\?next=%2Ftutor%2Fcourses%2Fnew/);
});
