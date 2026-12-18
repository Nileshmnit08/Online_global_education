import { expect, test, type APIResponse, type Browser, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

/**
 * EDU-TUTOR-E2E-003: tutor attendance register, group-class Leave, report cards (tutor, student, parent) and the
 * Learn Mode route fixes (CR-01, CR-02), in a real browser against the REAL API and a throwaway PostgreSQL.
 * Skipped unless E2E_REAL_API=1 and E2E_TUTOR_SEED points at the seed for one run of
 * services/api/scripts/e2e/tutor-lifecycle.e2e.js. It creates a class and changes a register: never point it at a real database.
 */
test.skip(process.env.E2E_REAL_API !== '1' || !process.env.E2E_TUTOR_SEED, 'Needs E2E_REAL_API=1 and E2E_TUTOR_SEED');
test.describe.configure({ mode: 'serial' });

const seed = process.env.E2E_TUTOR_SEED ? JSON.parse(readFileSync(process.env.E2E_TUTOR_SEED, 'utf8')) : ({} as Record<string, string>);
const shots = '../../docs/evidence/EDU-TUTOR-E2E-003/browser';

// The API limits sign-ins per minute, so each person signs in once and keeps the session for every test.
const signedIn = new Map<string, Page>();
async function session(browser: Browser, email: string): Promise<Page> {
  const open = signedIn.get(email);
  if (open) return open;
  const context = await browser.newContext({ viewport: { width: 1366, height: 900 }, baseURL: 'http://localhost:3001', acceptDownloads: true });
  const page = await context.newPage();
  await page.goto('/login');
  await page.getByLabel('Email or Mobile').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(seed.password);
  await page.getByRole('button', { name: 'Log In' }).click();
  await page.waitForURL(/\/(tutor|admin|student|parent)\//);
  signedIn.set(email, page);
  return page;
}
test.afterAll(async () => { for (const p of signedIn.values()) await p.context().close(); });

/** A bearer token for API set-up only; every assertion below is made in the browser. */
const tokens = new Map<string, string>();
async function token(page: Page, email: string) {
  if (!tokens.has(email)) {
    const r = await page.request.post('/api/v1/identity/login', { data: { identifier: email, password: seed.password } });
    tokens.set(email, (await r.json()).data.accessToken as string);
  }
  return tokens.get(email)!;
}

test('tutor marks the register of an online group class: seat holders only, saved', async ({ browser }) => {
  const page = await session(browser, seed.tutor);
  await page.goto(`/tutor/classes/${seed.groupOnlineClass}`);
  const register = page.getByRole('form', { name: 'Attendance register' });
  await expect(register).toBeVisible();
  // Two seat holders, never the tutor.
  await expect(register.getByRole('group', { name: /^Attendance for / })).toHaveCount(2);
  const first = register.getByRole('group', { name: /^Attendance for / }).first();
  await first.getByLabel(/^Note for /).fill('Checked in the browser');
  await first.getByText('Late', { exact: true }).click();
  await page.screenshot({ path: `${shots}/01-tutor-register-online-group.png`, fullPage: true });
  await register.getByRole('button', { name: 'Save attendance' }).click();
  await expect(page.getByText(/Attendance saved for 2 students\./)).toBeVisible();
  await page.screenshot({ path: `${shots}/02-tutor-register-saved.png`, fullPage: true });
});

test('in-person class shows its venue on the register', async ({ browser }) => {
  const page = await session(browser, seed.tutor);
  await page.goto(`/tutor/classes/${seed.offlineClass}`);
  await expect(page.getByRole('heading', { name: 'Attendance register (in person)' })).toBeVisible();
  await expect(page.getByText(/^Venue: /)).toBeVisible();
  await page.screenshot({ path: `${shots}/03-tutor-register-offline.png`, fullPage: true });
});

test('a student leaves a group class from the class page, and the seat is freed', async ({ browser }) => {
  const page = await session(browser, seed.student4);
  // Set-up through the API: the tutor opens a future group class and the student takes a seat.
  const tutorToken = await token(page, seed.tutor);
  const studentToken = await token(page, seed.student4);
  const from = new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10);
  const to = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  const slots = await (await page.request.get(`/api/v1/tutors/me/classes/slots?courseId=${seed.mathsCourseId}&from=${from}&to=${to}&durationMinutes=60`, { headers: { Authorization: `Bearer ${tutorToken}` } })).json();
  const starts = [...new Set(JSON.stringify(slots.data).match(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z/g) ?? [])].sort();
  expect(starts.length).toBeGreaterThan(0);
  // Some timestamps in the answer are slot ends; take the first one the API accepts as a start.
  let made: APIResponse | null = null;
  for (const startAt of starts.slice(0, 12)) {
    made = await page.request.post('/api/v1/tutors/me/classes', {
      headers: { Authorization: `Bearer ${tutorToken}` },
      data: { courseId: seed.mathsCourseId, bookingType: 'GROUP', deliveryFormat: 'ONLINE', maxCapacity: 3, startAt, durationMinutes: 60, title: `Browser group ${seed.run}` },
    });
    if (made.status() === 201) break;
  }
  if (!made) throw new Error('no slot');
  expect(made.status()).toBe(201);
  const classId = (await made.json()).data.id as string;
  expect((await page.request.post(`/api/v1/students/me/classes/group-sessions/${classId}/join`, { headers: { Authorization: `Bearer ${studentToken}` } })).status()).toBe(201);

  await page.goto(`/student/classes/${classId}`);
  await expect(page.getByRole('button', { name: 'Leave group class' })).toBeVisible();
  // A seat holder cannot cancel or reschedule the class for everyone.
  await expect(page.getByRole('button', { name: 'Cancel this class' })).toHaveCount(0);
  await page.screenshot({ path: `${shots}/04-student-group-class-leave-offered.png`, fullPage: true });
  await page.getByRole('button', { name: 'Leave group class' }).click();
  await page.getByRole('button', { name: 'Yes, leave group class' }).click();
  await page.waitForURL((url) => !url.pathname.endsWith(classId));
  await page.screenshot({ path: `${shots}/05-student-after-leave.png`, fullPage: true });

  const after = await page.request.get(`/api/v1/students/me/classes/${classId}`, { headers: { Authorization: `Bearer ${studentToken}` } });
  expect(after.status()).toBe(404);
});

test('tutor sees a student’s report card and attendance, and downloads the PDF', async ({ browser }) => {
  const page = await session(browser, seed.tutor);
  await page.goto(`/tutor/students/${seed.student1Id}`);
  const card = page.locator('section', { has: page.getByRole('heading', { name: 'Report card' }) });
  await expect(card.getByRole('definition').first()).toBeVisible();
  await expect(card.getByText(/present, .* late, .* excused, .* absent of \d+/)).toBeVisible();
  await expect(card.getByText('@example.test')).toHaveCount(0);
  await page.screenshot({ path: `${shots}/06-tutor-student-report-card.png`, fullPage: true });
  const download = page.waitForEvent('download');
  await card.getByRole('button', { name: 'Download report card as PDF' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('report-card.pdf');
  const path = await file.path();
  expect(readFileSync(path).subarray(0, 5).toString()).toBe('%PDF-');

  await page.goto(`/tutor/students/${seed.student1Id}/attendance`);
  await expect(page.getByText(/\d+(\.\d+)?% \(\d+ present/)).toBeVisible();
  await page.screenshot({ path: `${shots}/07-tutor-student-attendance.png`, fullPage: true });
});

test('student and parent see the report card in their own portals', async ({ browser }) => {
  const student = await session(browser, seed.student1);
  await student.goto('/student/analytics/reports');
  await expect(student.getByRole('heading', { name: 'Report card' })).toBeVisible();
  await expect(student.getByRole('button', { name: 'Download report card as PDF' })).toBeVisible();
  await student.screenshot({ path: `${shots}/08-student-report-card.png`, fullPage: true });

  const parent = await session(browser, seed.parent);
  await parent.goto('/parent/reports');
  await expect(parent.getByRole('heading', { name: 'Report card' })).toBeVisible();
  await expect(parent.getByText('Coming soon')).toHaveCount(0);
  await parent.screenshot({ path: `${shots}/09-parent-report-card.png`, fullPage: true });
});

test('CR-01: a tutor’s certificate page stays in the tutor portal', async ({ browser }) => {
  const page = await session(browser, seed.tutor);
  await page.goto('/tutor/learn/certificates/00000000-0000-4000-8000-000000000000');
  await expect(page.getByText('Certificate not found')).toBeVisible();
  await expect(page.getByRole('link', { name: '← Certificates' })).toHaveAttribute('href', '/tutor/learn/certificates');
  expect(new URL(page.url()).pathname.startsWith('/tutor/learn/certificates/')).toBe(true);
  await page.screenshot({ path: `${shots}/10-cr01-tutor-certificate-route.png`, fullPage: true });
});

test('CR-02: View Progress opens analytics on the course it came from', async ({ browser }) => {
  const page = await session(browser, seed.student1);
  await page.goto(`/student/courses/${seed.mathsCourseId}`);
  const link = page.getByRole('link', { name: 'View Progress' });
  await expect(link).toHaveAttribute('href', `/student/analytics?courseId=${seed.mathsCourseId}`);
  await link.click();
  await page.waitForURL(/\/student\/analytics\?courseId=/);
  await expect(page.locator('#f-course')).toHaveValue(seed.mathsCourseId);
  await page.screenshot({ path: `${shots}/11-cr02-progress-filtered.png`, fullPage: true });
});
