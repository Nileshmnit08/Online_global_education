import { expect, test, type Page } from '@playwright/test';

/**
 * EDU-WEB-020 failure states, with the API mocked: what the screens do when the server refuses or fails. Who is
 * entitled to what is decided and tested on the server (certificates.db.spec.ts and certificates-seeded.spec.ts).
 */
const certificate = {
  id: '11111111-1111-4111-8111-111111111111', certificateNumber: 'OGE-0123456789ABCDEF0123456789ABCDEF',
  recipientName: 'Asha Rao', courseTitle: 'Algebra Foundations', issuerName: 'Online Global Education',
  completedAt: '2026-06-01T10:00:00Z', issuedAt: '2026-06-02T10:00:00Z', status: 'ISSUED', revokedAt: null, revocationReason: null,
};
const eligible = { courseId: 'c2', courseTitle: 'Geometry', eligible: true, requirements: [{ kind: 'LESSONS', label: 'Complete the required lessons (2 of 2)', met: true }] };

async function start(page: Page, answers: Record<string, [number, unknown]>) {
  await page.addInitScript(() => localStorage.setItem('edu.session', '1'));
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '');
    const user = { id: 'u1', email: 'x@example.test', mobileNumber: null, accountStatus: 'ACTIVE', roles: ['STUDENT'] };
    const [status, data] = path === '/identity/refresh'
      ? [200, { accessToken: 't', expiresInSeconds: 900, user }]
      : (answers[path] ?? (path === '/students/me/notifications' ? [200, { unreadCount: 0 }] : [404, 'Not found']));
    await route.fulfill({
      status,
      json: status < 400 ? { data, meta: {}, error: null } : { data: null, error: { code: 'X', message: data } },
    });
  });
}

test('a refused claim says why', async ({ page }) => {
  await start(page, {
    '/students/me/certificates': [200, { certificates: [], courses: [eligible] }],
    '/students/me/certificates/courses/c2': [403, 'You have not yet earned this certificate. Pass the examination “Final”'],
  });
  await page.goto('/student/certificates');
  await page.getByRole('button', { name: 'Get certificate for Geometry' }).click();
  await expect(page.getByRole('main').getByRole('alert')).toContainText('not yet earned this certificate');
});

test('a failed download says so and saves nothing', async ({ page }) => {
  await start(page, {
    '/students/me/certificates': [200, { certificates: [certificate], courses: [] }],
    [`/students/me/certificates/${certificate.id}/pdf`]: [409, 'This certificate has been revoked and cannot be downloaded.'],
  });
  let downloads = 0;
  page.on('download', () => (downloads += 1));
  await page.goto('/student/certificates');
  await page.getByRole('button', { name: 'Download certificate for Algebra Foundations' }).click();
  await expect(page.getByRole('main').getByRole('alert')).toContainText('cannot be downloaded');
  expect(downloads).toBe(0);
});

test('a list that cannot load shows an error, not an empty collection', async ({ page }) => {
  await start(page, { '/students/me/certificates': [500, 'boom'] });
  await page.goto('/student/certificates');
  await expect(page.getByRole('main').getByRole('alert')).toContainText('unavailable');
  await expect(page.getByText('No certificates yet')).toHaveCount(0);
});

test('an unknown number is reported as not ours, on a phone without sideways scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('**/api/v1/**', (route) =>
    route.fulfill({ status: 404, json: { data: null, error: { code: 'X', message: 'No certificate has this number.' } } }),
  );
  await page.goto('/verify-certificate/OGE-FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF-and-a-very-long-unbroken-tail');
  await expect(page.getByText('Not a certificate we issued')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});

test('a verification that cannot be checked is not presented as valid or invalid', async ({ page }) => {
  await page.route('**/api/v1/**', (route) => route.fulfill({ status: 502, body: 'bad gateway' }));
  await page.goto(`/verify-certificate/${certificate.certificateNumber}`);
  await expect(page.getByRole('main').getByRole('alert')).toContainText('could not be reached');
  await expect(page.getByText(/Valid certificate|Invalid:/)).toHaveCount(0);
});
