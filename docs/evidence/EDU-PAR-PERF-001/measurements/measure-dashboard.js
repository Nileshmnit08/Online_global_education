// LOCAL ONLY. Loads /parent/dashboard as a signed-in parent and records every /api/v1 request (method, path, status,
// start offset, duration), the time until the page's main sections are ready, repeated requests, and whether any
// request keeps firing over a 45 s watch window. Usage: node measure-dashboard.js <label> [email]
const fs = require('fs');
const path = require('path');
const { chromium } = require(require.resolve('playwright', { paths: ['d:/Online_Global_Tution/apps/web'] }));
const label = process.argv[2] ?? 'run';
const email = process.argv[3] ?? 'visit1991@gmail.com';
const creds = JSON.parse(fs.readFileSync(path.join(__dirname, 'local-creds.json'), 'utf8'));
const WATCH_MS = Number(process.env.WATCH_MS ?? 45_000);

(async () => {
  const browser = await chromium.launch({ channel: 'msedge' });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, baseURL: 'http://localhost:3001' });
  const page = await context.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 160)); });

  await page.goto('/login');
  await page.getByLabel('Email or Mobile').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(creds[email].password);
  await page.getByRole('button', { name: 'Log In' }).click();
  await page.waitForURL(/\/parent\//);

  // Measure a fresh navigation to the dashboard (the login redirect may already have started some calls).
  await page.goto('about:blank');
  await fetch('http://127.0.0.1:55440/reset').catch(() => {});
  const reqs = [];
  const t0 = Date.now();
  const starts = new Map();
  page.on('request', (r) => { if (r.url().includes('/api/v1/')) starts.set(r, Date.now()); });
  const done = (r, status) => {
    if (!starts.has(r)) return;
    const u = new URL(r.url());
    reqs.push({ method: r.method(), path: u.pathname.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, ':id') + (u.search ? u.search.replace(/timezone=[^&]+/, 'timezone=…') : ''), status, startMs: starts.get(r) - t0, ms: Date.now() - starts.get(r) });
    starts.delete(r);
  };
  page.on('requestfinished', async (r) => done(r, (await r.response())?.status() ?? 0));
  page.on('requestfailed', (r) => done(r, 'FAILED ' + (r.failure()?.errorText ?? '')));

  await page.goto('/parent/dashboard');
  const mark = {};
  const waitFor = async (name, locator) => {
    try { await locator.waitFor({ state: 'visible', timeout: 60_000 }); mark[name] = Date.now() - t0; } catch { mark[name] = 'NOT READY in 60 s'; }
  };
  await Promise.all([
    waitFor('family composition', page.getByTestId('family-composition')),
    waitFor('academic progress card', page.getByRole('progressbar').first()),
    waitFor('exam results', page.getByTestId('exam-result').first()),
    waitFor('monthly attendance', page.getByTestId('month-rate').or(page.getByText(/^No classes marked in/)).first()),
    waitFor('tutor feedback', page.getByTestId('tutor-feedback').first()),
    waitFor('announcements', page.getByTestId('announcement').first()),
  ]);
  const readyAt = Date.now() - t0;
  const before = reqs.length;
  await page.waitForTimeout(WATCH_MS);
  const roundTrips = await fetch('http://127.0.0.1:55440/').then((r) => r.text()).catch(() => 'n/a');

  const byPath = {};
  for (const r of reqs) (byPath[r.path] ??= []).push(r);
  const lines = [];
  lines.push(`# ${label}  (${new Date().toISOString()})`);
  lines.push(`sections ready: ${JSON.stringify(mark)}`);
  lines.push(`all sections ready at ${readyAt} ms; API requests by then: ${before}; after a further ${WATCH_MS / 1000} s idle: ${reqs.length} (extra ${reqs.length - before})`);
  lines.push(`DB round trips (client->server packets through the latency proxy) during load + watch: ${roundTrips}`);
  lines.push(`still pending at end: ${starts.size}`);
  lines.push('requests (start ms, duration ms, status, path):');
  for (const r of reqs.sort((a, b) => a.startMs - b.startMs)) lines.push(`  ${String(r.startMs).padStart(6)}  ${String(r.ms).padStart(6)}  ${String(r.status).padEnd(4)} ${r.method} ${r.path}`);
  lines.push('repeated paths: ' + JSON.stringify(Object.fromEntries(Object.entries(byPath).filter(([, v]) => v.length > 1).map(([k, v]) => [k, v.length]))));
  lines.push('console errors: ' + (errors.length ? errors.join(' | ') : 'none'));
  const out = lines.join('\n') + '\n';
  fs.writeFileSync(path.join(__dirname, `measure-${label}.txt`), out);
  console.log(out);
  await browser.close();
})().catch((e) => { console.log('ERROR', e.message); process.exit(1); });
