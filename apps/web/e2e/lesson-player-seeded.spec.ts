import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

/**
 * Learning against a real API. Throwaway database only: it creates a course and two accounts.
 * Needs admin@ (SUPER_ADMIN) with E2E_PASSWORD; run with E2E_LEARN=1.
 * The video is served by the test itself from a made-up address: the platform hosts no files.
 */
test.skip(!process.env.E2E_LEARN, 'set E2E_LEARN=1 against a throwaway database');
test.describe.configure({ mode: 'serial' });

const PASSWORD = process.env.E2E_PASSWORD ?? '';
const stamp = Date.now().toString(36);
const SHOTS = '../../docs/frontend/screenshots/edu-web-018';
const VIDEO_URL = `https://media.example.test/${stamp}.mp4`;

let page: Page;
let api: APIRequestContext;
const tokens = { admin: '', a: '', b: '' };
const students = { a: `learn-a-${stamp}@example.test`, b: `learn-b-${stamp}@example.test` };
let courseId = '';
const lessons: string[] = [];

/** Ninety seconds of silence: something a browser can genuinely play and seek. */
function clip() {
  const rate = 8000, samples = rate * 90;
  const wav = Buffer.alloc(44 + samples, 128);
  wav.write('RIFF', 0); wav.writeUInt32LE(36 + samples, 4); wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate, 28); wav.writeUInt16LE(1, 32); wav.writeUInt16LE(8, 34);
  wav.write('data', 36); wav.writeUInt32LE(samples, 40);
  return wav;
}
async function serveVideo(p: Page) {
  const body = clip();
  await p.context().route(VIDEO_URL, (route) => {
    const range = /bytes=(\d+)-(\d*)/.exec(route.request().headers().range ?? '');
    if (!range) return route.fulfill({ body, contentType: 'audio/wav', headers: { 'Accept-Ranges': 'bytes' } });
    const from = Number(range[1]), to = range[2] ? Number(range[2]) : body.length - 1;
    return route.fulfill({ status: 206, body: body.subarray(from, to + 1), contentType: 'audio/wav', headers: { 'Accept-Ranges': 'bytes', 'Content-Range': `bytes ${from}-${to}/${body.length}` } });
  });
}

async function call(method: 'get' | 'post', path: string, token: string, data?: object) {
  const response = await api[method](`/api/v1${path}`, { data, headers: token ? { Authorization: `Bearer ${token}` } : {} });
  return { status: response.status(), data: (await response.json().catch(() => ({}))).data };
}
async function ok(method: 'get' | 'post', path: string, token: string, data?: object) {
  const result = await call(method, path, token, data);
  expect(result.status, `${method} ${path}`).toBeLessThan(300);
  return result.data;
}

test.beforeAll(async ({ browser, playwright }) => {
  api = await playwright.request.newContext({ baseURL: 'http://localhost:3001' });
  tokens.admin = (await ok('post', '/identity/login', '', { identifier: 'admin@example.test', password: PASSWORD })).accessToken;
  const options = await ok('get', '/admin/courses/options', tokens.admin);
  const subject = await ok('post', '/admin/courses/subjects', tokens.admin, { name: `Learning ${stamp}`, category: 'Science' });
  const level = await ok('post', '/admin/courses/levels', tokens.admin, { name: `Learn level ${stamp}`, pathwayId: options.pathways[0].id });
  courseId = (await ok('post', '/admin/courses', tokens.admin, { title: `Motion ${stamp}`, description: 'Learn how things move.', subjectId: subject.id, educationLevelId: level.id })).id;
  const module = await ok('post', `/courses/${courseId}/modules`, tokens.admin, { title: 'Basics of motion' });
  for (const [title, type] of [['What is speed', 'TEXT'], ['Watching motion', 'VIDEO'], ['Summing up', 'TEXT']]) {
    lessons.push((await ok('post', `/modules/${module.id}/lessons`, tokens.admin, {
      title, lessonType: type, description: `About ${title.toLowerCase()}.`, durationMinutes: type === 'VIDEO' ? 1 : 5, learningObjectives: [`Explain ${title.toLowerCase()}`],
      contentBlocks: [{ blockType: 'TEXT', contentPayload: { text: `Reading for ${title}.` }, sequenceNumber: 1 }],
    })).id);
  }
  const resource = await ok('post', '/resources/external', tokens.admin, { resourceType: 'VIDEO', title: 'Motion clip', externalUrl: VIDEO_URL });
  await ok('post', `/lessons/${lessons[1]}/resources`, tokens.admin, { resourceId: resource.id });
  await ok('post', `/admin/courses/${courseId}/publish`, tokens.admin);
  for (const key of ['a', 'b'] as const) tokens[key] = (await ok('post', '/identity/register', '', { email: students[key], password: PASSWORD, role: 'STUDENT' })).accessToken;
  await ok('post', '/enrolments/courses', tokens.a, { courseId });
  page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await serveVideo(page);
});
test.afterAll(async () => {
  await page?.close();
  await api?.dispose();
});

const main = (p: Page) => p.getByRole('main');
const panel = (p: Page) => p.locator('section', { has: p.getByRole('heading', { name: 'Your progress', exact: true }) }).last();
async function logIn(p: Page, email: string) {
  await p.getByLabel('Email or Mobile').fill(email);
  await p.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await p.getByRole('button', { name: 'Log In' }).click();
}
async function shot(p: Page, name: string) {
  await p.screenshot({ path: `${SHOTS}-${name}-desktop.png`, fullPage: true });
  for (const [width, size] of [[768, 'tablet'], [390, 'mobile']] as const) {
    await p.setViewportSize({ width, height: 900 });
    expect(await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${name} at ${width}px`).toBeLessThanOrEqual(0);
    await p.screenshot({ path: `${SHOTS}-${name}-${size}.png`, fullPage: true });
  }
  await p.setViewportSize({ width: 1440, height: 900 });
}

test('the course address asks for sign-in and opens the first lesson', async () => {
  await page.goto(`/dashboard/courses/${courseId}/learn`);
  await expect(page).toHaveURL(/\/login\?next=/);
  await logIn(page, students.a);
  await expect(page).toHaveURL(`/student/learning/${lessons[0]}`);
  await expect(main(page)).toContainText('Reading for What is speed.');
  await expect(main(page)).toContainText('Explain what is speed');
  await expect(main(page)).toContainText('1 module · 3 lessons');
  await expect(panel(page)).toContainText('0 of 3');
});

test('completing a lesson is saved and counted', async () => {
  await main(page).getByRole('button', { name: 'Mark Complete' }).click();
  await expect(main(page).getByRole('button', { name: 'Mark Complete' })).toHaveCount(0);
  await expect(panel(page)).toContainText('1 of 3');
  await expect(panel(page)).toContainText('33%');
  await shot(page, 'text-lesson');
});

test('a video plays, cannot be completed early, and counts once watched', async () => {
  test.setTimeout(150_000);
  await main(page).getByRole('link', { name: 'Next lesson →' }).click();
  await expect(page).toHaveURL(`/student/learning/${lessons[1]}`);
  const video = page.locator('video');
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.readyState)).toBeGreaterThan(0);
  await main(page).getByRole('button', { name: 'Mark Complete' }).click();
  await expect(main(page).getByRole('alert')).toContainText('48 watched seconds');
  await shot(page, 'video-lesson');

  // Real playback at normal speed: the server credits watch time no faster than real time (EDU-WEB-020).
  await video.evaluate((v: HTMLVideoElement) => { v.muted = true; return v.play(); });
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime), { timeout: 75_000 }).toBeGreaterThan(55);
  await video.evaluate((v: HTMLVideoElement) => v.pause());
  await expect.poll(async () => (await call('get', `/learning/progress/lessons/${lessons[1]}`, tokens.a)).data.watchedSeconds).toBeGreaterThanOrEqual(48);
});

test('the video resumes where it was left, and can then be completed', async () => {
  const saved = (await call('get', `/learning/progress/lessons/${lessons[1]}`, tokens.a)).data.lastVideoPositionSeconds;
  await page.reload();
  await expect.poll(() => page.locator('video').evaluate((v: HTMLVideoElement) => v.currentTime)).toBeGreaterThanOrEqual(saved - 1);
  await main(page).getByRole('button', { name: 'Mark Complete' }).click();
  await expect(panel(page)).toContainText('2 of 3');
});

test('progress survives signing out and in, and resumes at the last lesson', async () => {
  await page.getByRole('button', { name: 'Account menu' }).click();
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page).toHaveURL(/\/login/);
  await logIn(page, students.a);
  // Signing in again returns to the page that was open at sign-out.
  await expect(page).toHaveURL(`/student/learning/${lessons[1]}`);
  await page.goto(`/student/dashboard`);
  await page.goto(`/dashboard/courses/${courseId}/learn`);
  await expect(page).toHaveURL(`/student/learning/${lessons[1]}`);
  await expect(panel(page)).toContainText('2 of 3');
});

test('finishing the last lesson completes the course', async () => {
  await page.getByRole('complementary', { name: 'Course contents' }).getByRole('link', { name: /Summing up/ }).click();
  await expect(page).toHaveURL(`/student/learning/${lessons[2]}`);
  await expect(main(page).getByRole('button', { name: 'Next lesson →' })).toBeDisabled();
  await main(page).getByRole('button', { name: 'Mark Complete' }).click();
  await expect(panel(page)).toContainText('Course completed');
  await expect(panel(page)).toContainText('100%');
  await shot(page, 'completed');
});

test('a student who is not enrolled is refused, on screen and from the API', async ({ browser }) => {
  const other = await browser.newPage();
  await other.goto(`/student/courses/${courseId}/learn`);
  await logIn(other, students.b);
  await expect(other.getByRole('heading', { name: 'You don’t have access to this course' })).toBeVisible();
  await other.goto(`/student/learning/${lessons[0]}`);
  await expect(other.getByRole('heading', { name: 'You don’t have access to this lesson' })).toBeVisible();
  await other.close();
  expect((await call('get', `/learning/progress/lessons/${lessons[0]}`, tokens.b)).status).toBe(403);
  expect((await call('get', `/learning/lessons/${lessons[0]}`, '')).status).toBe(401);
});
