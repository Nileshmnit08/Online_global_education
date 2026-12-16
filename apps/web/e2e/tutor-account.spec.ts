import { expect, test, type Page, type Route } from '@playwright/test';

// EDU-WEB-014. The API is mocked with a small in-memory server, so these tests cover the web app's behaviour: what is
// shown, what is sent, and that success is shown only after the API answers. The fixture data is for this file only.
test.use({ timezoneId: 'UTC' });

type Hit = { method: string; path: string; body?: any };
type Opts = { failProfile?: boolean; failNotifications?: boolean; rejectProfile?: boolean; rejectRead?: boolean; emptyNotifications?: boolean; noCountries?: boolean };

const ME = 'u1';
const NOW = '2026-06-10T12:00:00Z';

async function start(page: Page, opts: Opts = {}) {
  const hits: Hit[] = [];
  await page.clock.setFixedTime(new Date(NOW));
  await page.addInitScript(() => localStorage.setItem('edu.session', '1'));
  const state = {
    profile: { id: 'tp', professionalDisplayName: 'Asha Rao', headline: 'Maths tutor', professionalBio: 'Ten years of teaching.', experienceYears: 10, verificationStatus: 'APPROVED', profileStatus: 'PUBLISHED', currentDesignation: 'Teacher', organisationName: 'City School', city: 'Pune', timezone: 'Asia/Kolkata', profilePhotoReference: null, profileCompletionPercentage: 70, updatedAt: '2026-06-01T09:30:00Z' } as Record<string, any>,
    qualifications: [
      { id: 'q1', qualificationName: 'M.Sc Mathematics', institutionName: 'Pune University', specialisation: 'Algebra', completionYear: 2012, verificationStatus: 'APPROVED' },
      { id: 'q2', qualificationName: 'B.Ed', institutionName: 'Mumbai College', specialisation: null, completionYear: 2014, verificationStatus: 'PENDING' },
    ] as Record<string, any>[],
    languages: [{ languageCode: 'en', proficiencyLevel: 'FLUENT', isPrimary: true }] as Record<string, any>[],
    account: { userId: ME, email: 'asha@example.test', mobileNumber: '+910000000000', emailVerified: true, mobileVerified: false, accountStatus: 'ACTIVE', createdAt: '2026-01-05T00:00:00Z', profile: { firstName: 'Asha', lastName: 'Rao', displayName: 'Asha Rao', countryCode: 'IN', preferredLanguage: 'en', timezone: 'Asia/Kolkata', profilePhotoId: null } } as Record<string, any>,
    prefs: { language: 'en', timezone: 'Asia/Kolkata', dateFormat: 'YYYY-MM-DD' } as Record<string, any>,
    notes: [
      { id: 'n1', category: 'PLATFORM', title: 'Profile verified', message: 'Your profile was verified.', priority: 'MEDIUM', readAt: null, createdAt: '2026-06-10T10:00:00Z', deepLinkType: null, deepLinkReference: null },
      { id: 'n2', category: 'ASSIGNMENT', title: 'Submissions waiting', message: 'Three submissions need evaluation.', priority: 'HIGH', readAt: null, createdAt: '2026-06-10T08:00:00Z', deepLinkType: 'ROUTE', deepLinkReference: '/tutor/assignments/pending' },
      { id: 'n3', category: 'PLATFORM', title: 'Maintenance notice', message: 'Planned maintenance.', priority: 'LOW', readAt: '2026-06-09T10:00:00Z', createdAt: '2026-06-09T09:00:00Z', deepLinkType: null, deepLinkReference: null },
      { id: 'n4', category: 'LIVE_CLASS', title: 'External link', message: 'Has a link to another site.', priority: 'LOW', readAt: null, createdAt: '2026-06-08T09:00:00Z', deepLinkType: 'URL', deepLinkReference: 'https://evil.example/x' },
    ] as Record<string, any>[],
    notePrefs: [] as Record<string, any>[],
  };
  const unread = () => state.notes.filter((n) => !n.readAt).length;
  await page.route('**/api/v1/**', async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname.replace('/api/v1', '');
    const body = req.postData() ? JSON.parse(req.postData()!) : undefined;
    hits.push({ method: req.method(), path, body });
    const send = (status: number, data?: unknown, msg?: string) => route.fulfill({ status, json: status < 400 ? { data, meta: {}, error: null } : { data: null, error: { code: 'X', message: msg ?? 'Failed' } } });
    let m: RegExpMatchArray | null;
    const m_ = req.method();
    if (path === '/identity/refresh') return send(200, { accessToken: 't', expiresInSeconds: 900, user: { id: ME, email: 'asha@example.test', mobileNumber: null, accountStatus: 'ACTIVE', roles: ['TUTOR'] } });
    if (path === '/identity/logout-all') return send(200, {});
    if (path === '/identity/password/security-events') return send(200, [{ id: 'e1', eventType: 'PASSWORD_RESET_COMPLETED', ipAddress: null, userAgent: 'Test browser', createdAt: '2026-05-01T10:00:00Z' }]);
    if (path === '/academic/countries') return opts.noCountries ? send(404, undefined, 'Not found') : send(200, [{ isoCode2: 'IN', name: 'India' }, { isoCode2: 'GB', name: 'United Kingdom' }]);
    if (path === '/tutors/me/profile' && m_ === 'GET') return opts.failProfile ? send(500, undefined, 'boom') : send(200, { profile: state.profile, categories: [], qualifications: state.qualifications, experiences: [], expertise: [{ id: 'x1', subjectId: 's', courseId: 'c1', educationLevelId: null, expertiseDescription: null, experienceYears: 1 }], languages: state.languages, documents: [], completion: { percentage: state.profile.profileCompletionPercentage, missingItems: ['tutor_categories', 'verification_documents'] } });
    if (path === '/tutors/me/profile' && m_ === 'PUT') {
      if (opts.rejectProfile) return send(400, undefined, 'Validation failed');
      Object.assign(state.profile, body, { updatedAt: NOW });
      return send(200, {});
    }
    if (path === '/tutors/me/verification-status') return send(200, { tutorId: 'tp', verificationStatus: state.profile.verificationStatus, profileCompletionPercentage: state.profile.profileCompletionPercentage, submittedAt: null, verifiedAt: null, feedback: null, canSubmit: false, requirements: { mandatory: [], optional: [] } });
    if (path === '/tutors/me/languages' && m_ === 'PUT') { state.languages = body.languages; return send(200, { languages: body.languages }); }
    if (path === '/tutors/me/qualifications' && m_ === 'POST') { const q = { id: `q${state.qualifications.length + 3}`, specialisation: null, completionYear: null, verificationStatus: 'PENDING', ...body }; state.qualifications.push(q); return send(201, q); }
    if ((m = path.match(/^\/tutors\/me\/qualifications\/([^/]+)$/))) {
      const q = state.qualifications.find((x) => x.id === m![1]);
      if (!q) return send(404, undefined, 'Qualification not found');
      if (m_ === 'PUT') { Object.assign(q, body); return send(200, q); }
      state.qualifications = state.qualifications.filter((x) => x.id !== m![1]); return send(200, { deleted: true });
    }
    if (path === '/users/me/profile' && m_ === 'GET') return send(200, state.account);
    if (path === '/users/me/profile' && m_ === 'PUT') { Object.assign(state.account.profile, body); return send(200, state.account.profile); }
    if (path === '/users/me/preferences' && m_ === 'GET') return send(200, state.prefs);
    if (path === '/users/me/preferences' && m_ === 'PUT') { Object.assign(state.prefs, body); return send(200, state.prefs); }
    if (path === '/students/me/notifications/unread-count') return send(200, { unreadCount: opts.emptyNotifications ? 0 : unread() });
    if (path === '/identity/password/change') return body.currentPassword === 'right-password-1' ? send(200, { changed: true }) : send(400, undefined, 'Your current password is not correct');
    if (path === '/students/me/notifications' && m_ === 'GET') return opts.failNotifications ? send(500, undefined, 'boom') : send(200, { notifications: opts.emptyNotifications ? [] : state.notes, unreadCount: opts.emptyNotifications ? 0 : unread() });
    if (path === '/students/me/notifications/read-all') { state.notes.forEach((n) => { n.readAt ??= NOW; }); return send(201, { updatedCount: 3, unreadCount: 0 }); }
    if ((m = path.match(/^\/students\/me\/notifications\/([^/]+)\/(read|unread)$/))) {
      if (opts.rejectRead) return send(500, undefined, 'boom');
      const n = state.notes.find((x) => x.id === m![1]);
      if (!n) return send(404, undefined, 'Notification not found');
      n.readAt = m[2] === 'read' ? NOW : null; return send(201, n);
    }
    if (path === '/students/me/notification-preferences' && m_ === 'GET') return send(200, { preferences: state.notePrefs });
    if (path === '/students/me/notification-preferences' && m_ === 'PUT') { for (const p of body.preferences) { state.notePrefs = [...state.notePrefs.filter((x) => !(x.notificationCategory === p.notificationCategory && x.channel === p.channel)), p]; } return send(200, { preferences: state.notePrefs }); }
    return send(404, undefined, 'Not mocked');
  });
  return { hits, state };
}
const settle = async (page: Page, path: string) => {
  await page.goto(path);
  await expect(page.getByRole('status').filter({ hasText: /^Loading/ })).toHaveCount(0, { timeout: 20000 });
};
const main = (page: Page) => page.getByRole('main');
const writes = (hits: Hit[]) => hits.filter((h) => h.method !== 'GET' && !h.path.startsWith('/identity/refresh'));
const noOverflow = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

test.describe('profile page', () => {
  test('shows real profile data, a completion figure from the platform, and its missing items', async ({ page }) => {
    const { hits } = await start(page);
    await settle(page, '/tutor/profile');
    await expect(main(page).getByRole('heading', { name: 'Asha Rao' })).toBeVisible();
    const status = main(page).getByRole('heading', { name: 'Profile status' }).locator('xpath=ancestor::section[1]');
    await expect(status).toContainText('70%');
    await expect(status).toContainText('Tutor category');
    await expect(status).toContainText('Verification documents');
    await expect(status).toContainText('Profile last updated');
    await expect(status).toContainText('Jun 1, 2026');
    await expect(status).toContainText('not a fixed figure');
    await expect(main(page)).toContainText('asha@example.test');
    await expect(main(page)).toContainText('Asha Rao');
    await expect(main(page).getByRole('link', { name: 'Edit profile' }).first()).toHaveAttribute('href', '/tutor/profile/edit');
    expect(writes(hits)).toEqual([]);
  });

  test('the six pages are linked from the section tabs', async ({ page }) => {
    await start(page);
    await settle(page, '/tutor/profile');
    const nav = main(page).getByRole('navigation', { name: 'Profile and account sections' });
    await expect(nav.getByRole('link')).toHaveCount(6);
    await expect(nav.getByRole('link', { name: 'Profile', exact: true })).toHaveAttribute('aria-current', 'page');
    await nav.getByRole('link', { name: 'Security' }).click();
    await expect(page).toHaveURL(/\/tutor\/settings\/security$/);
  });

  test('a failed profile load shows an error with retry, not an empty profile', async ({ page }) => {
    await start(page, { failProfile: true });
    await settle(page, '/tutor/profile');
    await expect(main(page)).toContainText('Try again');
  });
});

test.describe('edit profile', () => {
  test('only changed professional fields are sent; success shows after the API answers and survives a reload', async ({ page }) => {
    const { hits } = await start(page);
    await settle(page, '/tutor/profile/edit');
    await main(page).getByLabel('Professional headline').fill('  Maths and physics tutor ');
    await main(page).getByLabel('Years of teaching experience').fill('11');
    await main(page).getByRole('button', { name: 'Save professional information' }).click();
    await expect(main(page).getByRole('status').filter({ hasText: 'Your professional profile was saved.' })).toBeVisible();
    const w = writes(hits);
    expect(w).toHaveLength(1);
    expect(w[0]).toMatchObject({ method: 'PUT', path: '/tutors/me/profile', body: { headline: 'Maths and physics tutor', experienceYears: 11 } });
    expect(Object.keys(w[0].body).sort()).toEqual(['experienceYears', 'headline']);
    await page.reload();
    await expect(main(page).getByLabel('Professional headline')).toHaveValue('Maths and physics tutor');
    await expect(main(page).getByLabel('Years of teaching experience')).toHaveValue('11');
  });

  test('nothing is sent while nothing changed', async ({ page }) => {
    const { hits } = await start(page);
    await settle(page, '/tutor/profile/edit');
    await expect(main(page).getByRole('button', { name: 'Save professional information' })).toBeDisabled();
    await expect(main(page).getByRole('button', { name: 'Save personal information' })).toBeDisabled();
    expect(writes(hits)).toEqual([]);
  });

  test('validation errors are shown and nothing is sent', async ({ page }) => {
    const { hits } = await start(page);
    await settle(page, '/tutor/profile/edit');
    await main(page).getByLabel('Name shown to students').fill('   ');
    await main(page).getByLabel('Years of teaching experience').fill('eighty');
    await main(page).getByLabel('Professional headline').fill('x'.repeat(256));
    await main(page).getByRole('button', { name: 'Save professional information' }).click();
    await expect(main(page)).toContainText('Enter the name students will see.');
    await expect(main(page)).toContainText('Enter a whole number from 0 to 80.');
    await expect(main(page)).toContainText('Use at most 255 characters.');
    await expect(main(page).getByText('Your professional profile was saved.')).toHaveCount(0);
    expect(writes(hits)).toEqual([]);
  });

  test('a rejected save is reported and never shown as saved', async ({ page }) => {
    await start(page, { rejectProfile: true });
    await settle(page, '/tutor/profile/edit');
    await main(page).getByLabel('Professional headline').fill('Changed');
    await main(page).getByRole('button', { name: 'Save professional information' }).click();
    await expect(main(page).getByRole('alert').filter({ hasText: 'Validation failed' })).toBeVisible();
    await expect(main(page).getByText('Your professional profile was saved.')).toHaveCount(0);
  });

  test('personal information saves through the account profile and email stays read-only', async ({ page }) => {
    const { hits } = await start(page);
    await settle(page, '/tutor/profile/edit');
    await expect(main(page).getByLabel('First name')).toHaveValue('Asha');
    await expect(main(page).getByLabel('Country')).toHaveValue('IN');
    await expect(main(page).getByRole('textbox', { name: /email/i })).toHaveCount(0);
    await main(page).getByLabel('Last name').fill('Rao-Kulkarni');
    await main(page).getByLabel('Country').selectOption('GB');
    await main(page).getByRole('button', { name: 'Save personal information' }).click();
    await expect(main(page).getByRole('status').filter({ hasText: 'Your personal information was saved.' })).toBeVisible();
    expect(writes(hits)[0]).toMatchObject({ method: 'PUT', path: '/users/me/profile', body: { lastName: 'Rao-Kulkarni', countryCode: 'GB' } });
    await main(page).getByLabel('First name').fill('');
    await main(page).getByRole('button', { name: 'Save personal information' }).click();
    await expect(main(page)).toContainText('Enter your first name.');
    expect(writes(hits)).toHaveLength(1);
  });

  test('country falls back to a code field when the catalogue is unavailable', async ({ page }) => {
    await start(page, { noCountries: true });
    await settle(page, '/tutor/profile/edit');
    await expect(main(page).getByLabel('Country')).toHaveValue('IN');
    await expect(main(page).locator('select#pi-country')).toHaveCount(0);
  });

  test('languages: one primary is required, then they save', async ({ page }) => {
    const { hits } = await start(page);
    await settle(page, '/tutor/profile/edit');
    await main(page).getByRole('button', { name: 'Add a language' }).click();
    await main(page).locator('#lg-code-1').selectOption('hi');
    await main(page).getByRole('radio').first().check();
    await main(page).getByRole('radio').nth(1).check();
    await main(page).getByRole('radio').first().check();
    await main(page).getByRole('button', { name: 'Remove language 1' }).click();
    await main(page).getByRole('button', { name: 'Save teaching languages' }).click();
    await expect(main(page)).toContainText('Choose exactly one primary language.');
    expect(writes(hits)).toEqual([]);
    await main(page).getByRole('radio').first().check();
    await main(page).getByRole('button', { name: 'Save teaching languages' }).click();
    await expect(main(page).getByRole('status').filter({ hasText: 'Your teaching languages were saved.' })).toBeVisible();
    expect(writes(hits)[0]).toMatchObject({ method: 'PUT', path: '/tutors/me/languages', body: { languages: [{ languageCode: 'hi', isPrimary: true }] } });
  });

  test('qualifications: approved ones are read-only; pending ones can be edited, added and removed after confirmation', async ({ page }) => {
    const { hits, state } = await start(page);
    await settle(page, '/tutor/profile/edit');
    const approved = main(page).getByRole('listitem').filter({ hasText: 'M.Sc Mathematics' });
    await expect(approved).toContainText('cannot be changed here');
    await expect(approved.getByRole('button')).toHaveCount(0);
    const pending = main(page).getByRole('listitem').filter({ hasText: 'B.Ed' });
    await pending.getByRole('button', { name: /Edit/ }).click();
    await main(page).locator('#qe-spec').fill('Primary education');
    await main(page).getByRole('button', { name: 'Save changes' }).click();
    await expect(main(page).getByRole('status').filter({ hasText: 'Qualification updated.' })).toBeVisible();
    expect(writes(hits)[0]).toMatchObject({ method: 'PUT', path: '/tutors/me/qualifications/q2', body: { specialisation: 'Primary education', qualificationName: 'B.Ed' } });
    // add
    await main(page).getByRole('button', { name: 'Add qualification' }).click();
    await expect(main(page)).toContainText('Enter the qualification or certificate name.');
    await main(page).locator('#qn-name').fill('TESOL');
    await main(page).locator('#qn-inst').fill('Cambridge');
    await main(page).locator('#qn-year').fill('1900');
    await main(page).getByRole('button', { name: 'Add qualification' }).click();
    await expect(main(page)).toContainText('four-digit year from 1950 to 2100');
    await main(page).locator('#qn-year').fill('2020');
    await main(page).getByRole('button', { name: 'Add qualification' }).click();
    await expect(main(page).getByRole('status').filter({ hasText: 'stays pending until the platform verifies it' })).toBeVisible();
    expect(writes(hits).find((h) => h.method === 'POST')).toMatchObject({ path: '/tutors/me/qualifications', body: { qualificationName: 'TESOL', institutionName: 'Cambridge', completionYear: 2020 } });
    expect(Object.keys(writes(hits).find((h) => h.method === 'POST')!.body)).not.toContain('verificationStatus');
    // remove: cancel does nothing, confirm deletes
    const count = writes(hits).length;
    await main(page).getByRole('button', { name: /Remove TESOL/ }).click();
    await page.getByRole('button', { name: 'Cancel' }).click();
    expect(writes(hits)).toHaveLength(count);
    await main(page).getByRole('button', { name: /Remove TESOL/ }).click();
    await page.getByRole('button', { name: 'Remove qualification' }).click();
    await expect(main(page).getByRole('listitem').filter({ hasText: 'TESOL' })).toHaveCount(0);
    expect(writes(hits).at(-1)).toMatchObject({ method: 'DELETE' });
    expect(state.qualifications.map((q) => q.id)).not.toContain('q3');
  });

  test('admin-controlled items are listed as such and offered no field', async ({ page }) => {
    await start(page);
    await settle(page, '/tutor/profile/edit');
    const box = main(page).getByRole('heading', { name: 'Controlled by the platform' }).locator('xpath=ancestor::section[1]');
    await expect(box).toContainText('Verification status');
    await expect(box).toContainText('cannot be changed here');
    await expect(main(page).getByLabel(/verification/i)).toHaveCount(0);
    await expect(main(page)).toContainText('Profile photo changes are not available for tutors');
  });
});

test.describe('account settings and security', () => {
  test('preferences save through the API and persist after a reload', async ({ page }) => {
    const { hits } = await start(page);
    await settle(page, '/tutor/settings');
    await main(page).getByLabel('Date format').selectOption('DD/MM/YYYY');
    await main(page).getByLabel('Time zone').selectOption('Europe/London');
    await main(page).getByRole('button', { name: 'Save preferences' }).click();
    await expect(main(page).getByRole('status').filter({ hasText: 'Your preferences were saved.' })).toBeVisible();
    expect(writes(hits)[0]).toMatchObject({ method: 'PUT', path: '/users/me/preferences', body: { language: 'en', timezone: 'Europe/London', dateFormat: 'DD/MM/YYYY' } });
    await page.reload();
    await expect(main(page).getByLabel('Date format')).toHaveValue('DD/MM/YYYY');
    await expect(main(page).getByLabel('Time zone')).toHaveValue('Europe/London');
  });

  test('privacy is stated as unavailable, with no invented controls', async ({ page }) => {
    await start(page);
    await settle(page, '/tutor/settings');
    await expect(main(page)).toContainText('No privacy controls are available yet');
    await expect(main(page).getByRole('checkbox')).toHaveCount(0);
  });

  test('security: the password is changed only when the API accepts the current one', async ({ page }) => {
    const { hits } = await start(page);
    await settle(page, '/tutor/settings/security');
    const form = main(page).getByRole('form', { name: 'Change password' });
    const button = form.getByRole('button', { name: 'Change password' });
    await expect(button).toBeDisabled();
    await form.getByLabel('Current password').fill('wrong-password-1');
    await form.getByLabel('New password', { exact: true }).fill('short');
    await form.getByLabel('Repeat the new password').fill('other');
    await button.click();
    await expect(form).toContainText('Use at least 12 characters.');
    await expect(form).toContainText('This does not match the new password.');
    expect(writes(hits)).toEqual([]);
    await form.getByLabel('New password', { exact: true }).fill('a-new-password-12');
    await form.getByLabel('Repeat the new password').fill('a-new-password-12');
    await button.click();
    await expect(form.getByRole('alert')).toContainText('Your current password is not correct');
    await expect(form.getByLabel('New password', { exact: true })).toHaveValue('a-new-password-12'); // input kept
    await form.getByLabel('Current password').fill('right-password-1');
    await button.click();
    await expect(form.getByRole('status')).toContainText('Your password was changed.');
    await expect(form.getByLabel('Current password')).toHaveValue('');
    expect(writes(hits)[1]).toMatchObject({ method: 'POST', path: '/identity/password/change', body: { currentPassword: 'right-password-1', newPassword: 'a-new-password-12' } });
  });

  test('security: account details, no per-device list, and sign-out-everywhere is confirmed first', async ({ page }) => {
    const { hits } = await start(page);
    await settle(page, '/tutor/settings/security');
    await expect(main(page)).toContainText('asha@example.test');
    await expect(main(page)).toContainText('Not verified'); // mobile
    await expect(main(page)).toContainText('A list of your signed-in devices is not available');
    await main(page).getByRole('button', { name: 'Sign out of all devices' }).click();
    await expect(main(page).getByRole('alertdialog')).toContainText('Sign out of every device');
    await main(page).getByRole('button', { name: 'Cancel' }).click();
    expect(writes(hits)).toEqual([]);
  });
});
test.describe('notification center', () => {
  test('lists real notifications with an unread count in the header, and filters them', async ({ page }) => {
    const { hits } = await start(page);
    await settle(page, '/tutor/notifications');
    await expect(page.getByRole('link', { name: 'Notifications, 3 unread' })).toBeVisible();
    await expect(main(page)).toContainText('Notifications (3 unread)');
    const items = main(page).getByRole('listitem');
    await expect(items).toHaveCount(4);
    await expect(items.first()).toContainText('Profile verified');
    await expect(items.first()).toContainText('Jun 10');
    await main(page).getByLabel('Status').selectOption('unread');
    await expect(items).toHaveCount(3);
    await main(page).getByLabel('Status').selectOption('read');
    await expect(items).toHaveCount(1);
    await expect(items.first()).toContainText('Maintenance notice');
    await main(page).getByLabel('Status').selectOption('all');
    await main(page).getByLabel('Category').selectOption('ASSIGNMENT');
    await expect(items).toHaveCount(1);
    expect(writes(hits)).toEqual([]);
  });

  test('marking read changes the count only after the API confirms', async ({ page }) => {
    const { hits } = await start(page);
    await settle(page, '/tutor/notifications');
    const first = main(page).getByRole('listitem').first();
    await first.getByRole('button', { name: 'Mark as read' }).click();
    await expect(main(page)).toContainText('Notifications (2 unread)');
    await expect(page.getByRole('link', { name: 'Notifications, 2 unread' }).or(page.getByRole('link', { name: 'Notifications, 3 unread' }))).toBeVisible();
    expect(writes(hits)[0]).toMatchObject({ method: 'POST', path: '/students/me/notifications/n1/read' });
    await first.getByRole('button', { name: 'Mark as unread' }).click();
    await expect(main(page)).toContainText('Notifications (3 unread)');
  });

  test('a failed mark-as-read leaves the notification unread and says so', async ({ page }) => {
    await start(page, { rejectRead: true });
    await settle(page, '/tutor/notifications');
    await main(page).getByRole('listitem').first().getByRole('button', { name: 'Mark as read' }).click();
    await expect(main(page).getByRole('alert')).toContainText('could not be updated');
    await expect(main(page)).toContainText('Notifications (3 unread)');
  });

  test('mark all as read updates every notification after confirmation', async ({ page }) => {
    const { hits } = await start(page);
    await settle(page, '/tutor/notifications');
    await main(page).getByRole('button', { name: 'Mark all as read' }).click();
    await expect(main(page)).not.toContainText('unread)');
    await expect(main(page).getByRole('button', { name: 'Mark as read' })).toHaveCount(0);
    await expect(main(page).getByRole('button', { name: 'Mark all as read' })).toBeDisabled();
    expect(writes(hits)[0]).toMatchObject({ method: 'POST', path: '/students/me/notifications/read-all' });
  });

  test('a link is offered only for an in-portal tutor path', async ({ page }) => {
    await start(page);
    await settle(page, '/tutor/notifications');
    const items = main(page).getByRole('listitem');
    await expect(items.filter({ hasText: 'Submissions waiting' }).getByRole('link', { name: /Go to page/ })).toHaveAttribute('href', '/tutor/assignments/pending');
    await expect(items.filter({ hasText: 'External link' }).getByRole('link')).toHaveCount(0);
    await expect(items.filter({ hasText: 'Profile verified' }).getByRole('link')).toHaveCount(0);
  });

  test('empty and failed states are explained; nothing is invented', async ({ page }) => {
    await start(page, { emptyNotifications: true });
    await settle(page, '/tutor/notifications');
    await expect(main(page)).toContainText('No notifications yet');
    await expect(main(page)).toContainText('no example notifications are shown');
  });
});

test('notification failure shows a retry', async ({ page }) => {
  await start(page, { failNotifications: true });
  await settle(page, '/tutor/notifications');
  await expect(main(page)).toContainText('Try again');
});

test.describe('notification preferences', () => {
  test('lists tutor categories and states which channels exist; security cannot be switched', async ({ page }) => {
    await start(page);
    await settle(page, '/tutor/settings/notifications');
    const table = main(page).getByRole('table');
    await expect(table.getByRole('row')).toHaveCount(1 + 7 + 1); // header, seven categories, security
    await expect(table).toContainText('Assignments and submissions');
    await expect(table).not.toContainText('Study planner');
    await expect(table.getByRole('row').filter({ hasText: 'Security' })).toContainText('Always on');
    await expect(table.getByText('Not available').first()).toBeVisible(); // push
    await expect(main(page)).toContainText('Email delivery is not connected, so no emails are sent');
    await expect(main(page)).toContainText('Push notifications are not available');
    await expect(main(page).getByRole('button', { name: 'Save notification preferences' })).toBeDisabled();
  });

  test('only the changed email choices are sent, and they persist', async ({ page }) => {
    const { hits } = await start(page);
    await settle(page, '/tutor/settings/notifications');
    await main(page).getByLabel('Show Assignments and submissions in the app').uncheck();
    await main(page).getByRole('button', { name: 'Save notification preferences' }).click();
    await expect(main(page).getByRole('status').filter({ hasText: 'Your notification preferences were saved.' })).toBeVisible();
    const w = writes(hits);
    expect(w).toHaveLength(1);
    expect(w[0]).toMatchObject({ method: 'PUT', path: '/students/me/notification-preferences', body: { preferences: [{ notificationCategory: 'ASSIGNMENT', channel: 'IN_APP', enabled: false }] } });
    await page.reload();
    await expect(main(page).getByLabel('Show Assignments and submissions in the app')).not.toBeChecked();
  });
});

test.describe('responsive', () => {
  for (const path of ['/tutor/profile', '/tutor/profile/edit', '/tutor/settings', '/tutor/settings/security', '/tutor/notifications', '/tutor/settings/notifications']) {
    test(`no horizontal overflow on mobile: ${path}`, async ({ page }) => {
      await page.setViewportSize({ width: 375, height: 800 });
      await start(page);
      await settle(page, path);
      await noOverflow(page);
    });
  }
});


test.describe('saving when something goes wrong', () => {
  const HEADLINE = 'Professional headline';
  const save = (page: Page) => main(page).getByRole('button', { name: /Save professional information|Saving/ });
  async function edit(page: Page, onSave: (route: Route) => Promise<void> | void) {
    await start(page);
    await page.route('**/api/v1/tutors/me/profile', (route) => (route.request().method() === 'PUT' ? onSave(route) : route.fallback()));
    await settle(page, '/tutor/profile/edit');
    await main(page).getByLabel(HEADLINE).fill('Kept after a failure');
  }
  const stillThere = async (page: Page, message: string) => {
    await expect(main(page).getByRole('alert')).toContainText(message);
    await expect(main(page).getByLabel(HEADLINE)).toHaveValue('Kept after a failure');
    await expect(main(page)).not.toContainText('was saved');
    await expect(save(page)).toBeEnabled();
  };

  test('a lost connection keeps the input and says so', async ({ page }) => {
    await edit(page, (route) => route.abort('internetdisconnected'));
    await save(page).click();
    await stillThere(page, 'Cannot reach the server');
  });

  test('an unavailable database is named, not reported as success', async ({ page }) => {
    await edit(page, (route) => route.fulfill({ status: 503, json: { data: null, error: { code: 'DATABASE_UNAVAILABLE', message: 'x' } } }));
    await save(page).click();
    await stillThere(page, 'database is temporarily unavailable');
  });

  test('a server that never answers ends in a time-out message, not an endless spinner', async ({ page }) => {
    test.setTimeout(60_000);
    let sent = 0;
    await edit(page, () => { sent++; });
    await save(page).click();
    await expect(main(page).getByRole('alert')).toContainText('took too long', { timeout: 25_000 });
    await stillThere(page, 'took too long');
    expect(sent).toBe(1); // never sent again on its own
  });

  test('clicking again while saving sends nothing more', async ({ page }) => {
    let sent = 0;
    let release = () => {};
    const held = new Promise<void>((resolve) => { release = resolve; });
    await edit(page, async (route) => { sent++; await held; await route.fulfill({ status: 200, json: { data: {}, error: null } }); });
    await save(page).click();
    await expect(save(page)).toBeDisabled();
    await save(page).click({ force: true });
    await save(page).click({ force: true });
    release();
    await expect(main(page).getByRole('status').filter({ hasText: 'was saved' })).toBeVisible();
    expect(sent).toBe(1);
  });

  test('an expired session goes to sign-in', async ({ page }) => {
    const expired = (route: Route) => route.fulfill({ status: 401, json: { data: null, error: { code: 'UNAUTHORIZED', message: 'Session is revoked or expired' } } });
    await edit(page, expired);
    await page.route('**/api/v1/identity/refresh', expired);
    await save(page).click();
    await expect(page).toHaveURL(/\/login/);
  });
});
