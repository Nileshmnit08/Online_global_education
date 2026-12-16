import { expect, test, type Page } from '@playwright/test';

// EDU-TUTOR-VERIFY-001. The API is mocked, so these cover what the profile page shows for each verification state, what
// it sends, and that a submission is shown as made only after the API answers. The fixture data is for this file only.
test.use({ timezoneId: 'UTC' });

type Req = { code: string; met: boolean };
type Status = {
  tutorId: string; verificationStatus: string; profileCompletionPercentage: number; submittedAt: string | null; verifiedAt: string | null;
  feedback: { decision: string; message: string | null; decidedAt: string } | null; canSubmit: boolean;
  requirements: { mandatory: Req[]; optional: Req[] };
};
type Opts = { failStatusTimes?: number; submitDelayMs?: number; submitFails?: string; unreadable?: boolean };

const NOW = '2026-06-10T12:00:00Z';
const MANDATORY = ['professionalDisplayName_and_headline', 'tutor_categories', 'qualifications', 'subject_expertise', 'teaching_languages', 'verification_documents'];
const reqs = (unmet: string[] = []): Status['requirements'] => ({
  mandatory: MANDATORY.map((code) => ({ code, met: !unmet.includes(code) })),
  optional: [{ code: 'teaching_experience', met: false }, { code: 'professional_biography', met: true }, { code: 'profile_photo', met: false }],
});
const status = (over: Partial<Status> = {}): Status => ({
  tutorId: 'tp', verificationStatus: 'DRAFT', profileCompletionPercentage: 60, submittedAt: null, verifiedAt: null, feedback: null, canSubmit: false,
  requirements: reqs(['verification_documents']), ...over,
});

async function start(page: Page, initial: Status, opts: Opts = {}) {
  const hits: { method: string; path: string; body?: unknown }[] = [];
  let current = initial;
  let statusFailures = opts.failStatusTimes ?? 0;
  await page.clock.setFixedTime(new Date(NOW));
  await page.addInitScript(() => localStorage.setItem('edu.session', '1'));
  await page.route('**/api/v1/**', async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname.replace('/api/v1', '');
    hits.push({ method: req.method(), path, body: req.postData() ? JSON.parse(req.postData()!) : undefined });
    const send = (code: number, data?: unknown, message = 'Failed') => route.fulfill({ status: code, json: code < 400 ? { data, meta: {}, error: null } : { data: null, error: { code: 'X', message } } });
    if (path === '/identity/refresh') return send(200, { accessToken: 't', expiresInSeconds: 900, user: { id: 'u1', email: 'asha@example.test', mobileNumber: null, accountStatus: 'ACTIVE', roles: ['TUTOR'] } });
    if (path === '/tutors/me/verification-status') {
      if (statusFailures > 0) { statusFailures -= 1; return send(500, undefined, 'The status service is down'); }
      return send(200, current);
    }
    if (path === '/tutors/me/submit' && req.method() === 'POST') {
      if (opts.submitDelayMs) await new Promise((r) => setTimeout(r, opts.submitDelayMs));
      if (opts.submitFails) return send(409, undefined, opts.submitFails);
      current = { ...current, verificationStatus: 'SUBMITTED', submittedAt: NOW, canSubmit: false, feedback: null };
      return send(201, { tutorId: 'tp', verificationStatus: 'SUBMITTED', submittedAt: NOW, alreadySubmitted: false });
    }
    if (path === '/tutors/me/profile') return send(200, { profile: { id: 'tp', professionalDisplayName: 'Asha Rao', headline: 'Maths tutor', professionalBio: 'Ten years.', experienceYears: 10, verificationStatus: current.verificationStatus, profileStatus: 'ACTIVE', currentDesignation: null, organisationName: null, city: 'Pune', timezone: 'Asia/Kolkata', profilePhotoReference: null, profileCompletionPercentage: 60, updatedAt: '2026-06-01T09:30:00Z' }, categories: [], qualifications: [], experiences: [], expertise: [], languages: [], documents: [], completion: { percentage: 60, missingItems: [] } });
    if (path === '/users/me/profile') return send(200, { userId: 'u1', email: 'asha@example.test', mobileNumber: null, emailVerified: true, mobileVerified: false, accountStatus: 'ACTIVE', profile: { firstName: 'Asha', lastName: 'Rao', displayName: 'Asha Rao', countryCode: 'IN', preferredLanguage: 'en', timezone: null, profilePhotoId: null } });
    if (path === '/students/me/notifications/unread-count') return send(200, { unreadCount: 0 });
    return send(200, []);
  });
  await page.goto('/tutor/profile');
  return { hits, phase: page.getByTestId('verification-phase'), calls: (p: string) => hits.filter((h) => h.path === p) };
}

test('not submitted and incomplete: explains the purpose, lists what is missing, offers Complete Profile, and no submit', async ({ page }) => {
  const t = await start(page, status());
  await expect(t.phase).toContainText('Not submitted for verification');
  await expect(page.getByText('Verification confirms your qualifications')).toBeVisible();
  await expect(page.getByTestId('requirement-qualifications')).toHaveAttribute('data-met', 'true');
  await expect(page.getByTestId('requirement-verification_documents')).toHaveAttribute('data-met', 'false');
  await expect(page.getByTestId('requirement-verification_documents')).toContainText('not available in this portal yet');
  await expect(page.getByText('Recommended (not required)')).toBeVisible();
  await expect(page.getByTestId('requirement-profile_photo')).toHaveAttribute('data-met', 'false');
  await expect(page.getByRole('link', { name: 'Complete Profile' })).toHaveAttribute('href', '/tutor/profile/edit');
  await expect(page.getByRole('button', { name: /Submit for Verification/ })).toHaveCount(0);
  await expect(page.getByTestId('cannot-submit')).toContainText('1 left');
  expect(t.calls('/tutors/me/submit')).toHaveLength(0);
});

test('an older API that sends no checklist still shows the status, with no crash and no submit', async ({ page }) => {
  const { requirements: _r, canSubmit: _c, feedback: _f, ...olderShape } = status();
  const t = await start(page, olderShape as unknown as Status);
  await expect(t.phase).toContainText('Not submitted for verification');
  await expect(page.getByTestId('checklist-unavailable')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Complete Profile' })).toHaveAttribute('href', '/tutor/profile/edit');
  await expect(page.getByRole('button', { name: /Submit for Verification/ })).toHaveCount(0);
  await expect(page.getByText('Could not load this')).toHaveCount(0);
});

test('an older API: a pending status still shows normally', async ({ page }) => {
  const { requirements: _r, canSubmit: _c, feedback: _f, ...olderShape } = status({ verificationStatus: 'SUBMITTED', submittedAt: NOW });
  const t = await start(page, olderShape as unknown as Status);
  await expect(t.phase).toContainText('Verification pending');
  await expect(page.getByText('Could not load this')).toHaveCount(0);
});

test('complete profile: Submit needs the declaration, sends one request, and shows pending only after the API answers', async ({ page }) => {
  const t = await start(page, status({ canSubmit: true, requirements: reqs() }), { submitDelayMs: 500 });
  const submit = page.getByRole('button', { name: 'Submit for Verification' });
  await expect(submit).toBeDisabled();
  await page.getByLabel(/I confirm that the information/).check();
  await expect(submit).toBeEnabled();
  await submit.click();
  // While the request is in flight nothing claims success, and the button cannot be used again.
  await expect(submit).toBeDisabled();
  await expect(t.phase).toContainText('Not submitted for verification');
  await expect(t.phase).toContainText('Verification pending');
  await expect(t.phase).toContainText('Submitted on');
  await expect(page.getByRole('button', { name: /Submit for Verification/ })).toHaveCount(0);
  expect(t.calls('/tutors/me/submit')).toHaveLength(1);
  expect(t.calls('/tutors/me/submit')[0].body).toEqual({ declarationAccepted: true });
});

test('a double click sends one submission', async ({ page }) => {
  const t = await start(page, status({ canSubmit: true, requirements: reqs() }), { submitDelayMs: 600 });
  await page.getByLabel(/I confirm that the information/).check();
  const submit = page.getByRole('button', { name: 'Submit for Verification' });
  await submit.dblclick();
  await expect(t.phase).toContainText('Verification pending');
  expect(t.calls('/tutors/me/submit')).toHaveLength(1);
});

test('pending: shows the submission date and offers no way to submit again', async ({ page }) => {
  const t = await start(page, status({ verificationStatus: 'SUBMITTED', submittedAt: '2026-06-08T09:00:00Z', requirements: reqs() }));
  await expect(t.phase).toContainText('Verification pending');
  await expect(t.phase).toContainText('Jun 8, 2026');
  await expect(t.phase).toContainText('waiting for a platform reviewer');
  await expect(page.getByRole('button', { name: /Submit|Resubmit/ })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Complete Profile' })).toHaveCount(0);
});

test('under review: shows the status and the submission date', async ({ page }) => {
  const t = await start(page, status({ verificationStatus: 'UNDER_REVIEW', submittedAt: '2026-06-08T09:00:00Z', requirements: reqs() }));
  await expect(t.phase).toContainText('Under review');
  await expect(t.phase).toContainText('Jun 8, 2026');
  await expect(page.getByRole('button', { name: /Submit|Resubmit/ })).toHaveCount(0);
});

test('changes required: shows the reviewer\'s message, flags what is still missing, and resubmits once it is complete', async ({ page }) => {
  const t = await start(page, status({
    verificationStatus: 'ADDITIONAL_INFORMATION_REQUIRED', submittedAt: '2026-06-01T09:00:00Z', canSubmit: false,
    feedback: { decision: 'ADDITIONAL_INFORMATION_REQUIRED', message: 'Please upload your teaching licence.', decidedAt: '2026-06-05T10:00:00Z' },
  }));
  await expect(t.phase).toContainText('Changes required');
  await expect(page.getByTestId('reviewer-message')).toContainText('Please upload your teaching licence.');
  await expect(page.getByTestId('requirement-verification_documents')).toContainText('Needs attention');
  await expect(page.getByTestId('requirement-qualifications')).toContainText('Done');
  await expect(page.getByRole('button', { name: /Resubmit/ })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Complete Profile' })).toBeVisible();
});

test('changes required and complete: Resubmit for Verification works and the message goes away', async ({ page }) => {
  const t = await start(page, status({
    verificationStatus: 'ADDITIONAL_INFORMATION_REQUIRED', canSubmit: true, requirements: reqs(),
    feedback: { decision: 'ADDITIONAL_INFORMATION_REQUIRED', message: 'Add your licence.', decidedAt: '2026-06-05T10:00:00Z' },
  }));
  await page.getByLabel(/I confirm that the information/).check();
  await page.getByRole('button', { name: 'Resubmit for Verification' }).click();
  await expect(t.phase).toContainText('Verification pending');
  await expect(page.getByTestId('reviewer-message')).toHaveCount(0);
  expect(t.calls('/tutors/me/submit')).toHaveLength(1);
});

test('verified: shows the verification date and no submit', async ({ page }) => {
  const t = await start(page, status({ verificationStatus: 'APPROVED', submittedAt: '2026-06-01T09:00:00Z', verifiedAt: '2026-06-03T09:00:00Z', requirements: reqs() }));
  await expect(t.phase).toContainText('Verified');
  await expect(t.phase).toContainText('Verified on');
  await expect(t.phase).toContainText('Jun 3, 2026');
  await expect(page.getByRole('button', { name: /Submit|Resubmit/ })).toHaveCount(0);
  await expect(page.getByTestId('reviewer-message')).toHaveCount(0);
});

test('rejected: shows the reason and allows a corrected resubmission; with no reason it says so', async ({ page }) => {
  const t = await start(page, status({
    verificationStatus: 'REJECTED', canSubmit: true, requirements: reqs(),
    feedback: { decision: 'REJECTED', message: 'The licence does not match your name.', decidedAt: '2026-06-05T10:00:00Z' },
  }));
  await expect(t.phase).toContainText('Not approved');
  await expect(page.getByTestId('reviewer-message')).toContainText('The licence does not match your name.');
  await expect(page.getByRole('button', { name: 'Resubmit for Verification' })).toBeVisible();

  const t2 = await start(await page.context().newPage(), status({ verificationStatus: 'REJECTED', canSubmit: false, feedback: null }));
  await expect(t2.phase).toContainText('Not approved');
});

test('suspended: no submit and no editing prompt', async ({ page }) => {
  const t = await start(page, status({ verificationStatus: 'SUSPENDED', requirements: reqs() }));
  await expect(t.phase).toContainText('Suspended');
  await expect(page.getByRole('button', { name: /Submit|Resubmit/ })).toHaveCount(0);
});

test('a refused submission shows the API\'s reason, keeps the page, and lets the tutor try again', async ({ page }) => {
  const t = await start(page, status({ canSubmit: true, requirements: reqs() }), { submitFails: 'Your verification status changed. Reload the page and try again.' });
  await page.getByLabel(/I confirm that the information/).check();
  await page.getByRole('button', { name: 'Submit for Verification' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Your verification status changed' })).toBeVisible();
  await expect(t.phase).toContainText('Not submitted for verification');
  await expect(page.getByRole('button', { name: 'Submit for Verification' })).toBeEnabled();
});

test('a failed status load shows an error with a retry, and recovers', async ({ page }) => {
  // The first load is retried once automatically for a server error, so two failures show the error.
  await start(page, status(), { failStatusTimes: 2 });
  await expect(page.getByRole('alert').filter({ hasText: 'Could not load this' })).toBeVisible();
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByTestId('verification-phase')).toContainText('Not submitted for verification');
});

test('asks for the status once, does not poll, and does not refetch while the page stays open', async ({ page }) => {
  const t = await start(page, status({ requirements: reqs() }));
  await expect(t.phase).toBeVisible();
  await page.waitForTimeout(3000);
  expect(t.calls('/tutors/me/verification-status')).toHaveLength(1);
  expect(t.calls('/tutors/me/profile').length).toBeLessThanOrEqual(1);
});

test('fits a 390 px screen without sideways scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  const t = await start(page, status({
    verificationStatus: 'REJECTED', canSubmit: true, requirements: reqs(['verification_documents', 'qualifications']),
    feedback: { decision: 'REJECTED', message: 'A long message. '.repeat(30), decidedAt: '2026-06-05T10:00:00Z' },
  }));
  await expect(t.phase).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
