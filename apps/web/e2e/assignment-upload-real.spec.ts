import { expect, test } from '@playwright/test';

/**
 * EDU-ASSIGNMENT-UPLOAD-URL-FIX-001: a REAL browser, the REAL web app and API, a REAL PostgreSQL schema, and a local
 * stand-in for Supabase Storage. No mocking. Skipped unless E2E_UPLOAD_REAL=1. Needs a throwaway database; it submits work.
 *
 *   E2E_STUDENT, E2E_TUTOR (emails), E2E_PASSWORD, E2E_ASSIGNMENT_ID  (seeded by assignment-upload.db.spec.ts)
 *   E2E_API (default http://127.0.0.1:3000)
 */
test.skip(process.env.E2E_UPLOAD_REAL !== '1', 'Set E2E_UPLOAD_REAL=1 with a throwaway backend and storage stand-in');

const API = process.env.E2E_API ?? 'http://127.0.0.1:3000';
const password = process.env.E2E_PASSWORD ?? '';
const shots = '../../docs/evidence/EDU-ASSIGNMENT-UPLOAD-URL-FIX-001/';

const pdf = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.from('% real browser upload test\n'.repeat(1500)), Buffer.from('%%EOF')]);

async function apiLogin(email: string) {
  const res = await fetch(`${API}/api/v1/identity/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ identifier: email, password }) });
  return (await res.json()).data.accessToken as string;
}

test('a student uploads a PDF through the browser, submits it, and the tutor reads the same file', async ({ page }) => {
  const assignmentId = process.env.E2E_ASSIGNMENT_ID!;
  const consoleErrors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && consoleErrors.push(m.text()));

  await page.goto('/login');
  await page.getByLabel('Email or Mobile').fill(process.env.E2E_STUDENT!);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Log In' }).click();
  await expect(page).toHaveURL(/\/student\/dashboard/);

  const initiates: unknown[] = [];
  const completes: string[] = [];
  page.on('request', (r) => r.url().includes('/assignment-uploads/initiate') && initiates.push(r.postDataJSON()));
  let storageUrl = '';
  page.on('request', (r) => r.method() === 'PUT' && r.url().includes('/object/upload/sign/') && (storageUrl = r.url()));
  const completed = page.waitForResponse((r) => r.url().includes('/assignment-uploads/complete') && r.request().method() === 'POST');
  page.on('response', async (r) => {
    if (r.url().includes('/assignment-uploads/complete') && r.ok()) completes.push((await r.json()).data.resource.id);
  });

  await page.goto(`/student/assignments/${assignmentId}/submit`);
  await expect(page.getByLabel('Files', { exact: true })).toBeVisible();
  await page.getByLabel('Files', { exact: true }).setInputFiles({ name: 'my-essay.pdf', mimeType: 'application/pdf', buffer: pdf });
  await expect(page.getByText('Uploaded', { exact: true })).toBeVisible({ timeout: 20_000 });
  expect((await completed).status()).toBe(201);
  await page.screenshot({ path: `${shots}01-uploaded.png`, fullPage: true });

  // The file went to storage directly, to a signed address, not through the API.
  expect(storageUrl).toMatch(/^http:\/\/127\.0\.0\.1:54399\/storage\/v1\/object\/upload\/sign\/student-assignment-submissions\/submissions\//);
  expect(initiates).toHaveLength(1);
  expect(initiates[0]).toMatchObject({ assignmentId, mimeType: 'application/pdf', resourceType: 'PDF', fileSizeBytes: pdf.length });
  expect(completes).toHaveLength(1);

  await page.getByLabel(/Written answer|Your answer/i).fill('See my attached essay.').catch(() => undefined);
  await page.getByRole('button', { name: 'Review and submit' }).click();
  await expect(page.getByRole('main').getByText('my-essay.pdf')).toBeVisible();
  await page.screenshot({ path: `${shots}02-review.png`, fullPage: true });
  await page.getByRole('button', { name: 'Confirm submission' }).click();
  await expect(page.getByText('Submission received')).toBeVisible({ timeout: 20_000 });
  await page.screenshot({ path: `${shots}03-submitted.png`, fullPage: true });

  // The submission really holds the attachment, and the course tutor can read exactly what was uploaded.
  const resourceId = completes[0];
  const tutorToken = await apiLogin(process.env.E2E_TUTOR!);
  const viewed = await (await fetch(`${API}/api/v1/resources/${resourceId}`, { headers: { authorization: `Bearer ${tutorToken}` } })).json();
  expect(viewed.data.signedDownload.downloadUrl).toContain('/object/sign/student-assignment-submissions/');
  const bytes = Buffer.from(await (await fetch(viewed.data.signedDownload.downloadUrl)).arrayBuffer());
  expect(bytes.equals(pdf)).toBe(true);

  // No sensitive material reached the browser console.
  expect(consoleErrors.join('\n')).not.toMatch(/service[-_ ]role|fake-service-role|token=/i);
});
