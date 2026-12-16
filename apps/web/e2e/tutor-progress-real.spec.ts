import { expect, test, type Page } from '@playwright/test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

/**
 * EDU-PERF-007: /tutor/progress in a browser against the REAL API and a throwaway PostgreSQL. No mocks. Skipped unless
 * E2E_REAL_API=1 and E2E_PERF_SEED names a seed JSON ({ tutor, tutorB, tutorNone, students, password }) of SYNTHETIC accounts on a
 * database that is safe to write to; the web app must have been built with API_URL pointing at the local API.
 * It checks: one bounded request, one page of rows, paging through the API, direct visit and refresh, that a tutor sees only
 * their own students, and that an anonymous visitor and a student get no tutor data at that URL.
 * Numbers go to docs/evidence/EDU-PERF-007/e2e-real.json. Local timings are not production latency.
 */
test.skip(process.env.E2E_REAL_API !== '1' || !process.env.E2E_PERF_SEED, 'Needs E2E_REAL_API=1 and E2E_PERF_SEED');
test.describe.configure({ mode: 'serial' });

const seed = JSON.parse(process.env.E2E_PERF_SEED ? readFileSync(process.env.E2E_PERF_SEED, 'utf8') : '{}') as Record<string, string> & { students: string[] };
const EVIDENCE = '../../docs/evidence/EDU-PERF-007';
const HEAVY = ['/analytics/tutors/me/students', '/tutors/me/students', '/tutors/me/assignments/submissions', '/assignments'];
const record: Record<string, unknown> = {};

// /identity/refresh is limited to 20 a minute per client, so hard loads are spaced like a person's would be.
let lastHardLoad = 0;
const pace = async (page: Page, gap = 3300) => { const wait = lastHardLoad + gap - Date.now(); if (wait > 0) await page.waitForTimeout(wait); lastHardLoad = Date.now(); };
async function login(page: Page, who: string) {
  await pace(page);
  await page.goto('/login');
  await page.getByLabel('Email or Mobile').fill(who);
  await page.getByLabel('Password', { exact: true }).fill(seed.password);
  await page.getByRole('button', { name: 'Log In' }).click();
  await page.waitForURL(/\/(tutor|student)\//);
  await page.waitForLoadState('networkidle'); // the landing page's own requests are not the page under test
}
type Call = { path: string; search: string; status: number; bytes: number };
function capture(page: Page) {
  const calls: Call[] = [];
  page.on('response', async (r) => {
    const u = new URL(r.url());
    if (!u.pathname.startsWith('/api/')) return;
    let bytes = 0;
    try { bytes = (await r.body()).length; } catch { /* unreadable counts as 0 */ }
    calls.push({ path: u.pathname.replace('/api/v1', ''), search: u.search, status: r.status(), bytes });
  });
  return calls;
}
const loaded = (page: Page) => expect(page.getByRole('status').filter({ hasText: /^Loading/ })).toHaveCount(0, { timeout: 30_000 });
const kb = (calls: Call[]) => Math.round(calls.reduce((s, c) => s + c.bytes, 0) / 1024);
const PROGRESS = '/analytics/tutors/me/progress';

test('a tutor’s progress page asks for one bounded page, shows one page of rows, pages through the API and survives a refresh', async ({ page }) => {
  test.setTimeout(180_000);
  await login(page, seed.tutor);
  const calls = capture(page);
  await pace(page);
  const t0 = Date.now();
  await page.goto('/tutor/progress');
  const main = page.getByRole('main');
  await expect(main.getByRole('heading', { name: 'My students' })).toBeVisible();
  const shellMs = Date.now() - t0;
  await loaded(page);
  const usableMs = Date.now() - t0;
  await page.waitForTimeout(1200);
  const paths = calls.map((c) => c.path);
  for (const heavy of HEAVY) expect(paths, `${heavy} must not be requested by the progress page`).not.toContain(heavy);
  const progress = () => calls.filter((c) => c.path === PROGRESS);
  expect(progress(), 'one progress request on load').toHaveLength(1);
  expect(progress()[0].search).toBe('?page=1&pageSize=25');
  expect(progress()[0].bytes, 'one page of rows is a few KB').toBeLessThan(16 * 1024);
  expect(calls.filter((c) => c.status >= 400), 'no failed API call').toEqual([]);
  const rows = main.locator('tbody tr');
  const first = await rows.count();
  expect(first).toBeGreaterThan(0);
  expect(first, 'at most one page of rows is in the document').toBeLessThanOrEqual(25);
  const dom = await page.evaluate(() => document.querySelectorAll('*').length);
  expect(dom, 'the document stays small however many students there are').toBeLessThan(1500);
  const firstId = await rows.first().locator('td').first().innerText();
  expect(firstId).toMatch(/^[0-9a-f]{8}$/);

  const pager = main.getByRole('navigation', { name: 'Student pages' });
  let paged = false;
  if (await pager.count()) {
    paged = true;
    await pager.getByRole('button', { name: 'Next' }).click();
    await expect(main).toContainText(/Page 2 of \d+/);
    await expect.poll(() => progress().length).toBe(2);
    expect(progress()[1].search).toBe('?page=2&pageSize=25');
    expect(await rows.first().locator('td').first().innerText(), 'page 2 shows different students').not.toBe(firstId);
    await pager.getByRole('button', { name: 'Previous' }).click();
    await expect(main).toContainText(/Page 1 of \d+/);
    await page.waitForTimeout(600);
    expect(progress(), 'going back uses the cached page').toHaveLength(2);
  }
  // refresh on the same URL
  await pace(page);
  const before = progress().length;
  await page.reload();
  await expect(main.getByRole('heading', { name: 'My students' })).toBeVisible();
  await loaded(page);
  await page.waitForTimeout(800);
  expect(progress().length - before, 'a refresh asks once').toBe(1);
  expect(await rows.count()).toBe(first);
  record.tutorA = { shellMs, usableMs, apiCalls: calls.length, apiKB: kb(calls), progressBytes: progress()[0].bytes, rowsRendered: first, domNodes: dom, paged, paths: Object.fromEntries([...new Set(paths)].map((p) => [p, paths.filter((x) => x === p).length])) };
});

test('a tutor sees only their own students: tutor B and a tutor with no courses share none of tutor A’s', async ({ browser }) => {
  test.setTimeout(240_000);
  const collect = async (who: string) => {
    const ctx = await browser.newContext({ baseURL: 'http://localhost:3001' });
    const page = await ctx.newPage();
    await login(page, who);
    const calls = capture(page);
    await pace(page);
    await page.goto('/tutor/progress');
    await page.getByRole('main').getByRole('heading', { name: 'My students' }).waitFor();
    await loaded(page);
    const ids = await page.getByRole('main').locator('tbody tr td:first-child').allInnerTexts();
    const empty = await page.getByRole('main').getByText('No students linked to you yet').count();
    await page.waitForTimeout(500);
    const bad = calls.filter((c) => c.status >= 400);
    await ctx.close();
    return { ids, empty: empty > 0, bad };
  };
  const a = await collect(seed.tutor);
  const b = await collect(seed.tutorB);
  const none = await collect(seed.tutorNone);
  expect(a.bad).toEqual([]); expect(b.bad).toEqual([]); expect(none.bad).toEqual([]);
  expect(a.ids.length).toBeGreaterThan(0);
  expect(b.ids.filter((id) => a.ids.includes(id)), 'tutor B must not see tutor A’s students').toEqual([]);
  expect(none.ids).toEqual([]); expect(none.empty).toBe(true);
  record.isolation = { tutorAVisible: a.ids.length, tutorBVisible: b.ids.length, tutorBEmptyState: b.empty, tutorWithNoCoursesVisible: none.ids.length, tutorWithNoCoursesEmptyState: none.empty, overlap: 0 };
});

test('an anonymous visitor and a student get no tutor data at /tutor/progress', async ({ browser }) => {
  test.setTimeout(180_000);
  // anonymous
  const anonCtx = await browser.newContext({ baseURL: 'http://localhost:3001' });
  const anon = await anonCtx.newPage();
  const anonCalls = capture(anon);
  await pace(anon);
  await anon.goto('/tutor/progress');
  await anon.waitForURL(/\/login/, { timeout: 30_000 });
  await anon.waitForTimeout(800);
  expect(anonCalls.filter((c) => c.path === PROGRESS && c.status < 400), 'no progress data for an anonymous visitor').toEqual([]);
  expect(await anon.locator('tbody tr').count()).toBe(0);
  const anonUrl = new URL(anon.url()).pathname;
  await anonCtx.close();
  // a signed-in student
  const stuCtx = await browser.newContext({ baseURL: 'http://localhost:3001' });
  const stu = await stuCtx.newPage();
  await login(stu, seed.students[0]);
  const stuCalls = capture(stu);
  await pace(stu);
  await stu.goto('/tutor/progress');
  await stu.waitForTimeout(3000);
  expect(stuCalls.filter((c) => c.path === PROGRESS && c.status < 400), 'no progress data for a student').toEqual([]);
  expect(await stu.locator('main tbody tr').count(), 'no tutor table shown to a student').toBe(0);
  const studentUrl = new URL(stu.url()).pathname;
  const studentProgressStatuses = stuCalls.filter((c) => c.path === PROGRESS).map((c) => c.status);
  await stuCtx.close();
  record.access = { anonymousEndsAt: anonUrl, studentEndsAt: studentUrl, studentProgressCallStatuses: studentProgressStatuses };
});

test.afterAll(() => {
  mkdirSync(EVIDENCE, { recursive: true });
  writeFileSync(`${EVIDENCE}/e2e-real.json`, JSON.stringify({ note: 'Local web + local API + local PostgreSQL, Edge. Not production latency.', ...record }, null, 1));
});
