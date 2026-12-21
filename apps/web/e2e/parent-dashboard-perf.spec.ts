import { mkdirSync, writeFileSync } from 'node:fs';
import { test } from '@playwright/test';
import { ALL, ASHA, child, open } from './support/parent-mock';

// EDU-PAR-005: before/after measurements of /parent/dashboard under the same conditions: the mocked parent API with a fixed
// 150 ms answer time, a cold browser context, one linked child with everything shared. Run with PAR005_PHASE=before|after.
// This measures the page's own behaviour (requests, render timing, script weight). It does NOT measure the real API.
const PHASE = process.env.PAR005_PHASE;
const OUT = '../../docs/evidence/EDU-PAR-005/measurements';
const LATENCY = 150;
const RUNS = 3;

test.skip(!PHASE, 'Measurement only: set PAR005_PHASE=before|after');

for (const [width, height, label] of [[1440, 1000, 'desktop'], [390, 844, 'mobile']] as const) {
  test(`measure ${PHASE} ${label}`, async ({ browser }) => {
    test.setTimeout(120_000);
    const runs: Record<string, unknown>[] = [];
    for (let i = 0; i < RUNS; i++) {
      const context = await browser.newContext({ viewport: { width, height } });
      const page = await context.newPage();
      const consoleErrors: string[] = [];
      const failed: string[] = [];
      page.on('console', (m) => m.type() === 'error' && consoleErrors.push(m.text()));
      page.on('pageerror', (e) => consoleErrors.push(e.message));
      page.on('requestfailed', (r) => failed.push(r.url()));
      page.on('response', (r) => r.status() >= 400 && r.url().includes('/api/v1/') && failed.push(`${r.status()} ${new URL(r.url()).pathname}`));
      const { seen } = await open(page, { latencyMs: LATENCY });
      const heading = page.getByRole('heading', { name: /Welcome, Meera/ });
      await heading.waitFor();
      const firstRender = await page.evaluate(() => Math.round(performance.now()));
      await page.waitForLoadState('networkidle');
      const idle = await page.evaluate(() => Math.round(performance.now()));
      const js = await page.evaluate(() => {
        const entries = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
        const scripts = entries.filter((e) => e.initiatorType === 'script' || e.name.endsWith('.js'));
        return { scripts: scripts.length, transferBytes: scripts.reduce((n, e) => n + (e.transferSize || 0), 0), decodedBytes: scripts.reduce((n, e) => n + (e.decodedBodySize || 0), 0) };
      });
      const api = seen.filter((p) => !p.startsWith('/identity/refresh'));
      const counts = new Map<string, number>();
      for (const p of api) counts.set(p, (counts.get(p) ?? 0) + 1);
      const height2 = await page.evaluate(() => document.documentElement.scrollHeight);
      runs.push({
        apiRequests: seen.length, apiRequestsExcludingSessionRefresh: api.length, requests: api,
        duplicates: [...counts].filter(([, n]) => n > 1).map(([p, n]) => `${p} x${n}`),
        firstMeaningfulRenderMs: firstRender, networkIdleMs: idle, js, pageHeightPx: height2, consoleErrors, failed,
      });
      await context.close();
    }
    mkdirSync(OUT, { recursive: true });
    writeFileSync(`${OUT}/${PHASE}-${label}.json`, JSON.stringify({ phase: PHASE, viewport: `${width}x${height}`, latencyMs: LATENCY, runs }, null, 2));
  });
}

test(`measure ${PHASE} per-panel opening (desktop)`, async ({ browser }) => {
  test.skip(PHASE !== 'after', 'The before state has no panels to open');
  test.setTimeout(120_000);
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage();
  const { seen } = await open(page, { latencyMs: LATENCY, children: [child(ASHA, 'Asha Iyer', [...ALL, 'VIEW_FEES'])] });
  await page.getByRole('heading', { name: /Welcome, Meera/ }).waitFor();
  await page.waitForLoadState('networkidle');
  const rows: Record<string, unknown>[] = [];
  const main = page.getByRole('main');
  for (const title of ['Academic progress', 'Learning information', 'Notifications', 'Attendance', 'Fees & payments', 'Messages', 'Academic progress', 'Notifications']) {
    const from = seen.length;
    const t0 = Date.now();
    await main.getByRole('button', { name: title, exact: true }).click();
    const region = main.getByRole('region', { name: `${title} details` });
    await region.waitFor();
    await region.locator('[role="status"]').waitFor({ state: 'detached', timeout: 5000 }).catch(() => undefined);
    const ms = Date.now() - t0;
    // The networkidle load state resolves once per page, so wait for a quiet period longer than the API latency instead.
    let last = -1;
    while (seen.length !== last) { last = seen.length; await page.waitForTimeout(LATENCY * 3); }
    const added = seen.slice(from);
    // Clicking a panel can scroll the page, which brings the detail sections below into view: those load on scroll, not because of the panel.
    const isDetailSection = (p: string) => /children\/assignments|academic-record|attendance\/monthly/.test(p) || (p.includes('classes/summary') && title !== 'Learning information' && rows.some((r) => r.opened === 'Learning information'));
    rows.push({ opened: title, panelRequests: added.filter((p) => !isDetailSection(p)), detailSectionRequestsFromScroll: added.filter(isDetailSection), panelRequestCount: added.filter((p) => !isDetailSection(p)).length, millisecondsToContent: ms });
  }
  mkdirSync(OUT, { recursive: true });
  writeFileSync(`${OUT}/after-per-panel.json`, JSON.stringify({ phase: PHASE, latencyMs: LATENCY, note: 'The last two rows reopen Academic progress and Notifications: they must add 0 panel requests.', rows }, null, 2));
  await context.close();
});
