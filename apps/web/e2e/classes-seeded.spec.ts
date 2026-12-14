import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

/**
 * EDU-WEB-025 against a real API on a disposable database: who can book and see what, then the three portals. Skipped
 * unless E2E_SEED_IDS and E2E_CLASSES point to the fixtures. It books, moves and cancels classes on that database.
 */
const seed = process.env.E2E_SEED_IDS;
const fixtures = process.env.E2E_CLASSES;
test.skip(!seed || !fixtures, 'Set E2E_SEED_IDS, E2E_CLASSES and E2E_PASSWORD to run against a seeded disposable backend');
test.describe.configure({ mode: 'serial' });
const ids: Record<string, string> = seed ? JSON.parse(readFileSync(seed, 'utf8')) : {};
const shots = '../../docs/frontend/screenshots';
const nowhere = '00000000-0000-4000-8000-000000000000';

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

/** Moves a class to start in a few minutes, on the throwaway database only, so that joining can be exercised. */
async function startSoon(classId: string, minutes: number) {
  const api = createRequire(path.resolve('../../services/api/package.json'));
  const { PrismaClient } = api('@prisma/client');
  const db = new PrismaClient({ datasources: { db: { url: 'postgresql://postgres:postgres@127.0.0.1:55436/postgres?sslmode=disable' } } });
  const startAt = new Date(Date.now() + minutes * 60_000);
  await db.liveClass.update({ where: { id: classId }, data: { startAt, endAt: new Date(startAt.getTime() + 3_600_000) } });
  await db.$disconnect();
}

const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
let tutorProfile = '';
let slots: string[] = [];
let shared = '';

test('the tutor publishes availability, and nothing is reachable without signing in', async ({ request }) => {
  const calls: [string, string][] = [
    ['GET', '/students/me/classes'], ['GET', '/students/me/classes/summary'], ['GET', '/tutors/me/classes'], ['GET', '/admin/classes'],
    ['GET', `/students/me/classes/${nowhere}`], ['POST', '/students/me/classes'], ['POST', `/tutors/me/classes/${nowhere}/cancel`],
  ];
  for (const [method, url] of calls) expect((await call(request, null, method, url)).status, `${method} ${url}`).toBe(401);

  expect((await call(request, 'tutor', 'PUT', '/tutors/me/scheduling-preferences', { minimumNoticeMinutes: 60, maximumDailyTeachingMinutes: 720, maximumSessionsPerDay: 12, timezone: 'Asia/Kolkata' })).status).toBe(200);
  const rule = await call(request, 'tutor', 'POST', '/tutors/me/availability/rules', {
    ruleName: 'Every day', effectiveFrom: day(-1), timezone: 'Asia/Kolkata',
    windows: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, startTime: '09:00', endTime: '18:00' })),
  });
  expect(rule.status).toBe(201);

  const options = (await call(request, 'student', 'GET', '/students/me/classes/options')).data;
  const algebra = options.courses.find((c: { courseId: string }) => c.courseId === ids.algebra);
  tutorProfile = algebra.tutors[0].tutorId;
  const found = await call(request, 'student', 'GET', `/students/me/classes/slots?courseId=${ids.algebra}&tutorId=${tutorProfile}&from=${day(3)}&to=${day(9)}&durationMinutes=60`);
  expect(found.status).toBe(200);
  slots = found.data.slots.map((s: { startAt: string }) => s.startAt);
  expect(slots.length).toBeGreaterThan(20);
});

test('one slot cannot be booked twice, even at the same moment, and classes stay private', async ({ request }) => {
  const body = { courseId: ids.algebra, startAt: slots[0], durationMinutes: 60 };
  const both = await Promise.all([
    call(request, 'student', 'POST', '/students/me/classes', { ...body, tutorId: tutorProfile, title: 'PRIVATE-CLASS doubt session' }),
    call(request, 'tutor', 'POST', '/tutors/me/classes', { ...body, studentId: ids.a, title: 'PRIVATE-CLASS doubt session' }),
  ]);
  expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
  shared = both.find((r) => r.status === 201)!.data.id;

  // Eligibility and identity come from the server, not from the request.
  expect((await call(request, 'student2', 'POST', '/students/me/classes', { ...body, tutorId: tutorProfile })).status).toBe(403);
  expect((await call(request, 'student', 'POST', '/students/me/classes', { ...body, tutorId: tutorProfile, studentId: ids.b })).status).toBe(403);
  expect((await call(request, 'tutor', 'POST', '/tutors/me/classes', { ...body, startAt: slots[6], studentId: ids.b })).status).toBe(403);
  expect((await call(request, 'student', 'POST', '/students/me/classes', { ...body, tutorId: nowhere, startAt: slots[6] })).status).toBe(403);
  expect((await call(request, 'student', 'POST', '/students/me/classes', { ...body, tutorId: tutorProfile, startAt: slots[6], status: 'COMPLETED' })).status).toBe(400);

  for (const [who, base] of [['student2', '/students/me/classes'], ['tutor2', '/tutors/me/classes']]) {
    expect((await call(request, who, 'GET', `${base}/${shared}`)).status, `${who} reads`).toBe(404);
    expect((await call(request, who, 'POST', `${base}/${shared}/cancel`, { reason: 'x' })).status).toBe(404);
    expect((await call(request, who, 'POST', `${base}/${shared}/reschedule`, { startAt: slots[8], durationMinutes: 60 })).status).toBe(404);
    expect(JSON.stringify((await call(request, who, 'GET', base)).data)).not.toContain('PRIVATE-CLASS');
  }
  for (const who of ['student', 'tutor']) {
    expect((await call(request, who, 'GET', '/admin/classes')).status).toBe(403);
    expect((await call(request, who, 'POST', `/admin/classes/${shared}/cancel`, { reason: 'x' })).status).toBe(403);
  }
  expect((await call(request, 'student', 'PUT', `/tutors/me/classes/${shared}/meeting-link`, { meetingUrl: 'https://meet.example.test/x' })).status).toBe(403);
});

test('the meeting link reaches the student only in the join window, and a cancelled class cannot be joined', async ({ request }) => {
  expect((await call(request, 'tutor', 'PUT', `/tutors/me/classes/${shared}/meeting-link`, { meetingUrl: 'https://meet.example.test/secret-room' })).status).toBe(200);
  const early = (await call(request, 'student', 'GET', `/students/me/classes/${shared}`)).data;
  expect(early).toMatchObject({ hasMeetingLink: true, meetingUrl: null, canJoin: false });
  expect(JSON.stringify((await call(request, 'student', 'GET', '/students/me/notifications')).data)).not.toContain('secret-room');

  await startSoon(shared, 10);
  expect((await call(request, 'student', 'GET', `/students/me/classes/${shared}`)).data).toMatchObject({ canJoin: true, meetingUrl: 'https://meet.example.test/secret-room' });
  expect((await call(request, 'admin', 'GET', `/admin/classes/${shared}`)).data.meetingUrl).toBeNull();

  const other = (await call(request, 'student', 'POST', '/students/me/classes', { courseId: ids.algebra, tutorId: tutorProfile, startAt: slots[10], durationMinutes: 60, title: 'To be cancelled' })).data;
  await call(request, 'tutor', 'PUT', `/tutors/me/classes/${other.id}/meeting-link`, { meetingUrl: 'https://meet.example.test/other' });
  await startSoon(other.id, 12);
  expect((await call(request, 'student', 'POST', `/students/me/classes/${other.id}/cancel`, {})).status).toBe(400);
  const cancelled = (await call(request, 'student', 'POST', `/students/me/classes/${other.id}/cancel`, { reason: 'Unwell' })).data;
  expect(cancelled).toMatchObject({ status: 'CANCELLED', canJoin: false, meetingUrl: null });
});

// ------------------------------------------------------------------ screens

const main = (page: Page) => page.getByRole('main');
const ready = async (page: Page, url?: string) => {
  if (url) await page.goto(url);
  await page.waitForLoadState('networkidle');
  await expect(page.getByRole('status').filter({ hasText: /^Loading/ })).toHaveCount(0, { timeout: 20000 });
};
const shoot = async (page: Page, name: string) => {
  await ready(page);
  await page.screenshot({ path: `${shots}/edu-web-025-${name}-desktop.png`, fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${name} overflows`).toBeLessThanOrEqual(0);
  await page.screenshot({ path: `${shots}/edu-web-025-${name}-mobile.png`, fullPage: true });
  await page.setViewportSize({ width: 1440, height: 900 });
};
async function signIn(page: Page, who: 'student' | 'tutor' | 'admin') {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(who === 'admin' ? '/admin/login' : '/login');
  await page.getByLabel(/Email/).fill(`${who}@example.test`);
  await page.getByLabel('Password', { exact: true }).fill(process.env.E2E_PASSWORD ?? '');
  await page.getByRole('button', { name: /Log In|Sign In/i }).click();
  await expect(page).toHaveURL(new RegExp(`/${who}/dashboard`));
  await ready(page);
}

test('a student books a free slot, sees it, moves it and joins the class that is about to start', async ({ page }) => {
  await signIn(page, 'student');
  await shoot(page, 'student-dashboard');
  await ready(page, '/student/classes');
  await expect(main(page).getByRole('link', { name: /Join class: PRIVATE-CLASS/ })).toHaveAttribute('href', 'https://meet.example.test/secret-room');
  await shoot(page, 'student-classes');

  await main(page).getByRole('link', { name: 'Book a class' }).click();
  await ready(page);
  const form = main(page).getByRole('form', { name: 'Book a class' });
  await form.getByLabel('Course').selectOption({ label: 'Algebra Basics' });
  await form.getByLabel('Tutor').selectOption({ index: 1 });
  await ready(page);
  await form.getByRole('button', { name: 'Later dates' }).click();
  await ready(page);
  await form.getByRole('group', { name: 'Times' }).getByRole('button').first().click();
  await form.getByLabel('Title (optional)').fill('Fractions practice');
  await shoot(page, 'student-booking');
  await form.getByRole('button', { name: 'Confirm booking' }).click();
  await expect(main(page).getByRole('heading', { name: 'Fractions practice' })).toBeVisible();
  await expect(main(page)).toContainText('Scheduled by');

  await main(page).getByRole('button', { name: 'Reschedule' }).click();
  await ready(page);
  // Later dates, because how many times are left today depends on when the test runs.
  await main(page).getByRole('button', { name: 'Later dates' }).click();
  await ready(page);
  await main(page).getByRole('group', { name: 'Times' }).getByRole('button').nth(3).click();
  await main(page).getByRole('button', { name: 'Confirm new time' }).click();
  await expect(main(page)).toContainText('Class rescheduled.');
  await expect(main(page)).toContainText('Rescheduled by');
  await shoot(page, 'student-detail');

  await ready(page, '/student/classes?tab=cancelled');
  await expect(main(page)).toContainText('To be cancelled');
  await expect(main(page).getByRole('link', { name: /Join class: To be cancelled/ })).toHaveCount(0);
  await main(page).getByRole('button', { name: 'Calendar' }).click();
  await shoot(page, 'student-calendar');
});

test('the tutor sees real figures, creates a class and cancels it with a reason', async ({ page }) => {
  await signIn(page, 'tutor');
  await expect(main(page).getByRole('link', { name: /Upcoming Classes/ })).not.toContainText('—');
  await shoot(page, 'tutor-dashboard');
  await ready(page, '/tutor/classes');
  await expect(main(page)).toContainText('PRIVATE-CLASS doubt session');
  await shoot(page, 'tutor-classes');

  await main(page).getByRole('link', { name: 'Create class' }).click();
  await ready(page);
  const form = main(page).getByRole('form', { name: 'Create a class' });
  await form.getByLabel('Course').selectOption({ label: 'Algebra Basics' });
  await expect(form.getByLabel('Student').locator('option')).toHaveCount(2); // the prompt and the one enrolled student
  await form.getByLabel('Student').selectOption({ index: 1 });
  await ready(page);
  await form.getByRole('button', { name: 'Later dates' }).click();
  await ready(page);
  await form.getByRole('group', { name: 'Times' }).getByRole('button').last().click();
  await form.getByLabel('Title', { exact: true }).fill('One-to-one doubt session');
  await form.getByLabel(/Meeting link/).fill('https://meet.example.test/tutor-room');
  await shoot(page, 'tutor-create');
  await form.getByRole('button', { name: 'Create class' }).click();
  await expect(main(page).getByRole('heading', { name: 'One-to-one doubt session' })).toBeVisible();

  await main(page).getByRole('button', { name: 'Cancel class' }).click();
  await main(page).getByLabel('Reason for cancelling').fill('Tutor unavailable');
  await main(page).getByRole('button', { name: 'Cancel this class' }).click();
  await main(page).getByRole('button', { name: 'Yes, cancel this class' }).click();
  await expect(main(page)).toContainText('Class cancelled.');
});

test('the administrator finds any class, sees its history and moves it only with a reason', async ({ page }) => {
  await signIn(page, 'admin');
  await expect(main(page).getByRole('link', { name: /Scheduled Sessions/ })).not.toContainText('—');
  await page.getByRole('navigation').getByRole('link', { name: 'Classes', exact: true }).first().click();
  await ready(page);
  await main(page).getByLabel('Search').fill('Fractions');
  await expect(main(page).getByRole('list', { name: 'All sessions' }).getByRole('listitem')).toHaveCount(1);
  await shoot(page, 'admin-classes');
  await main(page).getByRole('link', { name: 'View details: Fractions practice' }).click();
  await ready(page);
  await expect(main(page)).toContainText('Rescheduled by');
  await main(page).getByRole('button', { name: 'Reschedule' }).click();
  await ready(page);
  await main(page).getByRole('group', { name: 'Times' }).getByRole('button').last().click();
  await expect(main(page).getByRole('button', { name: 'Confirm new time' })).toBeDisabled();
  await main(page).getByLabel('Reason').fill('Room clash');
  await main(page).getByRole('button', { name: 'Confirm new time' }).click();
  await expect(main(page)).toContainText('Reason: Room clash');
  await shoot(page, 'admin-detail');
});
