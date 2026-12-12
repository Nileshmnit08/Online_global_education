import { expect, test, type Page, type Route } from '@playwright/test';

// Registration failure messages (mocked responses) and, against a disposable backend, real registration.

async function fillForm(page: Page, role: 'Student' | 'Tutor' | 'Parent', email: string) {
  await page.goto('/register');
  await page.getByText(role, { exact: true }).click();
  await page.getByLabel('Full Name').fill('Test Person');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill('Longenough1!');
  await page.getByLabel('Confirm Password', { exact: true }).fill('Longenough1!');
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: `Register as ${role}` }).click();
}

const noSession = (route: Route) => route.fulfill({ status: 401, json: { data: null, error: { code: 'X', message: 'No session' } } });
const alertText = (page: Page) => page.getByRole('alert').first();

test.describe('registration failures', () => {
  test.beforeEach(async ({ page }) => {
    await page.route('**/api/v1/identity/refresh', noSession);
  });

  const cases: Array<[string, (route: Route) => Promise<void>, string | RegExp]> = [
    ['database unavailable', (r) => r.fulfill({ status: 503, json: { data: null, error: { code: 'DATABASE_UNAVAILABLE', message: 'Database service is currently unavailable' } } }), /database is temporarily unavailable/],
    ['proxy cannot reach the API (plain 404)', (r) => r.fulfill({ status: 404, contentType: 'text/plain', body: 'The page could not be found\n\nDNS_HOSTNAME_RESOLVED_PRIVATE' }), 'The service could not be reached right now. Please try again later.'],
    ['gateway error (plain 502)', (r) => r.fulfill({ status: 502, contentType: 'text/plain', body: 'Bad Gateway' }), 'The service could not be reached right now. Please try again later.'],
    ['duplicate email', (r) => r.fulfill({ status: 409, json: { data: null, error: { code: 'CONFLICT', message: 'An account with this email already exists' } } }), 'An account with this email already exists'],
    ['invalid data from the API', (r) => r.fulfill({ status: 400, json: { data: null, error: { code: 'BAD_REQUEST', message: 'Validation failed', details: ['password must be longer than or equal to 8 characters'] } } }), 'password must be longer than or equal to 8 characters'],
    ['unexpected server error', (r) => r.fulfill({ status: 500, json: { data: null, error: { code: 'INTERNAL_SERVER_ERROR', message: 'PrismaClientKnownRequestError at db.internal' } } }), 'The service is unavailable right now. Please try again.'],
    ['network failure', (r) => r.abort('connectionrefused'), 'Cannot reach the server. Check your connection.'],
  ];

  for (const [name, handler, expected] of cases) {
    test(`shows a useful message: ${name}`, async ({ page }) => {
      await page.route('**/api/v1/identity/register', handler);
      await fillForm(page, 'Tutor', 'someone@example.test');
      await expect(alertText(page)).toContainText(expected);
      await expect(page.getByRole('main')).not.toContainText(/Prisma|DNS_HOSTNAME|stack/i);
      await expect(page).toHaveURL(/\/register$/);
    });
  }

  test('sends the chosen role, email and password to the API', async ({ page }) => {
    let body: Record<string, unknown> | null = null;
    await page.route('**/api/v1/identity/register', async (route) => {
      body = route.request().postDataJSON();
      await route.fulfill({ status: 409, json: { data: null, error: { code: 'CONFLICT', message: 'An account with this email already exists' } } });
    });
    await fillForm(page, 'Parent', 'parent@example.test');
    await expect(alertText(page)).toBeVisible();
    expect(body).toEqual({ role: 'PARENT', email: 'parent@example.test', password: 'Longenough1!' });
  });
});

test.describe('registration against a disposable backend', () => {
  test.skip(!process.env.E2E_REGISTER, 'Set E2E_REGISTER=1 to run against a disposable backend');

  const stamp = Date.now();
  for (const [role, home] of [['Student', '/student/dashboard'], ['Tutor', '/tutor/dashboard'], ['Parent', '/parent/dashboard']] as const) {
    test(`registers a ${role} and lands on the right dashboard`, async ({ page }) => {
      await fillForm(page, role, `reg.${role.toLowerCase()}.${stamp}@example.test`);
      await expect(page).toHaveURL(new RegExp(`${home}$`), { timeout: 20_000 });
    });
  }

  test('rejects a second registration with the same email', async ({ page }) => {
    await fillForm(page, 'Student', `reg.student.${stamp}@example.test`);
    await expect(alertText(page)).toContainText('already exists', { timeout: 15_000 });
  });
});
