import { expect, test, type Page } from '@playwright/test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

/**
 * EDU-TUTOR-VERIFY-001: the verification card in a browser against the REAL API and a throwaway PostgreSQL. No mocks.
 * Skipped unless E2E_REAL_API=1 and E2E_VERIFY_SEED names a seed JSON of SYNTHETIC accounts ({ api, password, admin, ready,
 * incomplete, second, student }, made by a prepare script) on a database that is safe to write to. The web app must have been
 * built with API_URL pointing at that API. Reviewer decisions are sent to the real admin API; the admin screen is not exercised.
 * Results go to docs/evidence/EDU-TUTOR-VERIFY-001/e2e-real.json.
 */
test.skip(process.env.E2E_REAL_API !== '1' || !process.env.E2E_VERIFY_SEED, 'Needs E2E_REAL_API=1 and E2E_VERIFY_SEED');
test.describe.configure({ mode: 'serial' });

type Who = { email: string; id: string; tutorId: string };
const seed = JSON.parse(process.env.E2E_VERIFY_SEED ? readFileSync(process.env.E2E_VERIFY_SEED, 'utf8') : '{}') as { api: string; password: string; admin: Who; ready: Who; incomplete: Who; second: Who; student: Who };
const EVIDENCE = '../../docs/evidence/EDU-TUTOR-VERIFY-001';
const record: Record<string, unknown> = {};

// /identity/refresh is limited to 20 a minute per client, so hard loads are spaced like a person's would be.
let lastHardLoad = 0;
const pace = async (page: Page, gap = 3300) => { const wait = lastHardLoad + gap - Date.now(); if (wait > 0) await page.waitForTimeout(wait); lastHardLoad = Date.now(); };
async function login(page: Page, who: Who) {
  await pace(page);
  await page.goto('/login');
  await page.getByLabel('Email or Mobile').fill(who.email);
  await page.getByLabel('Password', { exact: true }).fill(seed.password);
  await page.getByRole('button', { name: 'Log In' }).click();
  await page.waitForURL(/\/(tutor|student)\//);
  await page.waitForLoadState('networkidle');
}
const openProfile = async (page: Page) => {
  await pace(page);
  await page.goto('/tutor/profile');
  await expect(page.getByTestId('verification-phase')).toBeVisible({ timeout: 30_000 });
};
// One administrator login for the whole file: sign-in is rate limited (10 a minute per client), and a token lasts 15 minutes.
let cachedAdminToken: string | undefined;
const adminToken = async () => {
  if (cachedAdminToken) return cachedAdminToken;
  const r = await fetch(`${seed.api}/api/v1/identity/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ identifier: seed.admin.email, password: seed.password }) });
  const body = (await r.json()) as { data?: { accessToken: string } | null; error?: { message?: string } };
  if (!body.data) throw new Error(`administrator sign-in failed: ${r.status} ${body.error?.message ?? ''}`);
  cachedAdminToken = body.data.accessToken;
  return cachedAdminToken;
};
const decide = async (action: string, who: Who, body: object) => {
  const r = await fetch(`${seed.api}/api/v1/admin/tutors/${who.tutorId}/${action}`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${await adminToken()}` }, body: JSON.stringify(body) });
  expect(r.status).toBe(201);
};
const phase = (page: Page) => page.getByTestId('verification-phase');
const mine = (page: Page, calls: string[]) => page.on('request', (r) => { const u = new URL(r.url()); if (u.pathname.startsWith('/api/')) calls.push(`${r.method()} ${u.pathname.replace('/api/v1', '')}`); });

test('a tutor with a missing requirement sees what is missing and cannot submit', async ({ page }) => {
  await login(page, seed.incomplete);
  await openProfile(page);
  await expect(phase(page)).toContainText('Not submitted for verification');
  await expect(page.getByTestId('requirement-professionalDisplayName_and_headline')).toHaveAttribute('data-met', 'true');
  for (const code of ['tutor_categories', 'qualifications', 'subject_expertise', 'teaching_languages', 'verification_documents']) {
    await expect(page.getByTestId(`requirement-${code}`)).toHaveAttribute('data-met', 'false');
  }
  await expect(page.getByRole('button', { name: /Submit for Verification/ })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Complete Profile' })).toBeVisible();
  record.incomplete = { phase: await phase(page).getAttribute('data-phase'), submitButton: 0 };
});

test('a complete tutor submits once, sees it pending, and a refresh does not submit again', async ({ page }) => {
  test.setTimeout(120_000);
  await login(page, seed.ready);
  const calls: string[] = [];
  mine(page, calls);
  await openProfile(page);
  await expect(phase(page)).toContainText('Not submitted for verification');
  const submit = page.getByRole('button', { name: 'Submit for Verification' });
  await expect(submit).toBeDisabled();
  await page.getByLabel(/I confirm that the information/).check();
  await submit.dblclick();
  await expect(phase(page)).toContainText('Verification pending', { timeout: 30_000 });
  await expect(phase(page)).toContainText('Submitted on');
  expect(calls.filter((c) => c === 'POST /tutors/me/submit')).toHaveLength(1);
  await expect(page.getByRole('button', { name: /Submit|Resubmit/ })).toHaveCount(0);
  await openProfile(page);
  await expect(phase(page)).toContainText('Verification pending');
  expect(calls.filter((c) => c === 'POST /tutors/me/submit')).toHaveLength(1);
  const token = await adminToken();
  const list = await (await fetch(`${seed.api}/api/v1/admin/tutors/applications?status=SUBMITTED`, { headers: { authorization: `Bearer ${token}` } })).json() as { data: { applications: { id: string }[] } };
  expect(list.data.applications.map((a) => a.id)).toContain(seed.ready.tutorId);
  record.submit = { submitRequests: calls.filter((c) => c === 'POST /tutors/me/submit').length, adminQueueContainsTutor: true };
});

test('changes required: the reviewer\'s message is shown, their own notes are not, and the tutor resubmits', async ({ page }) => {
  test.setTimeout(120_000);
  await decide('request-information', seed.ready, { reviewNotes: 'INTERNAL-NOTE-ONLY-FOR-REVIEWERS', additionalInformationRequested: 'Please add your teaching licence.' });
  await login(page, seed.ready);
  await openProfile(page);
  await expect(phase(page)).toContainText('Changes required');
  await expect(page.getByTestId('reviewer-message')).toContainText('Please add your teaching licence.');
  expect(await page.content()).not.toContain('INTERNAL-NOTE-ONLY-FOR-REVIEWERS');
  await page.getByLabel(/I confirm that the information/).check();
  await page.getByRole('button', { name: 'Resubmit for Verification' }).click();
  await expect(phase(page)).toContainText('Verification pending', { timeout: 30_000 });
  await expect(page.getByTestId('reviewer-message')).toHaveCount(0);
});

test('rejected, then corrected and resubmitted, then verified', async ({ page }) => {
  test.setTimeout(120_000);
  await decide('reject', seed.ready, { reviewNotes: 'INTERNAL-REJECT-NOTE', additionalInformationRequested: 'The licence does not match your name.' });
  await login(page, seed.ready);
  await openProfile(page);
  await expect(phase(page)).toContainText('Not approved');
  await expect(page.getByTestId('reviewer-message')).toContainText('The licence does not match your name.');
  expect(await page.content()).not.toContain('INTERNAL-REJECT-NOTE');
  await page.getByLabel(/I confirm that the information/).check();
  await page.getByRole('button', { name: 'Resubmit for Verification' }).click();
  await expect(phase(page)).toContainText('Verification pending', { timeout: 30_000 });

  await decide('approve', seed.ready, { reviewNotes: 'ok' });
  await openProfile(page);
  await expect(phase(page)).toContainText('Verified');
  await expect(phase(page)).toContainText('Verified on');
  await expect(page.getByRole('button', { name: /Submit|Resubmit/ })).toHaveCount(0);
  await expect(page.getByTestId('reviewer-message')).toHaveCount(0);
  record.verified = { phase: await phase(page).getAttribute('data-phase') };
});

test('another tutor sees only their own status, and a visitor and a student get no tutor profile', async ({ page, browser }) => {
  test.setTimeout(120_000);
  await login(page, seed.second);
  await openProfile(page);
  await expect(phase(page)).toContainText('Verification pending');
  await expect(phase(page)).not.toContainText(/Verified on/);
  expect(await page.content()).not.toContain('The licence does not match');

  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto('/tutor/profile');
  await visitor.waitForURL(/\/login/);

  const learner = await (await browser.newContext()).newPage();
  await login(learner, seed.student);
  await pace(learner);
  await learner.goto('/tutor/profile');
  await learner.waitForURL(/\/student\//);
  record.access = { visitorEndsAt: new URL(visitor.url()).pathname, studentEndsAt: new URL(learner.url()).pathname, secondTutorPhase: 'PENDING' };
});

test.afterAll(() => {
  mkdirSync(EVIDENCE, { recursive: true });
  writeFileSync(`${EVIDENCE}/e2e-real.json`, JSON.stringify({ note: 'Local throwaway PostgreSQL and local API; synthetic accounts. Not production.', ...record }, null, 2));
});
