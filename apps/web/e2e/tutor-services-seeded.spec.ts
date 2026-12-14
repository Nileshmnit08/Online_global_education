import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

/**
 * EDU-WEB-026 against a real API on a disposable database: a tutor configures a teaching service on /tutor/courses,
 * an administrator approves it, and nobody else can reach it. Skipped unless E2E_SEED_IDS and E2E_SERVICES are set.
 */
const seed = process.env.E2E_SEED_IDS;
test.skip(!seed || !process.env.E2E_SERVICES, 'Set E2E_SEED_IDS, E2E_SERVICES and E2E_PASSWORD to run against a seeded disposable backend');
test.describe.configure({ mode: 'serial' });
const ids: Record<string, string> = seed ? JSON.parse(readFileSync(seed, 'utf8')) : {};
const shots = '../../docs/frontend/screenshots';

const tokens: Record<string, string> = {};
async function call(request: APIRequestContext, who: string | null, method: string, url: string, data?: unknown) {
  if (who && !tokens[who]) {
    const login = await request.post('/api/v1/identity/login', { data: { identifier: `${who}@example.test`, password: process.env.E2E_PASSWORD } });
    expect(login.ok(), `${who} signs in`).toBeTruthy();
    tokens[who] = (await login.json()).data.accessToken;
  }
  const res = await request.fetch(`/api/v1${url}`, { method, data, headers: who ? { Authorization: `Bearer ${tokens[who]}` } : {} });
  return { status: res.status(), data: (await res.json().catch(() => null))?.data };
}

const main = (page: Page) => page.getByRole('main');
const ready = async (page: Page, url?: string) => {
  if (url) await page.goto(url);
  await page.waitForLoadState('networkidle');
  await expect(page.getByRole('status').filter({ hasText: /^Loading/ })).toHaveCount(0, { timeout: 20000 });
};
const shoot = async (page: Page, name: string) => {
  await ready(page);
  await page.screenshot({ path: `${shots}/edu-web-026-${name}-desktop.png`, fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${name} overflows`).toBeLessThanOrEqual(0);
  await page.screenshot({ path: `${shots}/edu-web-026-${name}-mobile.png`, fullPage: true });
  await page.setViewportSize({ width: 1440, height: 900 });
};
async function signIn(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/login');
  await page.getByLabel(/Email/).fill('tutor@example.test');
  await page.getByLabel('Password', { exact: true }).fill(process.env.E2E_PASSWORD ?? '');
  await page.getByRole('button', { name: /Log In|Sign In/i }).click();
  await expect(page).toHaveURL(/\/tutor\/dashboard/);
  await ready(page);
}
let serviceId = '';

test('the tutor adds a service and a price on the courses page and submits it', async ({ page }) => {
  await signIn(page);
  await ready(page, '/tutor/courses');
  await expect(main(page).getByText('No teaching services configured yet')).toBeVisible();
  await expect(main(page).getByRole('list', { name: 'Your courses' })).toContainText('Algebra Basics');
  await shoot(page, 'tutor-courses-empty');

  await main(page).getByRole('button', { name: 'Add teaching service' }).click();
  const form = main(page).getByRole('form', { name: 'Add teaching service' });
  await form.getByLabel('Service title').fill('One-to-one algebra');
  await form.getByLabel('Subject you teach').selectOption({ index: 1 });
  await form.getByLabel('Linked course (optional)').selectOption({ label: 'Algebra Basics' });
  await form.getByRole('button', { name: 'Save draft' }).click();
  await expect(main(page).getByText(/Service saved as a draft/)).toBeVisible();

  const list = main(page).getByRole('list', { name: 'Your teaching services' });
  await expect(list.getByRole('button', { name: 'Submit for approval' })).toBeDisabled();
  await list.getByRole('button', { name: 'Set price' }).click();
  await list.getByRole('form', { name: 'Price' }).getByLabel('Amount').fill('500');
  await list.getByRole('form', { name: 'Price' }).getByRole('button', { name: 'Save price' }).click();
  await expect(list).toContainText('₹500.00 per session');
  await list.getByRole('button', { name: 'Submit for approval' }).click();
  await expect(list).toContainText('Waiting for approval');
});

test('only an administrator approves it, and only its tutor can reach it', async ({ request }) => {
  const mine = await call(request, 'tutor', 'GET', '/tutors/me/services');
  serviceId = mine.data.services[0].id;

  expect((await call(request, null, 'GET', '/tutors/me/services')).status).toBe(401);
  expect((await call(request, 'student', 'GET', '/tutors/me/services')).status).toBe(403);
  expect((await call(request, 'tutor', 'POST', `/admin/tutor-services/${serviceId}/approve`, {})).status).toBe(403);
  const other = await call(request, 'tutor2', 'GET', '/tutors/me/services');
  expect(JSON.stringify(other.data ?? {})).not.toContain('One-to-one algebra');
  for (const [method, url] of [['GET', ''], ['PUT', ''], ['POST', '/deactivate'], ['POST', '/activate'], ['GET', '/pricing']]) {
    expect((await call(request, 'tutor2', method, `/tutors/me/services/${serviceId}${url}`, method === 'PUT' ? { serviceTitle: 'x' } : undefined)).status, `${method} ${url}`).toBeGreaterThanOrEqual(403);
  }
  // A course the tutor does not teach cannot be linked, and a course cannot be claimed through expertise.
  const detail = await call(request, 'tutor', 'GET', `/tutors/me/services/${serviceId}`);
  const body = { serviceTitle: 'Borrowed', serviceType: 'ONE_TO_ONE', teachingFormat: 'LIVE_ONLINE', academicPathwayId: detail.data.service.academicPathwayId, subjectId: detail.data.service.subjectId };
  expect((await call(request, 'tutor', 'POST', '/tutors/me/services', { ...body, courseId: '00000000-0000-4000-8000-000000000000' })).status).toBe(403);
  expect((await call(request, 'tutor', 'POST', '/tutors/me/expertise', { educationPathwayId: body.academicPathwayId, subjectId: body.subjectId, courseId: ids.algebra })).status).toBe(403);

  expect((await call(request, 'admin', 'POST', `/admin/tutor-services/${serviceId}/approve`, {})).status).toBeLessThan(300);
});

test('the approved service is shown as live and can be paused and resumed', async ({ page }) => {
  await signIn(page);
  await ready(page, '/tutor/courses');
  const list = main(page).getByRole('list', { name: 'Your teaching services' });
  await expect(list).toContainText('Live');
  await expect(main(page)).toContainText('configured (1, 1 live)');
  await shoot(page, 'tutor-courses');
  await list.getByRole('button', { name: 'Deactivate' }).click();
  await list.getByRole('button', { name: 'Yes, deactivate' }).click();
  await expect(list).toContainText('Deactivated');
  await list.getByRole('button', { name: 'Activate' }).click();
  await expect(list).toContainText('Live');

  await ready(page, '/tutor/availability'); // availability still opens and reads its own data
  await expect(main(page).getByRole('heading', { level: 1 })).toBeVisible();
});