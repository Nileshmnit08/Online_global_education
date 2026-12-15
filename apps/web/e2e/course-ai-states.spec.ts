import { expect, test, type Page } from '@playwright/test';

/**
 * EDU-COURSE-004 UI states: loading, error, retry, cancel, regenerate, accept, edit, replace-protection and "AI unavailable".
 * EVERY response from /course-ai in this file is a MOCK. This proves the browser behaviour, not the AI and not the backend.
 * (The backend is covered by the real-database API tests; the real-API browser run is course-ai-real.spec.ts.)
 */
const EVIDENCE = '../../docs/evidence/EDU-COURSE-004';
const wrap = (data: unknown) => ({ json: { data, meta: {}, error: null } });

const description = {
  overview: 'MOCK overview of the course for learners.', objectives: ['MOCK objective one', 'MOCK objective two'],
  targetAudience: 'MOCK audience of beginners', prerequisites: ['MOCK prerequisite'], learningOutcomes: ['MOCK outcome A', 'MOCK outcome B'], suggestedDurationHours: 9,
};

interface Opts { available?: boolean; simulated?: boolean; generate?: (n: number) => { status: number; body: unknown; delayMs?: number } }

async function setup(page: Page, o: Opts = {}) {
  let calls = 0;
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => localStorage.setItem('edu.session', '1'));
  await page.route('**/api/v1/**', async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname.replace('/api/v1', '');
    if (path === '/identity/refresh') return route.fulfill(wrap({ accessToken: 't', expiresInSeconds: 900, user: { id: 'tutor-1', email: 't@example.test', roles: ['TUTOR'], fullName: 'Kirti Sharma' } }));
    if (path === '/users/me/profile') return route.fulfill(wrap({ profile: { preferredLanguage: null } }));
    if (path === '/tutors/me/courses/options') {
      return route.fulfill(wrap({
        hasProfile: true, hasExpertise: true,
        expertise: [{ id: 'exp-1', subjectId: '11111111-1111-4111-8111-111111111111', subjectName: 'Mathematics', educationLevelId: null, educationLevelName: null, experienceYears: 6, expertiseDescription: null }],
        educationLevels: [{ id: 'lvl-10', name: 'Grade 10' }], languages: ['en'],
      }));
    }
    if (path === '/tutors/me/course-ai/status') return route.fulfill(wrap({ available: o.available ?? true, provider: o.simulated ? 'simulated' : 'mock', simulated: o.simulated ?? false }));
    if (path.startsWith('/tutors/me/course-ai/generate/')) {
      const r: { status: number; body: unknown; delayMs?: number } = (o.generate ?? (() => ({ status: 200, body: { kind: 'description', draft: description, provider: 'mock', simulated: false } })))(++calls);
      if (r.delayMs) await new Promise((res) => setTimeout(res, r.delayMs));
      return route.fulfill({ status: r.status, json: r.body });
    }
    return route.fulfill(wrap({ items: [], unreadCount: 0, notifications: [] }));
  });
  return { errors, calls: () => calls };
}

const fail = (status: number, code: string) => ({ status, body: { data: null, meta: {}, error: { code, message: 'x' } } });
const ok = (kind: string, draft: unknown) => ({ status: 200, body: { data: { kind, draft, provider: 'mock', simulated: false }, meta: {}, error: null } });

async function toInfo(page: Page) {
  await page.goto('/tutor/courses/new');
  await page.getByRole('button', { name: '2. Course Information' }).click();
}
const desc = (page: Page) => page.getByLabel(/Description \(min 20/);

test.use({ viewport: { width: 1366, height: 900 } });

test('AI unavailable: clear notice, AI buttons disabled, the builder still works by hand', async ({ page }) => {
  const { errors } = await setup(page, { available: false });
  await toInfo(page);
  await expect(page.getByTestId('ai-unavailable')).toContainText('not set up');
  await expect(page.getByRole('button', { name: 'Generate course description' })).toBeDisabled();
  await page.getByLabel('Course title *').fill('Manual course');
  await desc(page).fill('Written entirely by the tutor without any AI help.');
  await expect(desc(page)).toHaveValue(/entirely by the tutor/);
  await page.screenshot({ path: `${EVIDENCE}/08-ai-provider-unavailable.png`, fullPage: true });
  expect(errors).toEqual([]);
});

test('provider error shows a message, leaves the course alone and retry recovers', async ({ page }) => {
  const { errors } = await setup(page, { generate: (n) => (n === 1 ? fail(502, 'AI_BAD_RESPONSE') : ok('description', description)) });
  await toInfo(page);
  await desc(page).fill('My own description that must survive.');
  await page.getByRole('button', { name: 'Generate course description' }).click();
  await expect(page.getByTestId('ai-error')).toContainText('nothing was changed');
  await expect(page.getByTestId('ai-error')).toContainText('Your course was not changed');
  await expect(desc(page)).toHaveValue('My own description that must survive.');
  await page.screenshot({ path: `${EVIDENCE}/09-ai-error-state.png`, fullPage: true });
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByTestId('ai-preview')).toBeVisible();
  expect(errors).toEqual([]);
});

test.describe('error messages', () => {
  for (const [status, code, text] of [[429, 'AI_RATE_LIMITED', 'busy'], [504, 'AI_TIMEOUT', 'too long'], [503, 'AI_UNAVAILABLE', 'unavailable right now']] as const) {
    test(`${code}`, async ({ page }) => {
      await setup(page, { generate: () => fail(status, code) });
      await toInfo(page);
      await page.getByRole('button', { name: 'Generate learning objectives' }).click();
      await expect(page.getByTestId('ai-error')).toContainText(text);
    });
  }
});

test('cancel while loading discards the late answer', async ({ page }) => {
  await setup(page, { generate: () => ({ ...ok('description', description), delayMs: 1500 }) });
  await toInfo(page);
  await page.getByRole('button', { name: 'Generate course description' }).click();
  await expect(page.getByTestId('ai-loading')).toContainText('Drafting with AI');
  await page.screenshot({ path: `${EVIDENCE}/10-ai-loading-state.png`, fullPage: true });
  await page.getByRole('button', { name: 'Cancel' }).click();
  await page.waitForTimeout(2200);
  await expect(page.getByTestId('ai-preview')).toHaveCount(0);
  await expect(desc(page)).toHaveValue('');
});

test('preview is editable; cancel changes nothing; accept keeps the tutor text; replace needs an explicit choice', async ({ page }) => {
  let n = 0;
  const { errors } = await setup(page, { generate: () => ok('description', { ...description, overview: `MOCK overview number ${++n} for learners.` }) });
  await toInfo(page);
  await desc(page).fill('Tutor wrote this first.');

  // Cancel from the preview: nothing is added.
  await page.getByRole('button', { name: 'Generate course description' }).click();
  await expect(page.getByTestId('ai-preview')).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(desc(page)).toHaveValue('Tutor wrote this first.');

  // Edit then accept (default = append): both texts present, the edit is what was added.
  await page.getByRole('button', { name: 'Generate course description' }).click();
  const overview = page.getByTestId('ai-preview').getByLabel('Overview');
  await expect(overview).toHaveValue(/number 2/);
  await overview.fill('Edited by the tutor in the preview.');
  await page.screenshot({ path: `${EVIDENCE}/11-tutor-editing-generated-content.png`, fullPage: true });
  await expect(page.getByLabel('Add the AI draft after my text (my text is kept)')).toBeChecked();
  await page.getByRole('button', { name: 'Accept' }).click();
  await expect(page.getByTestId('ai-done')).toBeVisible();
  await expect(desc(page)).toHaveValue(/^Tutor wrote this first\.\n\nEdited by the tutor in the preview\./);
  await page.getByRole('button', { name: '3. Learning Outcomes' }).click();
  await expect(page.getByPlaceholder('Learning outcome 1')).toHaveValue('MOCK objective one');
  await page.getByRole('button', { name: '2. Course Information' }).click();

  // Regenerate gives a fresh draft; replace only when explicitly chosen.
  await page.getByRole('button', { name: 'Generate course description' }).click();
  await expect(page.getByTestId('ai-preview').getByLabel('Overview')).toHaveValue(/number 3/);
  await page.getByRole('button', { name: 'Regenerate' }).click();
  await expect(page.getByTestId('ai-preview').getByLabel('Overview')).toHaveValue(/number 4/);
  await page.getByLabel('Replace my text with the AI draft').check();
  await page.getByRole('button', { name: 'Accept' }).click();
  await expect(desc(page)).toHaveValue(/number 4/);
  await expect(desc(page)).not.toHaveValue(/Tutor wrote this first/);
  expect(errors).toEqual([]);
});

test('curriculum accept keeps tutor modules and replaces only the untouched starter module', async ({ page }) => {
  const curriculum = { modules: [{ title: 'MOCK module X', description: 'd', learningOutcomes: ['o'], lessons: [{ title: 'MOCK lesson X1', objective: 'Learn X1', durationMinutes: 20 }] }] };
  await setup(page, { generate: () => ok('curriculum', curriculum) });
  await page.goto('/tutor/courses/new');
  await page.getByRole('button', { name: '4. Curriculum Builder' }).click();
  // The untouched starter module is replaced.
  await page.getByRole('button', { name: 'Generate curriculum' }).click();
  await page.getByTestId('ai-preview').getByLabel('Generated module 1 title').fill('MOCK module X (edited)');
  await page.getByRole('button', { name: 'Accept' }).click();
  await expect(page.getByLabel('Module 1 title')).toHaveValue('MOCK module X (edited)');
  await expect(page.getByLabel('Module 2 title')).toHaveCount(0);
  await page.screenshot({ path: `${EVIDENCE}/12-curriculum-accepted.png`, fullPage: true });
  // Now the tutor edits the module; a second accept appends and keeps it.
  await page.getByLabel('Module 1 title').fill('Tutor module kept');
  await page.getByRole('button', { name: 'Generate curriculum' }).click();
  await page.getByRole('button', { name: 'Accept' }).click();
  await expect(page.getByLabel('Module 1 title')).toHaveValue('Tutor module kept');
  await expect(page.getByLabel('Module 2 title')).toHaveValue('MOCK module X');
});

test('lesson content that would exceed the storage limit cannot be accepted', async ({ page }) => {
  const lesson = { introduction: 'i'.repeat(600), explanation: 'e'.repeat(1700), examples: ['x'.repeat(300)], keyConcepts: ['k', 'k2'], summary: 's'.repeat(400), practiceActivities: ['p'], revisionPoints: ['r'] };
  await setup(page, { generate: () => ok('lesson', lesson) });
  await page.goto('/tutor/courses/new');
  await page.getByRole('button', { name: '4. Curriculum Builder' }).click();
  await page.getByLabel('Lesson 1 content').fill('z'.repeat(2500));
  await page.getByRole('button', { name: 'Generate lesson content' }).click();
  await page.getByLabel('Add the AI draft after my text (my text is kept)').check();
  await expect(page.getByTestId('ai-preview')).toContainText('too long');
  await expect(page.getByRole('button', { name: 'Accept' })).toBeDisabled();
  await page.getByLabel('Replace my text with the AI draft').check();
  await expect(page.getByRole('button', { name: 'Accept' })).toBeEnabled();
});

test('mobile layout: assistant usable at 390px without horizontal scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setup(page, { simulated: true, generate: () => ok('description', description) });
  await toInfo(page);
  await expect(page.getByTestId('ai-simulated')).toBeVisible();
  await page.getByRole('button', { name: 'Generate course description' }).click();
  await expect(page.getByTestId('ai-preview')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  await page.screenshot({ path: `${EVIDENCE}/13-mobile-mocked-preview.png`, fullPage: true });
});
