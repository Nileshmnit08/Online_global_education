import { expect, test, type Page, type Response } from '@playwright/test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { NAV } from '../src/lib/nav';

/**
 * EDU-PERF-004: the whole Tutor Portal in a browser against the REAL API and a throwaway PostgreSQL. No mocks.
 *
 * Skipped unless E2E_REAL_API=1 and E2E_PERF_SEED names a seed JSON ({ tutor, password, ... }) of SYNTHETIC accounts on a
 * database that is safe to write to. It never targets a hosted database: the web app under test must have been built
 * with API_URL pointing at the local API.
 *
 * What it checks, per route:
 *   - the page renders real content (a heading and text inside <main>), not a blank shell, a 404 or an error panel;
 *   - no uncaught JavaScript exception;
 *   - no failed same-origin /api/ request (any status >= 400, or a request that never completed), apart from the
 *     documented ones in KNOWN;
 *   - how long a sidebar click takes to change the URL and to show content (recorded, not invented).
 * Timings are written to docs/evidence/EDU-PERF-004/e2e-route-timings.json. Local timings measure the web and API code,
 * not the Vercel/Supabase network path; they must not be read as production latency.
 */
test.skip(process.env.E2E_REAL_API !== '1' || !process.env.E2E_PERF_SEED, 'Needs E2E_REAL_API=1 and E2E_PERF_SEED');
test.describe.configure({ mode: 'serial' });

const seed = process.env.E2E_PERF_SEED ? JSON.parse(readFileSync(process.env.E2E_PERF_SEED, 'utf8')) : ({} as Record<string, string>);
const EVIDENCE = '../../docs/evidence/EDU-PERF-004';
const NAV_BUDGET_MS = 1000; // client-side navigation target of the sprint

/** Same-origin API calls that are allowed to fail, with the reason. Anything else failing is a defect. */
const KNOWN: { match: RegExp; why: string }[] = [];

type Issue = { route: string; kind: 'exception' | 'http' | 'requestfailed'; detail: string };

function watch(page: Page, issues: Issue[], route: () => string) {
  page.on('pageerror', (e) => issues.push({ route: route(), kind: 'exception', detail: String(e.message).slice(0, 300) }));
  page.on('response', (r: Response) => {
    const u = new URL(r.url());
    if (!u.pathname.startsWith('/api/') || r.status() < 400) return;
    const line = `${r.request().method()} ${u.pathname}${u.search} -> ${r.status()}`;
    if (KNOWN.some((k) => k.match.test(line))) return;
    issues.push({ route: route(), kind: 'http', detail: line });
  });
  page.on('requestfailed', (r) => {
    const u = new URL(r.url());
    if (!u.pathname.startsWith('/api/')) return;
    // A navigation away aborts requests the page no longer needs; that is the browser, not a failure.
    if (/ERR_ABORTED|NS_BINDING_ABORTED|cancelled/i.test(r.failure()?.errorText ?? '')) return;
    issues.push({ route: route(), kind: 'requestfailed', detail: `${r.method()} ${u.pathname} ${r.failure()?.errorText}` });
  });
}

async function login(page: Page) {
  await paceHardLoads(page);
  await page.goto('/login');
  await page.getByLabel('Email or Mobile').fill(seed.tutor);
  await page.getByLabel('Password', { exact: true }).fill(seed.password);
  await page.getByRole('button', { name: 'Log In' }).click();
  await page.waitForURL(/\/tutor\//);
}

/** Content is real when <main> has a heading, some text, and no loading or error panel left on it. */
async function expectContent(page: Page, route: string) {
  const main = page.getByRole('main');
  await expect(main, route).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: /^Loading/ }), `${route} still loading`).toHaveCount(0, { timeout: 20_000 });
  await expect(main.getByRole('heading').first(), `${route} has no heading`).toBeVisible();
  const text = (await main.innerText()).trim();
  expect(text.length, `${route} is blank`).toBeGreaterThan(20);
  expect(text, `${route} shows an error panel`).not.toMatch(/Could not load|Something went wrong|Page not found|This page could not be found/i);
}

/**
 * Every hard page load asks /identity/refresh for a token, and that route allows 20 calls a minute per client (a deliberate
 * brute-force guard). A real person does not reload 20 times a minute; this suite would, so it spaces its hard loads.
 */
let lastHardLoad = 0;
async function paceHardLoads(page: Page, gapMs = 3300) {
  const wait = lastHardLoad + gapMs - Date.now();
  if (wait > 0) await page.waitForTimeout(wait);
  lastHardLoad = Date.now();
}

const SIDEBAR = NAV.tutor.filter((i) => !i.soon).map((i) => ({ label: i.label, href: `/tutor/${i.slug}` }));
const timings: Record<string, unknown>[] = [];

test('every enabled sidebar link opens its page by client-side navigation, with content and no errors', async ({ page }) => {
  test.setTimeout(240_000);
  const issues: Issue[] = [];
  let current = 'login';
  watch(page, issues, () => current);
  await login(page);
  await expectContent(page, 'dashboard');

  // A document load after the first one would mean a link did a full page reload instead of a client-side navigation.
  let documentLoads = 0;
  page.on('framenavigated', (f) => { if (f === page.mainFrame()) documentLoads++; });
  await page.evaluate(() => { (window as unknown as Record<string, unknown>).__spaMarker = 1; });

  for (const item of SIDEBAR) {
    current = item.href;
    const link = page.getByRole('navigation', { name: /Tutor/ }).getByRole('link', { name: item.label });
    await expect(link, `${item.label} is not in the sidebar`).toHaveAttribute('href', item.href);
    const t0 = Date.now();
    await link.click();
    await page.waitForURL((u) => u.pathname === item.href || u.pathname.startsWith(`${item.href}/`), { timeout: 15_000 });
    const urlMs = Date.now() - t0;
    await expectContent(page, item.href);
    const contentMs = Date.now() - t0;
    const marker = await page.evaluate(() => (window as unknown as Record<string, unknown>).__spaMarker === 1);
    await expect(link, `${item.label} is not marked as the current page`).toHaveAttribute('aria-current', 'page');
    timings.push({ route: item.href, label: item.label, urlChangeMs: urlMs, contentVisibleMs: contentMs, spaNavigation: marker });
    expect(marker, `${item.href} reloaded the whole document`).toBe(true);
    expect(urlMs, `${item.href} took longer than the ${NAV_BUDGET_MS} ms client-navigation target to change the URL`).toBeLessThan(NAV_BUDGET_MS);
  }
  expect(issues, JSON.stringify(issues, null, 1)).toEqual([]);
});

test('Earnings is an honest placeholder, not a dead link', async ({ page }) => {
  await login(page);
  const earnings = page.getByRole('navigation', { name: /Tutor/ }).getByText('Earnings', { exact: true });
  await expect(earnings).toBeVisible();
  await expect(page.getByRole('navigation', { name: /Tutor/ }).getByRole('link', { name: 'Earnings' })).toHaveCount(0);
  await paceHardLoads(page);
  await page.goto('/tutor/earnings');
  // The page says plainly that payments do not exist; it invents no figures.
  await expect(page.getByRole('main')).toContainText('Earnings are not available yet');
  await expect(page.getByRole('main')).toContainText('Payments have not been built');
  await expect(page.getByRole('main')).not.toContainText(/[₹$£€]\s?\d/);
});

test('the logo returns to the tutor dashboard, not to the public site', async ({ page }) => {
  await login(page);
  await paceHardLoads(page);
  await page.goto('/tutor/courses');
  await page.getByRole('complementary').getByRole('link', { name: /Global Online Education/ }).click();
  await page.waitForURL(/\/tutor\/dashboard/);
});

test('secondary tutor pages render real content with no errors', async ({ page }) => {
  test.setTimeout(420_000);
  const issues: Issue[] = [];
  let current = 'login';
  watch(page, issues, () => current);
  await login(page);

  const routes = [
    '/tutor/profile', '/tutor/profile/edit', '/tutor/settings', '/tutor/settings/notifications', '/tutor/settings/security',
    '/tutor/courses/new', '/tutor/assignments/new', '/tutor/assignments/pending', '/tutor/evaluations',
    '/tutor/classes/calendar', '/tutor/classes/create', '/tutor/classes/history', '/tutor/classes/upcoming', '/tutor/availability',
    '/tutor/performance', '/tutor/performance/courses', '/tutor/performance/trends',
  ];
  // Detail pages are reached from the lists, as a tutor would, so the ids are real.
  await paceHardLoads(page);
  await page.goto('/tutor/courses');
  await expectContent(page, '/tutor/courses');
  const course = await page.getByRole('main').locator('a[href^="/tutor/courses/"]').evaluateAll((as) => as.map((a) => a.getAttribute('href')).find((h) => h && /^\/tutor\/courses\/[0-9a-f-]{36}$/.test(h)));
  if (course) routes.push(course, `${course}/curriculum`, `${course}/preview`);
  await paceHardLoads(page);
  await page.goto('/tutor/students');
  await expectContent(page, '/tutor/students');
  const student = await page.getByRole('main').locator('a[href^="/tutor/students/"]').evaluateAll((as) => as.map((a) => a.getAttribute('href')).find((h) => h && /^\/tutor\/students\/[0-9a-f-]{36}$/.test(h)));
  if (student) routes.push(student, `${student}/progress`, `${student}/assignments`, `${student}/attendance`, `${student}/examinations`, `${student}/activity`);
  await paceHardLoads(page);
  await page.goto('/tutor/assignments');
  await expectContent(page, '/tutor/assignments');
  const assignment = await page.getByRole('main').locator('a[href^="/tutor/assignments/"]').evaluateAll((as) => as.map((a) => a.getAttribute('href')).find((h) => h && /^\/tutor\/assignments\/[0-9a-f-]{36}$/.test(h)));
  if (assignment) routes.push(assignment);

  for (const route of routes) {
    current = route;
    await paceHardLoads(page);
    const t0 = Date.now();
    const res = await page.goto(route);
    expect(res?.status(), `${route} HTTP status`).toBeLessThan(400);
    await expectContent(page, route);
    timings.push({ route, hardLoadUsableMs: Date.now() - t0, kind: 'secondary' });
  }
  expect(routes.length, 'the seeded tutor should expose a course, a student and an assignment').toBeGreaterThan(25);
  expect(issues, JSON.stringify(issues, null, 1)).toEqual([]);
});

test('every in-portal link on the main pages points at a real page', async ({ page }) => {
  test.setTimeout(300_000);
  await login(page);
  const seen = new Set<string>();
  const broken: string[] = [];
  for (const start of ['/tutor/dashboard', '/tutor/courses', '/tutor/students', '/tutor/assignments', '/tutor/classes', '/tutor/profile']) {
    await paceHardLoads(page);
    await page.goto(start);
    await expectContent(page, start);
    const hrefs = await page.locator('a[href^="/tutor"]').evaluateAll((as) => as.map((a) => (a as HTMLAnchorElement).getAttribute('href') as string));
    for (const h of hrefs) {
      const path = h.split('#')[0];
      if (seen.has(path)) continue;
      seen.add(path);
      const r = await page.context().request.get(path);
      if (r.status() >= 400) broken.push(`${path} -> ${r.status()} (linked from ${start})`);
    }
  }
  expect(seen.size, 'no links were found to check').toBeGreaterThan(15);
  expect(broken, broken.join('\n')).toEqual([]);
});

test('assignment wizard: typing in student search sends one debounced request, not one per keystroke', async ({ page }) => {
  test.setTimeout(120_000);
  const issues: Issue[] = [];
  watch(page, issues, () => '/tutor/assignments/new');
  await login(page);
  await paceHardLoads(page);
  await page.goto('/tutor/assignments/new');
  await expectContent(page, '/tutor/assignments/new');
  await page.getByRole('radio').first().check();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  const course = page.getByLabel('Course', { exact: true });
  const options = await course.locator('option').evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value).filter(Boolean));
  test.skip(options.length === 0, 'The first subject of the seeded tutor has no course with students');
  // The first course may have nobody enrolled; take the first one of the subject that has students to search.
  const list = page.getByTestId('eligible-students');
  const none = page.getByText('No enrolled students found for this course.');
  let found = false;
  for (const id of options) {
    await course.selectOption(id);
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(list.or(none)).toBeVisible({ timeout: 20_000 });
    if (await list.isVisible()) { found = true; break; }
    await page.getByRole('button', { name: 'Back', exact: true }).click();
  }
  test.skip(!found, 'No course of the first subject has enrolled students in the seed');
  const box = page.getByLabel('Search students');
  await expect(box).toBeVisible();
  const calls: string[] = [];
  page.on('request', (r) => { const u = new URL(r.url()); if (u.pathname.endsWith('/tutors/me/assignments/eligible-students') && u.searchParams.has('search')) calls.push(u.searchParams.get('search') ?? ''); });
  await box.pressSequentially('student', { delay: 40 }); // 7 keystrokes, about 280 ms: inside the 300 ms debounce
  await expect.poll(() => calls.length, { timeout: 5000 }).toBeGreaterThan(0);
  await page.waitForTimeout(800);
  expect(calls, 'a request per keystroke would be 7').toEqual(['student']);
  expect(issues, JSON.stringify(issues, null, 1)).toEqual([]);
});

test('an unauthenticated visitor is sent to log in, and the tutor API refuses a request without a token', async ({ browser }) => {
  const context = await browser.newContext({ baseURL: 'http://localhost:3001' });
  const page = await context.newPage();
  await paceHardLoads(page);
  await page.goto('/tutor/dashboard');
  await page.waitForURL(/\/login/, { timeout: 20_000 });
  for (const p of ['/api/v1/tutors/me/assignments/submissions', '/api/v1/tutors/me/courses', '/api/v1/analytics/tutors/me/students']) {
    const r = await context.request.get(p);
    expect(r.status(), p).toBe(401);
  }
  await context.close();
});

test.afterAll(() => {
  mkdirSync(EVIDENCE, { recursive: true });
  writeFileSync(`${EVIDENCE}/e2e-route-timings.json`, JSON.stringify({ note: 'Local web + local API + local PostgreSQL. Not production latency.', budgetMs: NAV_BUDGET_MS, timings }, null, 1));
});
