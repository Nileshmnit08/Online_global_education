import { expect, test, type Page } from '@playwright/test';

// EDU-PERF-007: /tutor/progress. The API is mocked with a small in-memory server, so these tests cover the page's own behaviour:
// it asks for one bounded page, never for the whole list, shows the same figures as before, pages through the API,
// and shows loading, empty, failure and retry honestly. Real-backend checks are in tutor-payload-real.spec.ts and the sprint evidence.
type Hit = { method: string; path: string; search: string };
type Opts = { students?: number; failFirst?: number; delayMs?: number; failAlways?: boolean };

const ME = 'u1';
const id = (i: number) => `${String(i).padStart(8, '0')}-aaaa-4bbb-8ccc-dddddddddddd`;
// Student i: completion i % 101, a score for most, "no data" for every 7th student.
const student = (i: number) => (i % 7 === 0
  ? { studentId: id(i), overallCategory: null, overallPerformanceScore: null, courseCompletionPercentage: null }
  : { studentId: id(i), overallCategory: i % 2 ? 'GOOD' : 'EXCELLENT', overallPerformanceScore: 50 + (i % 40), courseCompletionPercentage: i % 101 });

async function start(page: Page, opts: Opts = {}) {
  const hits: Hit[] = [];
  const total = opts.students ?? 60;
  let progressCalls = 0;
  await page.addInitScript(() => localStorage.setItem('edu.session', '1'));
  await page.route('**/api/v1/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname.replace('/api/v1', '');
    hits.push({ method: req.method(), path, search: url.search });
    const send = (status: number, data?: unknown, message?: string) => route.fulfill({ status, json: status < 400 ? { data, meta: {}, error: null } : { data: null, error: { code: 'X', message: message ?? 'Failed' } } });
    if (path === '/identity/refresh') return send(200, { accessToken: 't', expiresInSeconds: 900, user: { id: ME, email: 'x@example.test', mobileNumber: null, accountStatus: 'ACTIVE', roles: ['TUTOR'] } });
    if (path === '/students/me/notifications') return send(200, { unreadCount: 0, notifications: [] });
    if (path === '/analytics/tutors/me/progress') {
      progressCalls++;
      if (opts.delayMs) await new Promise((r) => setTimeout(r, opts.delayMs));
      if (opts.failAlways || progressCalls <= (opts.failFirst ?? 0)) return send(500, undefined, 'boom');
      const pageNo = Number(url.searchParams.get('page') ?? 1); const pageSize = Number(url.searchParams.get('pageSize') ?? 25);
      const items = Array.from({ length: total }, (_, i) => student(i + 1)).slice((pageNo - 1) * pageSize, pageNo * pageSize);
      return send(200, { items, page: pageNo, pageSize, total });
    }
    return send(404, undefined, 'Not mocked');
  });
  return { hits };
}
const main = (page: Page) => page.getByRole('main');
const rows = (page: Page) => main(page).getByRole('row').filter({ has: page.getByRole('cell') });
const loaded = async (page: Page) => expect(page.getByRole('status').filter({ hasText: /^Loading/ })).toHaveCount(0, { timeout: 20000 });
const progressHits = (hits: Hit[]) => hits.filter((h) => h.path === '/analytics/tutors/me/progress');

test.describe('tutor progress page', () => {
  test('asks for one page of 25, shows 25 rows with the same wording as before, and never asks for the whole list', async ({ page }) => {
    const { hits } = await start(page);
    await page.goto('/tutor/progress');
    await expect(main(page).getByRole('heading', { name: 'My students' })).toBeVisible();
    await loaded(page);
    expect(progressHits(hits).map((h) => h.search)).toEqual(['?page=1&pageSize=25']);
    expect(hits.filter((h) => h.path === '/analytics/tutors/me/students'), 'the full overview list is not requested').toEqual([]);
    await expect(rows(page)).toHaveCount(25);
    await expect(main(page).getByRole('columnheader')).toHaveText(['Student', 'Category', 'Performance', 'Completion']);
    // student 1: GOOD, score 51, 1 %
    await expect(rows(page).first()).toContainText('00000001');
    await expect(rows(page).first()).toContainText('GOOD');
    await expect(rows(page).first()).toContainText('51');
    await expect(rows(page).first()).toContainText('1%');
    // student 7 has nothing recorded: not zero
    const seventh = rows(page).nth(6);
    await expect(seventh).toContainText('Not enough data');
    await expect(seventh.getByRole('cell').nth(2)).toHaveText('—');
    await expect(seventh.getByRole('cell').nth(3)).toHaveText('—');
    expect(hits.filter((h) => h.method !== 'GET' && !h.path.startsWith('/identity/'))).toEqual([]);
  });

  test('pages through the API: Next asks for page 2, Previous returns to a cached page 1 without asking again', async ({ page }) => {
    const { hits } = await start(page, { students: 60 });
    await page.goto('/tutor/progress');
    await loaded(page);
    const pager = main(page).getByRole('navigation', { name: 'Student pages' });
    await expect(pager).toContainText('Page 1 of 3 · 60 students');
    await expect(pager.getByRole('button', { name: 'Previous' })).toBeDisabled();
    await pager.getByRole('button', { name: 'Next' }).click();
    await expect(pager).toContainText('Page 2 of 3');
    await expect(rows(page).first()).toContainText('00000026');
    await expect.poll(() => progressHits(hits).length).toBe(2);
    await pager.getByRole('button', { name: 'Next' }).click();
    await expect(pager).toContainText('Page 3 of 3');
    await expect(rows(page)).toHaveCount(10);
    await expect(pager.getByRole('button', { name: 'Next' })).toBeDisabled();
    await pager.getByRole('button', { name: 'Previous' }).click();
    await pager.getByRole('button', { name: 'Previous' }).click();
    await expect(pager).toContainText('Page 1 of 3');
    await expect(rows(page)).toHaveCount(25);
    expect(progressHits(hits).map((h) => h.search)).toEqual(['?page=1&pageSize=25', '?page=2&pageSize=25', '?page=3&pageSize=25']);
  });

  test('a short list has no pager; an empty list says so', async ({ page }) => {
    await start(page, { students: 12 });
    await page.goto('/tutor/progress');
    await loaded(page);
    await expect(rows(page)).toHaveCount(12);
    await expect(main(page).getByRole('navigation', { name: 'Student pages' })).toHaveCount(0);
    const empty = await page.context().newPage();
    await start(empty, { students: 0 });
    await empty.goto('/tutor/progress');
    await expect(empty.getByRole('main').getByText('No students linked to you yet')).toBeVisible();
    await expect(empty.getByRole('main').getByRole('row')).toHaveCount(0);
  });

  test('shows the page title at once, then a loading state, while the API is slow', async ({ page }) => {
    await start(page, { delayMs: 1500 });
    await page.goto('/tutor/progress');
    await expect(main(page).getByRole('heading', { name: 'My students' })).toBeVisible();
    await expect(page.getByRole('status').filter({ hasText: /^Loading/ })).toBeVisible();
    await expect(rows(page)).toHaveCount(25, { timeout: 15000 });
  });

  test('a failed request shows the error and Retry loads the page; nothing is invented', async ({ page }) => {
    // The query layer retries a server error once by itself, so the first two answers fail before the error is shown.
    const { hits } = await start(page, { failFirst: 2 });
    await page.goto('/tutor/progress');
    await expect(main(page).getByRole('alert')).toBeVisible();
    await expect(rows(page)).toHaveCount(0);
    await main(page).getByRole('button', { name: 'Try again' }).click();
    await expect(rows(page)).toHaveCount(25);
    await expect(main(page).getByRole('alert')).toHaveCount(0);
    expect(progressHits(hits).length).toBe(3);
  });

  test('a page that keeps failing never shows made-up rows', async ({ page }) => {
    await start(page, { failAlways: true });
    await page.goto('/tutor/progress');
    await expect(main(page).getByRole('alert')).toBeVisible();
    await expect(rows(page)).toHaveCount(0);
  });

  test('a direct visit and a refresh each ask once for page 1', async ({ page }) => {
    const { hits } = await start(page);
    await page.goto('/tutor/progress');
    await loaded(page);
    await expect(rows(page)).toHaveCount(25);
    await page.waitForTimeout(800);
    expect(progressHits(hits)).toHaveLength(1);
    await page.reload();
    await loaded(page);
    await expect(rows(page)).toHaveCount(25);
    await page.waitForTimeout(800);
    expect(progressHits(hits)).toHaveLength(2);
  });

  test('1,000+ students: still one page of rows in the document', async ({ page }) => {
    await start(page, { students: 3330 });
    await page.goto('/tutor/progress');
    await loaded(page);
    await expect(rows(page)).toHaveCount(25);
    await expect(main(page).getByRole('navigation', { name: 'Student pages' })).toContainText('Page 1 of 134 · 3330 students');
    expect(await page.evaluate(() => document.querySelectorAll('*').length)).toBeLessThan(1500);
  });

  test('fits a 390px screen', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await start(page);
    await page.goto('/tutor/progress');
    await loaded(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  });
});
