import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

/**
 * Certificates from rule to revocation against a real API, on a schema with migration 0031 applied. Skipped
 * unless E2E_CERT_IDS points to the seeded ids. Use a disposable database only.
 *
 * Expected data: "Algebra Certificate Course", published, with one required text lesson; student@ enrolled, with a
 * released pass in its examination "Algebra final"; admin@ is a SUPER_ADMIN.
 */
const seed = process.env.E2E_CERT_IDS;
test.skip(!seed, 'Set E2E_CERT_IDS and E2E_PASSWORD to run against a seeded disposable backend');
test.describe.configure({ mode: 'serial' });

const ids: { courseId: string; lessonId: string } = seed ? JSON.parse(readFileSync(seed, 'utf8')) : {};
const PASSWORD = process.env.E2E_PASSWORD ?? '';
const shots = '../../docs/frontend/screenshots';
const COURSE = 'Algebra Certificate Course';
let certificate: { id: string; certificateNumber: string };

async function capture(page: Page, name: string) {
  await page.waitForLoadState('networkidle');
  await page.screenshot({ path: `${shots}/edu-web-020-${name}-desktop.png`, fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: `${shots}/edu-web-020-${name}-mobile.png`, fullPage: true });
  await page.setViewportSize({ width: 1440, height: 900 });
}

async function logIn(page: Page, who: 'student' | 'admin') {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(who === 'admin' ? '/admin/login' : '/login');
  await page.getByLabel(who === 'admin' ? 'Email' : 'Email or Mobile').fill(`${who}@example.test`);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: who === 'admin' ? 'Sign in' : 'Log In' }).click();
  await expect(page).toHaveURL(new RegExp(`/${who}/dashboard`));
}

async function bearer(request: APIRequestContext, path: string, body: object) {
  const res = await request.post(`/api/v1/identity/${path}`, { data: body });
  expect(res.ok()).toBeTruthy();
  return { Authorization: `Bearer ${(await res.json()).data.accessToken}` };
}
const studentToken = (request: APIRequestContext) => bearer(request, 'login', { identifier: 'student@example.test', password: PASSWORD });

test('an administrator switches certificates on for a course', async ({ page }) => {
  await logIn(page, 'admin');
  await page.getByRole('navigation', { name: 'Admin navigation' }).getByRole('link', { name: 'Certificates' }).click();
  await page.locator('summary').filter({ hasText: COURSE }).click();
  const form = page.getByRole('form', { name: `Certificate rule for ${COURSE}` });
  await form.getByLabel('Award a certificate for this course').check();
  await expect(form.getByRole('button', { name: 'Save rule' })).toBeDisabled();
  await form.getByLabel('Algebra final').check();
  await form.getByRole('button', { name: 'Save rule' }).click();
  await expect(form.getByRole('status')).toHaveText('Saved.');
  await capture(page, 'admin-rules');
});

test('a student sees what is missing and cannot collect the certificate early', async ({ page, request }) => {
  await logIn(page, 'student');
  await page.goto('/student/certificates');
  const needed = page.getByRole('list', { name: `Requirements for ${COURSE}` });
  await expect(needed).toContainText('Still needed: Complete the required lessons (0 of 1)');
  await expect(needed).toContainText('Done: Pass the examination “Algebra final”');
  await expect(page.getByRole('button', { name: `Get certificate for ${COURSE}` })).toHaveCount(0);
  await capture(page, 'requirements');

  const refused = await request.post(`/api/v1/students/me/certificates/courses/${ids.courseId}`, { headers: await studentToken(request) });
  expect(refused.status()).toBe(403);
});

test('once the lesson is complete the student collects, views and downloads it', async ({ page, request }) => {
  const headers = await studentToken(request);
  expect((await request.post(`/api/v1/learning/lessons/${ids.lessonId}/start`, { headers, data: {} })).ok()).toBeTruthy();
  const done = await request.post(`/api/v1/learning/lessons/${ids.lessonId}/complete`, {
    headers,
    data: { eventId: `cert-e2e-${Date.now()}`, occurredAt: new Date().toISOString(), confirmedCompletion: true },
  });
  expect(done.ok(), await done.text()).toBeTruthy();

  await logIn(page, 'student');
  await page.goto('/student/certificates');
  await capture(page, 'ready-to-collect');
  await page.getByRole('button', { name: `Get certificate for ${COURSE}` }).click();
  await expect(page.getByRole('link', { name: `View certificate for ${COURSE}` })).toBeVisible();
  await expect(page.getByRole('main').getByText('Awarded to Demo Student')).toBeVisible();
  await capture(page, 'my-certificates');

  await page.getByRole('link', { name: `View certificate for ${COURSE}` }).click();
  await expect(page).toHaveURL(/\/student\/certificates\/[0-9a-f-]{36}$/);
  const main = page.getByRole('main');
  for (const text of ['Demo Student', COURSE, 'Online Global Education']) await expect(main.getByText(text, { exact: true })).toBeVisible();
  const number = (await main.getByText(/^OGE-[0-9A-F]{32}$/).textContent())!;
  certificate = { id: page.url().split('/').pop()!, certificateNumber: number };
  await capture(page, 'certificate-details');

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: `Download certificate for ${COURSE}` }).click(),
  ]);
  expect(download.suggestedFilename()).toBe(`certificate-${number}.pdf`);
  await download.saveAs(`test-results/edu-web-020-certificate.pdf`);
  const pdf = readFileSync((await download.path())!).toString('latin1');
  // pdfkit writes text as hex strings, split where it kerns.
  const text = [...pdf.matchAll(/\[(.*?)\] TJ/g)]
    .map(([, run]) => [...run.matchAll(/<([0-9a-f]+)>/g)].map(([, hex]) => Buffer.from(hex, 'hex').toString('latin1')).join(''))
    .join('\n');
  for (const expected of ['Demo Student', COURSE, 'Online Global Education', number, `/verify-certificate/${number}`]) expect(text).toContain(expected);

  await page.goto('/student/achievements');
  await expect(page.getByRole('main').getByRole('link', { name: 'Algebra final' })).toBeVisible();
  await capture(page, 'achievements');
});

test('anyone can verify it, and learns nothing beyond what is printed', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const [response] = await Promise.all([
    page.waitForResponse((r) => r.url().includes('/certificates/verify/')),
    page.goto(`/verify-certificate/${certificate.certificateNumber}`),
  ]);
  const body = JSON.stringify(await response.json());
  expect(body).not.toContain('@example.test');
  expect(body).not.toContain(certificate.id);
  expect(body).not.toContain(ids.courseId);
  await expect(page.getByRole('status')).toHaveText('Valid certificate');
  await capture(page, 'verification-valid');
});

test('another student cannot reach it, and only administrators reach the admin routes', async ({ page, request }) => {
  const other = await bearer(request, 'register', { email: `other-${Date.now()}@example.test`, password: PASSWORD, role: 'STUDENT' });
  for (const path of [`/api/v1/students/me/certificates/${certificate.id}`, `/api/v1/students/me/certificates/${certificate.id}/pdf`]) {
    expect((await request.get(path, { headers: other })).status()).toBe(404);
    expect((await request.get(path)).status()).toBe(401);
  }
  const list = await (await request.get('/api/v1/students/me/certificates', { headers: other })).json();
  expect(list.data.certificates).toEqual([]);

  const student = await studentToken(request);
  expect((await request.get('/api/v1/admin/certificates', { headers: student })).status()).toBe(403);
  expect((await request.get('/api/v1/admin/certificates/rules', { headers: student })).status()).toBe(403);
  const revoke = `/api/v1/admin/certificates/${certificate.id}/revoke`;
  expect((await request.post(revoke, { headers: student, data: { reason: 'not allowed' } })).status()).toBe(403);
  expect((await request.post(revoke, { data: { reason: 'not allowed' } })).status()).toBe(401);

  await logIn(page, 'student');
  await page.goto('/student/certificates/00000000-0000-4000-8000-000000000000');
  await expect(page.getByText('Certificate not found')).toBeVisible();
  await page.goto('/admin/certificates');
  await expect(page).toHaveURL(/\/student\/dashboard/);
});

test('an administrator revokes it, and it then shows as invalid everywhere', async ({ page, browser }) => {
  await logIn(page, 'admin');
  await page.goto('/admin/certificates');
  await page.getByLabel('Search by number, name, email or course').fill('student@example.test');
  await page.getByRole('button', { name: 'Search' }).click();
  await expect(page.getByText(certificate.certificateNumber)).toBeVisible();
  await page.getByLabel('Course', { exact: true }).selectOption({ label: COURSE });
  await expect(page.getByText(certificate.certificateNumber)).toBeVisible();
  await page.getByLabel('Course', { exact: true }).selectOption({ label: 'Biology of Cells' });
  await expect(page.getByText('No certificates found')).toBeVisible();
  await page.getByLabel('Course', { exact: true }).selectOption({ label: 'All courses' });
  await capture(page, 'admin-list');
  await page.getByRole('button', { name: `Revoke ${certificate.certificateNumber}` }).click();
  await page.getByLabel('Reason for revoking').fill('Issued during a test run');
  await page.getByRole('button', { name: 'Confirm revocation' }).click();
  await expect(page.getByRole('button', { name: `Revoke ${certificate.certificateNumber}` })).toHaveCount(0);
  await page.getByRole('button', { name: `Details of ${certificate.certificateNumber}` }).click();
  await expect(page.getByRole('list', { name: 'History' })).toContainText(/Revoked by Demo Admin on .+: Issued during a test run/);
  await capture(page, 'admin-revoked');

  const visitor = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await visitor.goto(`/verify-certificate/${certificate.certificateNumber}`);
  await expect(visitor.getByRole('status')).toHaveText('Invalid: this certificate has been revoked');
  await expect(visitor.getByText('Issued during a test run')).toHaveCount(0);
  await capture(visitor, 'verification-revoked');
  await visitor.close();

  const student = await browser.newPage();
  await logIn(student, 'student');
  await student.goto(`/student/certificates/${certificate.id}`);
  await expect(student.getByRole('main').getByRole('alert')).toContainText('no longer valid. Reason: Issued during a test run');
  await expect(student.getByRole('button', { name: /Download certificate/ })).toHaveCount(0);
  await capture(student, 'certificate-revoked');
  await student.close();
});
