import { expect, test, type Page } from '@playwright/test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

/**
 * EDU-PERF-006: the tutor dashboard and /tutor/students in a browser against the REAL API and a throwaway PostgreSQL.
 * No mocks. Skipped unless E2E_REAL_API=1 and E2E_PERF_SEED names a seed JSON ({ tutor, tutorB, password }) of SYNTHETIC
 * accounts on a database that is safe to write to; the web app must have been built with API_URL pointing at the local API.
 *
 * It checks what the sprint promises, from the browser's side: the dashboard no longer downloads every submission, every
 * enrolment record or every student overview; the student list asks for one bounded page, renders at most one page of rows,
 * pages and searches through the API (one request per pause in typing), and shows a tutor only their own students.
 * Numbers are written to docs/evidence/EDU-PERF-006/e2e-real.json. Local timings are not production latency.
 */
test.skip(process.env.E2E_REAL_API !== '1' || !process.env.E2E_PERF_SEED, 'Needs E2E_REAL_API=1 and E2E_PERF_SEED');
test.describe.configure({ mode: 'serial' });

const seed = JSON.parse(process.env.E2E_PERF_SEED ? readFileSync(process.env.E2E_PERF_SEED, 'utf8') : '{}') as Record<string, string>;
const EVIDENCE = '../../docs/evidence/EDU-PERF-006';
const HEAVY = ['/tutors/me/assignments/submissions', '/tutors/me/students', '/analytics/tutors/me/students', '/assignments'];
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
  await page.waitForURL(/\/tutor\//);
  // Login lands on the dashboard, which loads its own data. Let that finish so it is not counted as the page under test.
  await page.waitForLoadState('networkidle');
}

type Call = { path: string; search: string; status: number; bytes: number };
function capture(page: Page) {
  const calls: Call[] = [];
  page.on('response', async (r) => {
    const u = new URL(r.url());
    if (!u.pathname.startsWith('/api/')) return;
    let bytes = 0;
    try { bytes = (await r.body()).length; } catch { /* a body that cannot be read counts as 0 */ }
    calls.push({ path: u.pathname.replace('/api/v1', ''), search: u.search, status: r.status(), bytes });
  });
  return calls;
}
const settled = (page: Page) => expect(page.getByRole('status').filter({ hasText: /^Loading/ })).toHaveCount(0, { timeout: 30_000 });
const kb = (calls: Call[]) => Math.round(calls.reduce((s, c) => s + c.bytes, 0) / 1024);

test('the dashboard reads one small summary, not every submission, enrolment and overview', async ({ page }) => {
  test.setTimeout(120_000);
  await login(page, seed.tutor);
  const calls = capture(page);
  await pace(page);
  const t0 = Date.now();
  await page.goto('/tutor/dashboard');
  await expect(page.getByRole('main').getByRole('heading', { name: /Welcome, / })).toBeVisible();
  await settled(page);
  const usableMs = Date.now() - t0;
  await page.waitForTimeout(1500);
  const paths = calls.map((c) => c.path);
  for (const heavy of HEAVY) expect(paths, `${heavy} must not be requested by the dashboard`).not.toContain(heavy);
  expect(paths.filter((p) => p === '/tutors/me/dashboard/summary'), 'the summary is read once, not once per card').toHaveLength(1);
  expect(calls.filter((c) => c.status >= 400), 'no failed API call').toEqual([]);
  const summary = calls.find((c) => c.path === '/tutors/me/dashboard/summary')!;
  expect(summary.bytes, 'the summary is a few KB').toBeLessThan(16 * 1024);
  expect(kb(calls), 'the whole dashboard downloads well under a megabyte').toBeLessThan(1024);
  await expect(page.getByRole('main')).toContainText('Pending Evaluations');
  await expect(page.getByRole('main')).toContainText('Total Students');
  record.dashboard = { usableMs, apiCalls: calls.length, apiKB: kb(calls), summaryBytes: summary.bytes, largestKB: Math.round(Math.max(...calls.map((c) => c.bytes)) / 1024), paths: Object.fromEntries([...new Set(paths)].map((p) => [p, paths.filter((x) => x === p).length])) };
});

test('the student list asks for one bounded page, renders one page of rows, and pages and searches through the API', async ({ page }) => {
  test.setTimeout(180_000);
  await login(page, seed.tutor);
  const calls = capture(page);
  await pace(page);
  const t0 = Date.now();
  await page.goto('/tutor/students');
  await expect(page.getByRole('main').getByRole('heading', { name: 'My students' })).toBeVisible();
  await settled(page);
  const usableMs = Date.now() - t0;
  await page.waitForTimeout(1200);
  const main = page.getByRole('main');
  const rows = main.locator('tbody tr');
  const paths = calls.map((c) => c.path);
  for (const heavy of [...HEAVY, '/analytics/tutors/me/course-learners', '/tutors/me/courses']) expect(paths, `${heavy} must not be requested by the student list`).not.toContain(heavy);
  const roster = () => calls.filter((c) => c.path === '/tutors/me/students/roster');
  expect(roster(), 'one roster request on load').toHaveLength(1);
  expect(roster()[0].search).toBe('?page=1&pageSize=25');
  expect(roster()[0].bytes, 'one page of rows is tens of KB').toBeLessThan(150 * 1024);
  const firstPage = await rows.count();
  expect(firstPage).toBeGreaterThan(0);
  expect(firstPage, 'at most one page of rows is in the document').toBeLessThanOrEqual(25);
  const domNodes = await page.evaluate(() => document.querySelectorAll('*').length);
  expect(domNodes, 'the document stays small however many students there are').toBeLessThan(4000);
  const firstName = await rows.first().locator('td').first().innerText();

  // The total is the roster's size, so a tutor with more than one page can page on; with fewer there is no pager.
  const pager = main.getByRole('navigation', { name: 'Student pages' });
  let paged = false;
  if (await pager.count()) {
    paged = true;
    const before = roster().length;
    await pager.getByRole('button', { name: 'Next' }).click();
    await expect(main).toContainText(/Page 2 of \d+/);
    await expect.poll(() => roster().length).toBe(before + 1);
    expect(roster().at(-1)!.search).toBe('?page=2&pageSize=25');
    expect(await rows.count()).toBeLessThanOrEqual(25);
    expect(await rows.first().locator('td').first().innerText(), 'page 2 shows different students').not.toBe(firstName);
    await pager.getByRole('button', { name: 'Previous' }).click();
    await expect(main).toContainText(/Page 1 of \d+/);
  }

  // Search: one request after a pause in typing, not one per key, and the result comes from the API.
  const before = roster().length;
  await main.getByLabel('Search by name, ID or course').pressSequentially(firstName.slice(0, 9), { delay: 40 });
  await expect.poll(() => roster().length, { timeout: 8000 }).toBeGreaterThan(before);
  await page.waitForTimeout(900);
  expect(roster().length - before, 'a request per keystroke would be 9').toBe(1);
  expect(roster().at(-1)!.search).toContain('q=');
  await expect(main).toContainText(/Showing \d+ of \d+ students\./);
  expect(await rows.count()).toBeLessThanOrEqual(25);
  expect(calls.filter((c) => c.status >= 400), 'no failed API call').toEqual([]);
  record.students = { usableMs, apiCallsOnLoad: calls.length, rosterBytes: roster()[0].bytes, rowsRendered: firstPage, domNodes, paged, searchRequests: roster().length - before };
});

test('a tutor sees only their own students: tutor B’s list shares none with tutor A’s', async ({ browser }) => {
  test.setTimeout(240_000);
  const collect = async (who: string) => {
    const ctx = await browser.newContext({ baseURL: 'http://localhost:3001' });
    const page = await ctx.newPage();
    await login(page, who);
    const calls = capture(page);
    await pace(page);
    await page.goto('/tutor/students');
    await page.getByRole('main').getByRole('heading', { name: 'My students' }).waitFor();
    await settled(page);
    const links = await page.getByRole('main').locator('a[href^="/tutor/students/"]').evaluateAll((as) => as.map((a) => a.getAttribute('href') as string));
    const empty = await page.getByRole('main').getByText('No students are enrolled in your courses yet').count();
    await page.waitForTimeout(500);
    const bad = calls.filter((c) => c.status >= 400);
    await ctx.close();
    return { ids: links.map((h) => h.split('/').pop()!), empty: empty > 0, bad };
  };
  const a = await collect(seed.tutor);
  const b = await collect(seed.tutorB);
  expect(a.bad).toEqual([]); expect(b.bad).toEqual([]);
  expect(a.ids.length).toBeGreaterThan(0);
  expect(b.ids.filter((id) => a.ids.includes(id)), 'tutor B must not see tutor A’s students').toEqual([]);
  record.isolation = { tutorAVisible: a.ids.length, tutorBVisible: b.ids.length, tutorBEmptyState: b.empty, overlap: 0 };
});

test.afterAll(() => {
  mkdirSync(EVIDENCE, { recursive: true });
  writeFileSync(`${EVIDENCE}/e2e-real.json`, JSON.stringify({ note: 'Local web + local API + local PostgreSQL, Edge. Not production latency.', ...record }, null, 1));
});
