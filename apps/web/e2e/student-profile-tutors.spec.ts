import { expect, test, type Page } from '@playwright/test';

type Reply = { status?: number; data?: unknown; message?: string; code?: string };

const PROFILE = {
  userId: 'u1',
  email: 'aarav@example.test',
  mobileNumber: null,
  emailVerified: true,
  mobileVerified: false,
  commonProfile: {
    firstName: 'Aarav',
    middleName: null,
    lastName: 'Sharma',
    displayName: 'Aarav Sharma',
    dateOfBirth: null,
    gender: null,
    profilePhotoId: null,
    countryCode: 'IN',
    state: null,
    city: 'Delhi',
    preferredLanguage: 'en',
    timezone: 'Asia/Kolkata',
  },
  studentProfile: {
    studentCode: 'STU-1001',
    institutionId: null,
    academicStatus: 'ACTIVE',
    onboardingStatus: 'COMPLETED',
    profileCompletionPercentage: 80,
  },
};

const TUTOR_A = {
  tutorId: 't1',
  displayName: 'Tutor A',
  headline: 'CBSE Mathematics & Biology',
  isVerified: true,
  publicSlug: 'tutor-a',
  subjects: ['Mathematics', 'Biology'],
  courses: [
    {
      courseId: 'c1',
      courseTitle: 'Mathematics – Class 10',
      subjectName: 'Mathematics',
      educationLevelName: 'Class 10',
      institutionId: null,
      enrolmentStatus: 'ACTIVE',
      associationStatus: 'ACTIVE',
      associatedAt: '2026-12-01T00:00:00.000Z',
    },
    {
      courseId: 'c2',
      courseTitle: 'Biology – Class 10',
      subjectName: 'Biology',
      educationLevelName: 'Class 10',
      institutionId: null,
      enrolmentStatus: 'ACTIVE',
      associationStatus: 'ACTIVE',
      associatedAt: '2026-12-05T00:00:00.000Z',
    },
  ],
  associationStatus: 'ACTIVE',
  associatedAt: '2026-12-01T00:00:00.000Z',
};

const TUTOR_B = {
  tutorId: 't2',
  displayName: 'Tutor B',
  headline: 'Physics Teacher',
  isVerified: false,
  publicSlug: null,
  subjects: ['Physics'],
  courses: [
    {
      courseId: 'c3',
      courseTitle: 'Physics – Class 10',
      subjectName: 'Physics',
      educationLevelName: 'Class 10',
      institutionId: null,
      enrolmentStatus: 'ACTIVE',
      associationStatus: 'ACTIVE',
      associatedAt: '2026-12-10T00:00:00.000Z',
    },
  ],
  associationStatus: 'ACTIVE',
  associatedAt: '2026-12-10T00:00:00.000Z',
};

async function mockProfileApi(page: Page, tutorsReply: Reply | (() => Reply)) {
  const calls: string[] = [];
  await page.addInitScript(() => localStorage.setItem('edu.session', '1'));
  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace('/api/v1', '');
    calls.push(path);
    const replies: Record<string, Reply> = {
      '/identity/refresh': { data: { accessToken: 't', expiresInSeconds: 900, user: { id: 'u1', email: 'aarav@example.test', mobileNumber: null, accountStatus: 'ACTIVE', roles: ['STUDENT'] } } },
      '/users/me/profile': { data: { profile: PROFILE.commonProfile } },
      '/students/me/profile': { data: PROFILE },
      '/students/me/academic-contexts': { data: [{ enrolmentId: 'e1', pathwayName: 'CBSE', pathwayType: 'SCHOOL', educationLevelName: 'Class 10', academicYearId: null, institutionId: null, status: 'ACTIVE' }] },
      '/students/me/notifications/unread-count': { data: { unreadCount: 0 } },
      '/learning/courses': { data: [] },
      '/students/me/tutors': typeof tutorsReply === 'function' ? tutorsReply() : tutorsReply,
    };
    const reply = replies[path] ?? { status: 404, message: 'Not mocked' };
    const status = reply.status ?? 200;
    await route.fulfill({
      status,
      json: status < 400 ? { data: reply.data, meta: { requestId: 'r1' }, error: null } : { data: null, meta: { requestId: 'r1' }, error: { code: reply.code ?? 'ERR', message: reply.message ?? 'Error' } },
    });
  });
  return calls;
}

const myTutorsCard = (page: Page) => page.locator('section', { has: page.getByRole('heading', { name: 'My Tutors', exact: true }) });

test('displays multiple tutors without duplicating a tutor who teaches two courses', async ({ page }) => {
  const calls = await mockProfileApi(page, { data: [TUTOR_A, TUTOR_B] });
  await page.goto('/student/profile');

  const section = myTutorsCard(page);
  await expect(section.locator('article')).toHaveCount(2);
  await expect(section).toContainText('Tutor A');
  await expect(section).toContainText('Verified Tutor');
  await expect(section).toContainText('Mathematics – Class 10');
  await expect(section).toContainText('Biology – Class 10');
  await expect(section.getByRole('link', { name: /View Tutor Profile/ })).toHaveAttribute('href', '/tutors/tutor-a');

  await expect(section).toContainText('Tutor B');
  await expect(section).toContainText('Physics – Class 10');
  // Tutor B has no published publicSlug, so no broken profile button is rendered
  await expect(section.getByRole('link', { name: /View Tutor Profile/ })).toHaveCount(1);
  // No studentId in API URL
  expect(calls.every((p) => !/studentId|student_id/i.test(p))).toBe(true);
});

test('shows friendly empty state when student has no assigned tutor', async ({ page }) => {
  await mockProfileApi(page, { data: [] });
  await page.goto('/student/profile');
  await expect(myTutorsCard(page)).toContainText("You don't have an assigned tutor yet.");
});

test('keeps rest of Student Profile usable when My Tutors fails and allows retry', async ({ page }) => {
  let fail = true;
  await mockProfileApi(page, () => (fail ? { status: 503, code: 'DATABASE_UNAVAILABLE' } : { data: [TUTOR_A] }));
  await page.goto('/student/profile');

  await expect(page.getByRole('heading', { name: 'Aarav Sharma' })).toBeVisible();
  const section = myTutorsCard(page);
  await expect(section.getByRole('alert')).toContainText("We're having a little trouble loading this information", { timeout: 15_000 });

  fail = false;
  await section.getByRole('button', { name: 'Try again' }).click();
  await expect(section).toContainText('Tutor A');
});

test('fits 360px mobile without horizontal overflow', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await mockProfileApi(page, { data: [TUTOR_A, TUTOR_B] });
  await page.goto('/student/profile');
  await expect(myTutorsCard(page)).toContainText('Tutor A');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
