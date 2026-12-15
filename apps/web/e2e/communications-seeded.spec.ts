import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

const SHOTS_032 = '../../docs/frontend/screenshots/edu-web-032';

/**
 * EDU-WEB-023 against a real API on a disposable database: who can read and send what, then the screens. Skipped unless
 * E2E_SEED_IDS and E2E_COMMS point to the fixtures. It writes announcements and messages on the throwaway database.
 */
const seed = process.env.E2E_SEED_IDS;
const ws = process.env.E2E_COMMS;
test.skip(!seed || !ws, 'Set E2E_SEED_IDS, E2E_COMMS and E2E_PASSWORD to run against a seeded disposable backend');
test.describe.configure({ mode: 'serial' });
const read = (file?: string) => (file ? (JSON.parse(readFileSync(file, 'utf8')) as Record<string, string>) : {});
const ids = read(seed);
const x = read(ws);
const shots = '../../docs/frontend/screenshots';
const nowhere = '00000000-0000-4000-8000-000000000000';

const tokens: Record<string, string> = {};
async function call(request: APIRequestContext, who: string | null, method: string, path: string, data?: unknown) {
  if (who && !tokens[who]) {
    const login = await request.post('/api/v1/identity/login', { data: { identifier: `${who}@example.test`, password: process.env.E2E_PASSWORD } });
    expect(login.ok(), `${who} signs in`).toBeTruthy();
    tokens[who] = (await login.json()).data.accessToken;
  }
  const res = await request.fetch(`/api/v1${path}`, { method, data, headers: who ? { Authorization: `Bearer ${tokens[who]}` } : {} });
  return { status: res.status(), data: (await res.json().catch(() => null))?.data };
}
const statuses = async (request: APIRequestContext, who: string | null, calls: [string, string, unknown?][]) => {
  const out: string[] = [];
  for (const [method, path, body] of calls) out.push(`${method} ${path} -> ${(await call(request, who, method, path, body)).status}`);
  return out;
};
const all = (calls: [string, string, unknown?][], status: number) => calls.map(([method, path]) => `${method} ${path} -> ${status}`);

let enquiry = '';
let adminNotice = '';

test('nothing in communication is reachable without signing in', async ({ request }) => {
  const calls: [string, string, unknown?][] = [
    ['GET', '/students/me/notifications'], ['GET', '/students/me/announcements'], ['GET', '/communications/conversations'],
    ['GET', `/communications/conversations/${nowhere}/messages`], ['GET', '/communications/contacts'], ['GET', '/admin/announcements'],
    ['POST', '/admin/announcements', { title: 't', message: 'm', targetType: 'ALL_USERS' }], ['POST', '/students/me/tutor-enquiries', {}],
  ];
  expect(await statuses(request, null, calls)).toEqual(all(calls, 401));
});

test('a student cannot broadcast, and a tutor cannot address everyone, another course or another author’s notice', async ({ request }) => {
  const studentCalls: [string, string, unknown?][] = [
    ['GET', '/admin/announcements'], ['GET', '/admin/announcements/audience?targetType=ALL_USERS'],
    ['POST', '/admin/announcements', { title: 't', message: 'm', targetType: 'ALL_USERS' }],
  ];
  expect(await statuses(request, 'student', studentCalls)).toEqual(all(studentCalls, 403));

  const made = await call(request, 'admin', 'POST', '/admin/announcements', { title: 'Maintenance on Sunday', message: 'The platform will be unavailable for an hour.', targetType: 'ALL_USERS' });
  expect(made.status).toBe(201);
  adminNotice = made.data.id;
  expect((await call(request, 'admin', 'POST', `/admin/announcements/${adminNotice}/publish`, {})).status).toBe(201);

  const tutorCalls: [string, string, unknown?][] = [
    ...['ALL_USERS', 'ALL_STUDENTS', 'ALL_TUTORS'].map((targetType): [string, string, unknown] => ['POST', '/admin/announcements', { title: targetType, message: 'm', targetType }]),
    ['POST', '/admin/announcements', { title: 'other course', message: 'm', targetType: 'COURSE', courseId: x.draftB }],
    ['PUT', `/admin/announcements/${adminNotice}`, { title: 'Changed by a tutor' }],
    ['POST', `/admin/announcements/${adminNotice}/cancel`],
    ['POST', `/admin/announcements/${adminNotice}/publish`, {}],
  ];
  expect(await statuses(request, 'tutor', tutorCalls)).toEqual(all(tutorCalls, 403));
  expect(JSON.stringify((await call(request, 'tutor', 'GET', '/admin/announcements')).data)).not.toContain('Maintenance');
  // Recipients cannot be named by the browser.
  expect((await call(request, 'admin', 'POST', '/admin/announcements', { title: 't', message: 'm', targetType: 'ALL_USERS', recipientUserId: ids.b })).status).toBe(400);
});

test('a tutor announces to their own course, a scheduled one waits, and inboxes hold one copy each', async ({ request }) => {
  const publish = async (title: string, publishAt?: string) => {
    const draft = await call(request, 'tutor', 'POST', '/admin/announcements', { title, message: 'Bring your questions.', targetType: 'COURSE', courseId: ids.algebra });
    expect(draft.status).toBe(201);
    expect((await call(request, 'tutor', 'POST', `/admin/announcements/${draft.data.id}/publish`, publishAt ? { publishAt } : {})).status).toBe(201);
  };
  // Editing cannot widen who an announcement reaches, or blank its title.
  const own = (await call(request, 'tutor', 'POST', '/admin/announcements', { title: 'Draft only', message: 'm', targetType: 'COURSE', courseId: ids.algebra })).data.id;
  for (const change of [{ targetType: 'ALL_USERS' }, { courseId: x.draftB }, { title: '   ' }]) {
    expect((await call(request, 'tutor', 'PUT', `/admin/announcements/${own}`, change)).status, JSON.stringify(change)).toBe(400);
  }
  await publish('Revision session on Friday');
  await publish('SCHEDULED-LATER notice', new Date(Date.now() + 86_400_000).toISOString());

  const titles = async (who: string) => (await call(request, who, 'GET', '/students/me/notifications')).data.notifications.map((n: { title: string }) => n.title) as string[];
  const first = await titles('student');
  expect(first).toContain('Revision session on Friday');
  expect(first).toContain('Maintenance on Sunday');
  expect(first.join()).not.toContain('SCHEDULED-LATER');
  expect((await titles('student')).length).toBe(first.length);
  expect(await titles('student2')).not.toContain('Revision session on Friday');
  expect(await titles('tutor2')).toContain('Maintenance on Sunday');
  expect(JSON.stringify((await call(request, 'student', 'GET', '/students/me/announcements')).data)).not.toContain('SCHEDULED-LATER');
});

test('one person’s notifications cannot be read or changed by another', async ({ request }) => {
  const mine = (await call(request, 'student', 'GET', '/students/me/notifications')).data.notifications[0].id;
  const calls: [string, string, unknown?][] = [
    ['GET', `/students/me/notifications/${mine}`], ['POST', `/students/me/notifications/${mine}/read`], ['POST', `/students/me/notifications/${mine}/archive`],
  ];
  expect(await statuses(request, 'student2', calls)).toEqual(all(calls, 404)); // the same answer as for one that does not exist
  expect((await call(request, 'student2', 'GET', `/students/me/notifications?userId=${ids.a}`)).status).toBe(400);
});

test('a conversation is visible only to its participants, and takes no attachment links', async ({ request }) => {
  const contacts = (await call(request, 'student', 'GET', '/communications/contacts')).data.contacts;
  const contact = contacts.find((c: { courseId: string }) => c.courseId === ids.algebra);
  const started = await call(request, 'student', 'POST', '/students/me/tutor-enquiries', { tutorId: contact.tutorId, courseId: contact.courseId, enquiryCategory: 'GENERAL_ENQUIRY', message: 'PRIVATE-QUESTION about lesson 4' });
  expect(started.status).toBe(201);
  enquiry = started.data.enquiry.id;

  for (const who of ['student2', 'tutor2', 'admin']) {
    expect((await call(request, who, 'GET', `/communications/conversations/${enquiry}/messages`)).status, `${who} reads`).toBe(403);
    expect(JSON.stringify((await call(request, who, 'GET', '/communications/conversations')).data)).not.toContain('PRIVATE-QUESTION');
  }
  expect((await call(request, 'student2', 'POST', `/students/me/tutor-enquiries/${enquiry}/messages`, { messageText: 'intruding' })).status).toBe(403);
  expect((await call(request, 'tutor2', 'POST', `/tutors/me/enquiries/${enquiry}/messages`, { messageText: 'intruding' })).status).toBe(403);
  expect((await call(request, 'student', 'POST', `/students/me/tutor-enquiries/${enquiry}/messages`, { messageText: '   ' })).status).toBe(400);
  const linked = await call(request, 'student', 'POST', `/students/me/tutor-enquiries/${enquiry}/messages`, { messageText: 'see file', attachments: [{ storageReference: 'https://example.test/x.pdf', fileName: 'x.pdf', mimeType: 'application/pdf', fileSize: 10 }] });
  expect(linked.status).toBe(400);
  const thread = await call(request, 'student', 'GET', `/communications/conversations/${enquiry}/messages`);
  expect(JSON.stringify(thread.data)).not.toMatch(/storageReference|intruding/);
});

// ------------------------------------------------------------------ screens

const main = (page: Page) => page.getByRole('main');
const ready = async (page: Page, path?: string) => {
  if (path) await page.goto(path);
  await page.waitForLoadState('networkidle');
  await expect(page.getByRole('status').filter({ hasText: /^Loading/ })).toHaveCount(0, { timeout: 20000 });
};
const shoot = async (page: Page, name: string) => {
  await ready(page);
  await page.screenshot({ path: `${shots}/edu-web-023-${name}-desktop.png`, fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${name} overflows`).toBeLessThanOrEqual(0);
  await page.screenshot({ path: `${shots}/edu-web-023-${name}-mobile.png`, fullPage: true });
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

test('a tutor reads and answers the question, and announces to their course after a preview', async ({ page }) => {
  await signIn(page, 'tutor');
  await ready(page, '/tutor/messages');
  await expect(main(page)).toContainText('Conversations (1 unread)');
  await shoot(page, 'tutor-inbox');
  await main(page).getByRole('button', { name: /Asha Rao/ }).click();
  await expect(main(page).getByRole('list', { name: 'Messages' })).toContainText('PRIVATE-QUESTION about lesson 4');
  await main(page).getByLabel('Your message').fill('Please finish lesson 4 before the assessment.');
  await main(page).getByRole('button', { name: 'Send' }).click();
  await expect(main(page).getByRole('list', { name: 'Messages' })).toContainText('Please finish lesson 4');
  await shoot(page, 'tutor-thread');

  await main(page).getByRole('button', { name: 'Announcements' }).click();
  await ready(page);
  await main(page).getByLabel('Announcement title').fill('Assessment reminder');
  await main(page).getByLabel('Message', { exact: true }).fill('The assessment opens on Monday.');
  await expect(main(page).getByLabel('Audience').locator('option')).toHaveText(['One course']);
  await main(page).getByLabel('Course', { exact: true }).selectOption({ label: 'Algebra Basics' });
  await main(page).getByRole('button', { name: 'Preview' }).click();
  await expect(main(page).getByRole('region', { name: 'Preview' })).toContainText('1 account today');
  await shoot(page, 'tutor-announcement');
  await main(page).getByRole('button', { name: 'Publish announcement' }).click();
  await main(page).getByRole('button', { name: 'Yes, publish announcement' }).click();
  await expect(main(page)).toContainText('Announcement published.');
});

test('the student sees the notices, filters them, and continues the conversation', async ({ page }) => {
  await signIn(page, 'student');
  await ready(page, '/student/notifications');
  await expect(main(page)).toContainText('Assessment reminder');
  await expect(main(page)).toContainText('Examination result released');
  await shoot(page, 'student-notifications');
  const tabs = main(page).getByRole('group', { name: 'Notification types' });
  await expect(tabs.getByRole('button')).toHaveText(['All', 'Classes', 'Assignments', 'Courses', 'System Updates', 'Messages']);
  await tabs.getByRole('button', { name: 'System Updates' }).click();
  await expect(main(page)).toContainText('Maintenance on Sunday');
  await expect(main(page)).not.toContainText('Examination result released');
  await tabs.getByRole('button', { name: 'Courses' }).click();
  await expect(main(page)).toContainText('Assessment reminder');
  await expect(main(page)).not.toContainText('Maintenance on Sunday');
  await page.screenshot({ path: `${SHOTS_032}-student-center-desktop.png`, fullPage: true });
  await tabs.getByRole('button', { name: 'Messages' }).click();
  await main(page).getByRole('link', { name: /Go to page for/ }).first().click();
  await expect(page).toHaveURL(/\/student\/messages\?c=/);
  await ready(page);
  await expect(main(page).getByRole('list', { name: 'Messages' })).toContainText('Please finish lesson 4');
  await shoot(page, 'student-thread');

  await ready(page, '/student/messages');
  await main(page).getByRole('button', { name: 'New message' }).click();
  await expect(main(page).getByLabel('Tutor')).toContainText('Algebra Basics');
  await shoot(page, 'student-inbox');

  await ready(page, '/student/settings/notifications');
  await main(page).getByLabel('Show Announcements in the app').uncheck();
  await main(page).getByRole('button', { name: 'Save notification preferences' }).click();
  await expect(main(page)).toContainText('Your notification preferences were saved.');
  await shoot(page, 'preferences');
});

test('the administrator sees history and figures, and cancelling withdraws the notice', async ({ page, request }) => {
  await signIn(page, 'admin');
  await page.getByRole('navigation').getByRole('link', { name: 'Communication', exact: true }).first().click();
  await ready(page);
  await expect(main(page)).toContainText('Active Announcements');
  await expect(main(page)).toContainText('SCHEDULED-LATER notice');
  await expect(main(page)).not.toContainText('Delivery Rate');
  await shoot(page, 'admin-communication');
  const row = main(page).getByRole('row').filter({ hasText: 'Maintenance on Sunday' });
  await row.getByRole('button', { name: 'Cancel announcement' }).click();
  await row.getByRole('button', { name: 'Yes, cancel announcement' }).click();
  await expect(row).toContainText('Cancelled');
  const left = (await call(request, 'student', 'GET', '/students/me/notifications')).data.notifications;
  expect(JSON.stringify(left)).not.toContain('Maintenance on Sunday');
});

test('reminders have their own switch, and administrators see delivery without message text', async ({ page }) => {
  await signIn(page, 'student');
  await ready(page, '/student/settings/notifications');
  await expect(main(page).getByLabel('Show Class reminders in the app')).toBeVisible();
  await expect(main(page).getByLabel('Show Class schedule changes in the app')).toBeVisible();
  for (const [name, width, height] of [['desktop', 1280, 900], ['mobile', 390, 844]] as const) {
    await page.setViewportSize({ width, height });
    await page.screenshot({ path: `${SHOTS_032}-preferences-${name}.png`, fullPage: true });
  }
  await page.setViewportSize({ width: 1280, height: 900 });

  await signIn(page, 'admin');
  await ready(page, '/admin/communication');
  await expect(main(page)).toContainText('notifications in the last 30 days');
  await expect(main(page)).toContainText('No email or push service is connected');
  await expect(main(page)).toContainText('Failed and unsent notifications');
  await expect(main(page)).toContainText('Class event history');
  await expect(main(page)).not.toContainText('PRIVATE-QUESTION');
  await main(page).getByRole('button', { name: 'Send due and unsent now' }).click();
  await expect(main(page)).toContainText('Run finished:');
  await page.screenshot({ path: `${SHOTS_032}-admin-desktop.png`, fullPage: true });
});
