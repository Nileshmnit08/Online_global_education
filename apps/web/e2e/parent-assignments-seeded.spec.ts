import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

/**
 * EDU-WEB-035 against a real API on a disposable database. Skipped unless E2E_PARENT_ASSIGNMENTS is set.
 * It links two more children to parent@ and changes guardian permissions, so never point it at real data.
 *
 * Expected data: parent@ is linked to student@, who has five assignments (not started, overdue, draft, submitted
 * and graded 8/10). student2@ has one of their own.
 */
test.skip(!process.env.E2E_PARENT_ASSIGNMENTS, 'Set E2E_PARENT_ASSIGNMENTS and E2E_PASSWORD to run against a seeded disposable backend');
test.describe.configure({ mode: 'serial' });

const shots = '../../docs/frontend/screenshots/edu-web-035';
const tokens: Record<string, { token: string; id: string }> = {};

async function signIn(request: APIRequestContext, who: string) {
  if (!tokens[who]) {
    const login = await request.post('/api/v1/identity/login', { data: { identifier: `${who}@example.test`, password: process.env.E2E_PASSWORD } });
    expect(login.ok(), `${who} signs in`).toBeTruthy();
    const { accessToken, user } = (await login.json()).data;
    tokens[who] = { token: accessToken, id: user.id };
  }
  return tokens[who];
}

async function call(request: APIRequestContext, who: string, method: string, path: string, data?: unknown) {
  const { token } = await signIn(request, who);
  const res = await request.fetch(`/api/v1${path}`, { method, data, headers: { Authorization: `Bearer ${token}` } });
  return { status: res.status(), data: (await res.json().catch(() => null))?.data };
}

/** The student allows the parent to see assignments: the platform's existing permission call. */
async function share(request: APIRequestContext, student: string) {
  const guardian = await signIn(request, 'parent');
  const child = await signIn(request, student);
  const res = await call(request, student, 'PUT', `/parents/me/children/${child.id}/permissions`, {
    guardianUserId: guardian.id,
    permissions: [{ permissionCode: 'VIEW_ASSIGNMENTS', permissionStatus: 'GRANTED' }],
  });
  expect(res.status, `${student} shares`).toBe(200);
}

async function link(request: APIRequestContext, student: string) {
  const invite = await call(request, 'parent', 'POST', '/parents/me/invitations', {
    direction: 'PARENT_TO_STUDENT', targetEmail: `${student}@example.test`, relationshipType: 'GUARDIAN',
  });
  const accepted = await call(request, student, 'POST', '/parents/invitations/accept', { invitationToken: invite.data.invitationToken });
  expect((await call(request, student, 'POST', `/parents/relationships/${accepted.data.relationshipId}/verify`, {})).status).toBe(201);
}

async function open(page: Page, path = '/parent/assignments') {
  await page.goto('/login');
  await page.getByLabel('Email or Mobile').fill('parent@example.test');
  await page.getByLabel('Password', { exact: true }).fill(process.env.E2E_PASSWORD ?? '');
  await page.getByRole('button', { name: 'Log In' }).click();
  await expect(page).toHaveURL(/\/parent\/dashboard/);
  await page.waitForLoadState('networkidle');
  if (path !== '/parent/dashboard') await page.getByRole('main').getByRole('link', { name: /Pending Assignments/ }).click();
  await expect(page).toHaveURL(new RegExp(path));
  await expect(page.getByRole('status')).toHaveCount(0);
}

// The figure and its label share a box; the label alone also appears in the list and the filters.
const stat = (page: Page, label: string) => page.getByRole('main').locator('div.min-w-0 > div', { hasText: new RegExp(`^${label}$`) }).locator('..');
const rows = (page: Page) => page.getByRole('list', { name: 'Assignments', exact: true }).getByRole('listitem');

test('a linked parent without the permission is told so and shown no assignment', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);
  await expect(page.getByText('Assignments are not shared with you yet')).toBeVisible();
  await expect(page.getByText('Linear equations')).toHaveCount(0);
  await page.screenshot({ path: `${shots}-not-shared.png`, fullPage: true });
});

test('once shared, the list, figures and filters come from the children’s records', async ({ page, request }) => {
  await share(request, 'student');
  await link(request, 'student2');
  await share(request, 'student2');

  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);
  await expect(rows(page)).toHaveCount(6);
  await expect(stat(page, 'Total assignments')).toContainText('6');
  await expect(stat(page, 'Submitted')).toContainText('1');
  await expect(stat(page, 'Graded')).toContainText('1');
  await expect(stat(page, 'Overdue')).toContainText('1');
  await expect(rows(page).filter({ hasText: 'Warm-up quiz' })).toContainText('8/10 (80%)');
  await expect(rows(page).filter({ hasText: 'Number patterns' })).toContainText('Submitted');
  await expect(rows(page).filter({ hasText: 'Cell diagram' })).toContainText('Overdue');
  await expect(page.getByText('EVALUATOR-PRIVATE-NOTE')).toHaveCount(0);
  await page.screenshot({ path: `${shots}-all-children.png`, fullPage: true });

  const children = page.getByRole('group', { name: 'Choose a child' });
  await expect(children.getByRole('button')).toHaveCount(3);
  const second = (await call(request, 'parent', 'GET', '/parents/me/children/assignments')).data.children.find(
    (c: { summary: { total: number } }) => c.summary.total === 1,
  ).studentName as string;
  await children.getByRole('button', { name: second, exact: true }).click(); // student2 has no profile name
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page)).toContainText('PRIVATE-B titration notes');
  await expect(stat(page, 'Total assignments')).toContainText('1');

  await children.getByRole('button', { name: 'All children' }).click();
  await page.getByRole('button', { name: /^Graded \(1\)/ }).click();
  await expect(rows(page)).toHaveCount(1);
  await page.getByRole('button', { name: /^All \(6\)/ }).click();
  await page.getByLabel('Search by title or course').fill('cell');
  await expect(rows(page)).toHaveCount(1); // by title
  await page.getByLabel('Search by title or course').fill('algebra');
  await expect(rows(page)).toHaveCount(4); // by course
});

test('details show instructions and the released grade, and offer nothing to change', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);
  await page.getByRole('button', { name: /View details of Warm-up quiz/ }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Answer in your own words.');
  await expect(dialog).toContainText('8/10 (80%)');
  await expect(dialog).toContainText('Tutor feedback');
  await expect(dialog.getByRole('button')).toHaveText(['Close']);
  await expect(dialog.locator('input, textarea, select')).toHaveCount(0);
  await page.screenshot({ path: `${shots}-details.png` });
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(dialog).toBeHidden();

  await page.getByRole('button', { name: /View details of Number patterns/ }).click();
  await expect(dialog).toContainText('Not released yet (out of 10)');
  await expect(dialog).not.toContainText('Tutor feedback');
});

test('a child with no assignments has an empty state, and the dashboard uses the same figures', async ({ page, request }) => {
  const email = 'student3@example.test';
  const made = await request.post('/api/v1/identity/register', { data: { email, password: process.env.E2E_PASSWORD, role: 'STUDENT' } });
  expect([201, 409]).toContain(made.status());
  await call(request, 'student3', 'PUT', '/users/me/profile', { firstName: 'Third', lastName: 'Child', displayName: 'Third Child' });
  await link(request, 'student3');
  await share(request, 'student3');

  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, '/parent/dashboard');
  await expect(page.getByRole('main').getByRole('link', { name: /Pending Assignments/ })).toContainText('4');
  const panel = page.locator('section', { has: page.getByRole('heading', { name: 'Children’s assignments' }) }).first();
  await expect(panel).toContainText('Upcoming deadlines');
  await expect(panel).toContainText('Linear equations');
  await expect(panel).toContainText('Recently released grades');
  await expect(panel).toContainText('No assignments');
  await page.screenshot({ path: `${shots}-dashboard.png`, fullPage: true });

  await page.getByRole('main').getByRole('link', { name: /Pending Assignments/ }).click();
  await page.getByRole('group', { name: 'Choose a child' }).getByRole('button', { name: 'Third Child' }).click();
  await expect(page.getByText('No assignments available for this child.')).toBeVisible();
});

test('the page fits a phone screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  await expect(rows(page)).toHaveCount(6);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: `${shots}-mobile.png`, fullPage: true });
});

test('other accounts cannot read the parent view', async ({ request }) => {
  for (const who of ['student', 'tutor']) {
    expect((await call(request, who, 'GET', '/parents/me/children/assignments')).status, who).toBe(403);
  }
  expect((await request.get('/api/v1/parents/me/children/assignments')).status()).toBe(401);
});
