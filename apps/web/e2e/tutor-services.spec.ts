import { expect, test, type Page } from '@playwright/test';

// EDU-WEB-026. The API is mocked: these tests cover what /tutor/courses shows for each answer it can get.
type Reply = { status?: number; data?: unknown; message?: string; delay?: number };
type Hit = { method: string; path: string; body: any };

const profile = (verificationStatus: string) => ({
  profile: { id: 'tp1', verificationStatus, profileStatus: 'PUBLISHED' },
  categories: [], qualifications: [], experiences: [], expertise: [], languages: [], documents: [], completion: { percentage: 80, missingItems: [] },
});
const EXPERTISE = { id: 'e1', educationPathwayId: 'pw1', subjectId: 'sub1', courseId: 'c1', educationLevelId: null };
const SERVICE = {
  id: 's1', serviceTitle: 'One-to-one algebra', serviceDescription: null, serviceType: 'ONE_TO_ONE', teachingFormat: 'LIVE_ONLINE',
  academicPathwayId: 'pw1', subjectId: 'sub1', courseId: 'c1', educationLevelId: null, serviceStatus: 'ACTIVE', publicationStatus: 'APPROVED',
  activePricing: { pricingModel: 'PER_SESSION', amountMinor: 50000, currencyCode: 'INR' },
};

const DATA: Record<string, unknown> = {
  '/users/me/profile': { profile: { firstName: 'Meera', lastName: 'Nair' } },
  '/students/me/notifications': { unreadCount: 0, notifications: [] },
  '/tutors/me/profile': profile('APPROVED'),
  '/tutors/me/services': { services: [SERVICE] },
  '/tutors/me/expertise': { expertise: [EXPERTISE] },
  '/tutors/me/availability': { rules: [{ ruleStatus: 'ACTIVE', timezone: 'Asia/Kolkata', effectiveUntil: null, windows: [{}, {}] }] },
  '/academic/subjects': { items: [{ id: 'sub1', name: 'Mathematics' }] },
  '/academic/pathways': { items: [{ id: 'pw1', pathwayName: 'School' }] },
  '/academic/levels': { items: [] },
  '/tutors/me/courses': [{ courseId: 'c1', title: 'Algebra Basics', status: 'PUBLISHED', updatedAt: '2026-06-02T10:00:00Z', enrolledCount: 1, lessonCount: 8, estimatedDurationHours: 6 }],
  '/tutors/me/students': [{ studentId: 'st1', name: 'Ravi Kumar', courseId: 'c1', courseTitle: 'Algebra Basics', enrolledAt: '2026-05-01T10:00:00Z', completedLessons: 2, totalLessons: 8, completionStatus: 'IN_PROGRESS' }],
  '/courses/c1': { id: 'c1', courseName: 'Algebra Basics', shortDescription: null, subjectName: 'Mathematics', educationLevelName: 'Level 7', difficultyLevel: 'BEGINNER', status: 'PUBLISHED' },
  '/analytics/tutors/me/course-learners': { courses: [{ courseId: 'c1', learnerCount: 1, studentIds: [] }] },
  '/analytics/tutors/me/courses/c1': { courseId: 'c1', learnerCount: 1, learners: [] },
  '/tutors/me/classes': { items: [], total: 0, page: 1, limit: 20 },
  '/tutors/me/classes/summary': { today: 0, upcoming: 0, completed: 0, cancelled: 0, review: 0, scheduled: 0, total: 3, next: null, recentCompleted: [] },
};

async function open(page: Page, over: Record<string, Reply> = {}) {
  const hits: Hit[] = [];
  await page.addInitScript(() => localStorage.setItem('edu.session', '1'));
  await page.route('**/api/v1/**', async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname.replace('/api/v1', '');
    hits.push({ method: req.method(), path, body: req.postData() ? JSON.parse(req.postData()!) : undefined });
    let reply: Reply = over[`${req.method()} ${path}`] ?? over[path] ?? (path in DATA ? { data: DATA[path] } : { status: 404, message: 'Not mocked' });
    if (path === '/identity/refresh') reply = { data: { accessToken: 't', expiresInSeconds: 900, user: { id: 'u1', email: 'x@example.test', mobileNumber: null, accountStatus: 'ACTIVE', roles: ['TUTOR'] } } };
    if (reply.delay) await new Promise((r) => setTimeout(r, reply.delay));
    const status = reply.status ?? 200;
    await route.fulfill({ status, json: status < 400 ? { data: reply.data, meta: {}, error: null } : { data: null, error: { code: 'X', message: reply.message ?? 'Failed' } } });
  });
  await page.goto('/tutor/courses');
  return hits;
}
const main = (page: Page) => page.getByRole('main');
const services = (page: Page) => main(page).getByRole('list', { name: 'Your teaching services' });
const card = (page: Page, label: string) => main(page).getByText(label, { exact: true }).locator('xpath=ancestor::div[contains(@class,"rounded-2xl")][1]');
const NONE = /No teaching services configured/;

test('configured: services, courses and figures come from the records', async ({ page }) => {
  await open(page);
  const service = services(page).getByRole('listitem');
  await expect(service).toContainText('One-to-one algebra');
  await expect(service).toContainText('Live');
  await expect(service).toContainText('One-to-one · Live online · Mathematics · School · Algebra Basics');
  await expect(service).toContainText('₹500.00 per session');
  await expect(main(page)).toContainText('configured (1, 1 live)');
  await expect(main(page)).toContainText('2 weekly time windows (Asia/Kolkata)');
  const course = main(page).getByRole('list', { name: 'Your courses' }).getByRole('listitem');
  await expect(course).toContainText('Lessons: 8');
  await expect(course).toContainText('Duration: 6 hours');
  await expect(course).toContainText('Average progress: 25%');
  for (const [label, value] of [['Total courses', '1'], ['Published', '1'], ['Draft', '0'], ['Enrolled students', '1'], ['Total classes', '3'], ['Average progress', '25%']]) {
    await expect(card(page, label)).toContainText(value);
  }
  await expect(main(page).getByText(NONE)).toHaveCount(0);
});

test('loading is not shown as "none configured"', async ({ page }) => {
  await open(page, { '/tutors/me/services': { data: { services: [] }, delay: 2500 } });
  await expect(main(page).getByRole('status').first()).toBeVisible();
  await expect(main(page).getByText(NONE)).toHaveCount(0);
  await expect(main(page).getByText('No teaching services configured yet')).toBeVisible();
});

test('a tutor with courses but no services gets an actionable empty state', async ({ page }) => {
  await open(page, { '/tutors/me/services': { data: { services: [] } } });
  await expect(main(page).getByText('No teaching services configured yet')).toBeVisible();
  await expect(main(page)).toContainText('Teaching services: not configured');
  await expect(main(page).getByRole('button', { name: 'Add teaching service' })).toBeVisible();
  await expect(main(page).getByRole('list', { name: 'Your courses' })).toContainText('Algebra Basics');
});

test('services without courses are still shown', async ({ page }) => {
  await open(page, { '/tutors/me/courses': { data: [] }, '/tutors/me/students': { data: [] } });
  await expect(services(page)).toContainText('One-to-one algebra');
  await expect(main(page)).toContainText('Create your first course');
});

for (const [name, reply] of [
  ['an API error', { status: 403, message: 'Services unavailable.' }],
  ['a response of the wrong shape', { data: { items: [] } }],
  ['a missing tutor profile', { status: 404, message: 'Tutor profile not found' }],
] as const) {
  test(`${name} shows an error with Retry, never "none configured"`, async ({ page }) => {
    await open(page, { '/tutors/me/services': reply });
    await expect(main(page)).toContainText('Teaching services could not be loaded', { timeout: 15_000 });
    await expect(main(page)).toContainText('Teaching services: could not be checked');
    await expect(main(page).getByRole('button', { name: /retry|try again/i }).first()).toBeVisible();
    await expect(main(page).getByText(NONE)).toHaveCount(0);
  });
}

test('an incomplete profile says what is missing and offers no add button', async ({ page }) => {
  await open(page, { '/tutors/me/profile': { data: profile('DRAFT') }, '/tutors/me/services': { data: { services: [] } }, '/tutors/me/expertise': { data: { expertise: [] } } });
  const note = main(page).getByRole('note');
  await expect(note).toContainText('has not been approved yet');
  await expect(note).toContainText('No subject is recorded');
  await expect(main(page).getByRole('button', { name: 'Add teaching service' })).toHaveCount(0);
});

test('adding a service sends the subject and pathway of the chosen expertise', async ({ page }) => {
  const hits = await open(page, { '/tutors/me/services': { data: { services: [] } }, 'POST /tutors/me/services': { status: 201, data: {} } });
  await main(page).getByRole('button', { name: 'Add teaching service' }).click();
  const form = main(page).getByRole('form', { name: 'Add teaching service' });
  await form.getByLabel('Service title').fill('Doubt clearing');
  await form.getByLabel('Service type').selectOption('DOUBT_SOLVING');
  await form.getByLabel('Subject you teach').selectOption({ label: 'Mathematics · School' });
  await form.getByRole('button', { name: 'Save draft' }).click();
  await expect(main(page).getByText(/Service saved as a draft/)).toBeVisible();
  expect(hits.find((h) => h.method === 'POST' && h.path === '/tutors/me/services')!.body).toEqual({
    serviceTitle: 'Doubt clearing', serviceType: 'DOUBT_SOLVING', teachingFormat: 'LIVE_ONLINE', academicPathwayId: 'pw1', subjectId: 'sub1',
  });
});

test('a draft needs a price before it can be submitted, and a refusal is shown', async ({ page }) => {
  const draft = { ...SERVICE, publicationStatus: 'DRAFT', serviceStatus: 'DRAFT', activePricing: null };
  const hits = await open(page, { '/tutors/me/services': { data: { services: [draft] } }, 'POST /tutors/me/services/s1/pricing': { status: 400, message: 'Unsupported currencyCode' } });
  await expect(services(page).getByRole('button', { name: 'Submit for approval' })).toBeDisabled();
  await services(page).getByRole('button', { name: 'Set price' }).click();
  const form = services(page).getByRole('form', { name: 'Price' });
  await form.getByLabel('Amount').fill('499.50');
  await form.getByRole('button', { name: 'Save price' }).click();
  await expect(main(page)).toContainText('Unsupported currencyCode');
  expect(hits.find((h) => h.path === '/tutors/me/services/s1/pricing')!.body).toEqual({ pricingModel: 'PER_SESSION', amountMinor: 49950, currencyCode: 'INR' });
});

test('courses switch between grid and list', async ({ page }) => {
  await open(page);
  const list = main(page).getByRole('list', { name: 'Your courses' });
  await expect(list).toHaveClass(/lg:grid-cols-2/);
  await main(page).getByRole('button', { name: 'List', exact: true }).click();
  await expect(list).not.toHaveClass(/lg:grid-cols-2/);
  await expect(list.getByRole('link', { name: /Manage Content/})).toHaveAttribute('href', '/tutor/courses/c1/curriculum');
});

test('the page fits a 390px screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  await expect(services(page)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});
