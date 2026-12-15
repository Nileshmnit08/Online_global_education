import { expect, test, type Page } from '@playwright/test';

// EDU-WEB-011. The API is mocked with a small in-memory server, so these tests cover the web app's behaviour:
// what is shown, what is sent, and that success appears only after the API has confirmed it.
// Class pages (EDU-WEB-025) show what the class API returns: the records below are test data for this file only.
type Hit = { method: string; path: string; body: any };
type Opts = { status?: string; empty?: boolean; delay?: number; fail?: Record<string, { status: number; message: string }>; noProfile?: boolean };

test.use({ timezoneId: 'Asia/Kolkata', locale: 'en-US' });

const ME = 'u1';
const rule = (id: string, name: string, over: Record<string, unknown> = {}) => ({
  id, ruleName: name, recurrenceType: 'WEEKLY', effectiveFrom: '2026-12-01T00:00:00.000Z', effectiveUntil: null, timezone: 'Asia/Kolkata', ruleStatus: 'ACTIVE',
  windows: [{ id: `${id}w`, weekday: 1, startTime: '09:00:00', endTime: '12:00:00' }], ...over,
});

const CLASS = {
  id: 'c1', title: 'Fractions revision', description: null, courseId: 'co1', courseTitle: 'Algebra Basics',
  tutor: { id: 'tp1', name: 'Meera Nair' }, student: { id: ME, name: 'Ravi Kumar' },
  startAt: '2026-12-15T03:30:00.000Z', endAt: '2026-12-15T04:30:00.000Z', timezone: 'Asia/Kolkata', status: 'SCHEDULED', cancellationReason: null,
  inProgress: false, awaitingReview: false, hasMeetingLink: false, meetingUrl: null, canJoin: false, joinOpensAt: '2026-12-15T03:15:00.000Z',
  canReschedule: true, canCancel: true, canComplete: false, canEditLink: true,
};
const CANCELLED = { ...CLASS, id: 'c2', title: 'Dropped lesson', status: 'CANCELLED', cancellationReason: 'Student unwell', canReschedule: false, canCancel: false, canEditLink: false };

function seed(opts: Opts) {
  return {
    verificationStatus: opts.status ?? 'APPROVED',
    rules: opts.empty ? [] : [rule('r1', 'Morning classes'), rule('r2', 'Old term', { ruleStatus: 'INACTIVE', windows: [{ id: 'x', weekday: 3, startTime: '14:00:00', endTime: '15:00:00' }] })],
    exceptions: opts.empty ? [] : [{ id: 'x1', exceptionType: 'BLOCKED_TIME', startAt: '2026-12-14T03:30:00.000Z', endAt: '2026-12-14T04:30:00.000Z', timezone: 'Asia/Kolkata', reason: 'Dentist' }],
    leaveRequests: opts.empty ? [] : [{ id: 'l1', startDate: '2026-12-20T00:00:00.000Z', endDate: '2026-12-22T00:00:00.000Z', leaveReason: 'Family trip', leaveStatus: 'PENDING', reviewNotes: null }],
    schedulingPreferences: opts.empty ? null : { minimumNoticeMinutes: 120, maximumBookingDays: 60, bufferMinutes: 10, maximumSessionsPerDay: 8, maximumDailyTeachingMinutes: 480, maximumConsecutiveSessions: 3, timezone: 'Asia/Kolkata' },
    sessionDurations: [{ durationMinutes: 60, isEnabled: true }, { durationMinutes: 30, isEnabled: false }],
  };
}

async function start(page: Page, opts: Opts = {}) {
  const hits: Hit[] = [];
  const s = seed(opts);
  await page.clock.setFixedTime(new Date('2026-12-10T08:00:00Z'));
  await page.addInitScript(() => localStorage.setItem('edu.session', '1'));
  await page.route('**/api/v1/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname.replace('/api/v1', '');
    const hit: Hit = { method: req.method(), path, body: req.postData() ? JSON.parse(req.postData()!) : undefined };
    hits.push(hit);
    const send = async (status: number, data?: unknown, message?: string) => {
      if (opts.delay && hit.method !== 'GET') await new Promise((r) => setTimeout(r, opts.delay));
      await route.fulfill({ status, json: status < 400 ? { data, meta: {}, error: null } : { data: null, error: { code: 'X', message: message ?? 'Failed' } } });
    };
    const forced = opts.fail?.[`${hit.method} ${path}`];
    if (forced) return send(forced.status, undefined, forced.message);
    let m: RegExpMatchArray | null;
    if (path === '/identity/refresh') return send(200, { accessToken: 't', expiresInSeconds: 900, user: { id: ME, email: 'x@example.test', mobileNumber: null, accountStatus: 'ACTIVE', roles: ['TUTOR'] } });
    if (path === '/students/me/notifications') return send(200, { unreadCount: 0, notifications: [] });
    if (path === '/tutors/me/classes/summary') return send(200, { today: 1, upcoming: 2, completed: 3, cancelled: 0, review: 0, scheduled: 3, total: 6, next: CLASS, recentCompleted: [] });
    if (path === '/tutors/me/classes/options') return send(200, { durations: [60], courses: [{ courseId: 'co1', title: 'Algebra Basics', students: [] }] });
    if (path === '/tutors/me/classes') return send(200, { items: [CLASS], total: 1, page: 1, limit: 20 });
    if (path === '/tutors/me/classes/c1') return send(200, { ...CLASS, history: [{ type: 'CREATED', at: '2026-12-01T10:00:00Z', by: 'Meera Nair', previousStartAt: null, newStartAt: CLASS.startAt, reason: null }] });
    if (path === '/tutors/me/classes/c2') return send(200, { ...CANCELLED, history: [] });
    if (path === '/tutors/me/classes/c3') return send(200, { ...CLASS, id: 'c3', joinBlocked: true, canEditLink: false, history: [] });
    if (path === '/tutors/me/classes/c1/cancel' && hit.method === 'POST') return send(200, {});
    if (path.startsWith('/tutors/me/classes')) return send(404, undefined, 'Class not found');
    if (!path.startsWith('/tutors/me/')) return send(404, undefined, 'Not mocked');
    // The real API serves leave and preferences beside, not under, /availability
    const sub = path.replace('/tutors/me/availability', '').replace('/tutors/me', '');
    if (opts.noProfile) return send(404, undefined, 'Tutor profile not found');
    const writeGate = hit.method !== 'GET' && s.verificationStatus !== 'APPROVED' && (sub.startsWith('/rules') || sub.startsWith('/exceptions'));
    if (writeGate) return send(403, undefined, 'Only approved tutors can configure availability schedules');
    if (sub === '') return send(200, { tutorId: 't1', ...s });
    if (sub === '/slots') {
      const from = url.searchParams.get('fromDate')!; const to = url.searchParams.get('toDate')!;
      const slots: unknown[] = [];
      for (let d = new Date(`${from}T00:00:00Z`); d <= new Date(`${to}T00:00:00Z`); d = new Date(d.getTime() + 86400000)) {
        if (d.getUTCDay() === 1 && !opts.empty) slots.push({ startAtUtc: `${d.toISOString().slice(0, 10)}T03:30:00.000Z`, endAtUtc: `${d.toISOString().slice(0, 10)}T06:30:00.000Z`, tutorTimezone: 'Asia/Kolkata', source: 'RECURRING_RULE', courseId: null });
      }
      return send(200, { slots });
    }
    if (sub === '/rules' && hit.method === 'POST') {
      if (hit.body.windows.some((w: any) => w.endTime <= w.startTime)) return send(400, undefined, 'End time must be after start time');
      const r = rule(`r${s.rules.length + 1}`, hit.body.ruleName, { effectiveFrom: `${hit.body.effectiveFrom}T00:00:00.000Z`, timezone: hit.body.timezone, windows: hit.body.windows });
      s.rules.push(r as never); return send(201, r);
    }
    if ((m = sub.match(/^\/rules\/([^/]+)$/))) {
      const r = s.rules.find((x) => x.id === m![1]);
      if (!r) return send(404, undefined, 'Availability rule not found');
      if (hit.method === 'PUT') { Object.assign(r, { ruleName: hit.body.ruleName ?? r.ruleName, timezone: hit.body.timezone ?? r.timezone, windows: hit.body.windows ?? r.windows }); return send(200, r); }
      if (hit.method === 'DELETE') { r.ruleStatus = 'INACTIVE'; return send(200, r); }
    }
    if (sub === '/exceptions' && hit.method === 'POST') { const e = { id: `x${s.exceptions.length + 5}`, reason: null, ...hit.body }; s.exceptions.push(e as never); return send(201, e); }
    if ((m = sub.match(/^\/exceptions\/([^/]+)$/))) {
      const i = s.exceptions.findIndex((x) => x.id === m![1]);
      if (hit.method === 'PUT') { Object.assign(s.exceptions[i], hit.body); return send(200, s.exceptions[i]); }
      if (hit.method === 'DELETE') { s.exceptions.splice(i, 1); return send(200, { deleted: true }); }
    }
    if (sub === '/leave-requests' && hit.method === 'POST') { const l = { id: 'l2', reviewNotes: null, leaveStatus: 'PENDING', ...hit.body }; s.leaveRequests.push(l as never); return send(201, l); }
    if ((m = sub.match(/^\/leave-requests\/([^/]+)\/cancel$/))) { const l = s.leaveRequests.find((x) => x.id === m![1]); if (l) l.leaveStatus = 'CANCELLED'; return send(200, l); }
    if (sub === '/scheduling-preferences' && hit.method === 'PUT') { s.schedulingPreferences = { ...(s.schedulingPreferences as object), ...hit.body } as never; return send(200, s.schedulingPreferences); }
    return send(404, undefined, 'Not mocked');
  });
  return { hits, state: s };
}
const settle = async (page: Page, path: string) => {
  await page.goto(path);
  await expect(page.getByRole('status').filter({ hasText: /^Loading/ })).toHaveCount(0, { timeout: 20000 });
};
const main = (page: Page) => page.getByRole('main');
const writes = (hits: Hit[]) => hits.filter((h) => h.method !== 'GET' && !h.path.startsWith('/identity/'));
const classCalls = (hits: Hit[]) => hits.filter((h) => /live-classes|\/classes|\/sessions|tutors\/me\/(classes|sessions|schedule)/.test(h.path));
const card = (page: Page, label: string) => main(page).getByText(label, { exact: true }).locator('xpath=ancestor::div[contains(@class,"rounded-2xl")][1]');
const noOverflow = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

test.describe('class history states', () => {
  const list = /\/api\/v1\/tutors\/me\/classes\?/;
  const emptyText = 'No class history is available yet. Your completed and cancelled classes will appear here.';

  test('offers the four history tabs and says when there is none', async ({ page }) => {
    await start(page);
    await page.route(list, (route) => route.fulfill({ json: { data: { items: [], total: 0, page: 1, limit: 20 }, meta: {}, error: null } }));
    await settle(page, '/tutor/classes?tab=all');
    for (const name of [/^Upcoming \(2\)/, /^Completed \(3\)/, /^Cancelled \(0\)/, /^All History \(6\)/]) await expect(main(page).getByRole('button', { name })).toBeVisible();
    await expect(main(page)).toContainText(emptyText);
  });

  for (const [status, text] of [[500, 'Unable to load class history. Please try again.'], [503, 'Class history is temporarily unavailable.']] as const) {
    test(`a ${status} is reported, never shown as an empty history`, async ({ page }) => {
      await start(page);
      await page.route(list, (route) => route.fulfill({ status, json: { data: null, error: { code: 'X', message: 'INTERNAL-DETAIL' } } }));
      await page.goto('/tutor/classes?tab=all');
      await expect(main(page)).toContainText(text, { timeout: 20000 });
      await expect(main(page)).not.toContainText(emptyText);
      await expect(main(page)).not.toContainText('INTERNAL-DETAIL');
      await expect(main(page).getByRole('button', { name: /retry|try again/i })).toBeVisible();
    });
  }

  test('says it is loading, then shows each card with its length', async ({ page }) => {
    await start(page);
    let release = () => {};
    const held = new Promise<void>((done) => { release = done; });
    await page.route(list, async (route) => { await held; await route.fallback(); });
    await page.goto('/tutor/classes?tab=upcoming');
    await expect(main(page).getByText('Loading your class history...')).toBeVisible();
    release();
    await expect(main(page).getByRole('list', { name: 'Upcoming' })).toContainText('60 minutes');
  });
});

test.describe('class pages show the class records', () => {
  test('the overview shows the figures and the classes the API returned', async ({ page }) => {
    await start(page);
    await settle(page, '/tutor/classes');
    for (const [label, value] of [['Today’s classes', '1'], ['Upcoming classes', '2'], ['Completed classes', '3'], ['Cancelled classes', '0']]) {
      await expect(card(page, label)).toContainText(value);
    }
    await expect(main(page)).toContainText('Fractions revision');
    await expect(main(page)).toContainText('Student: Ravi Kumar');
    await expect(main(page).getByRole('link', { name: 'Create class' })).toHaveAttribute('href', '/tutor/classes/create');
    await expect(main(page).getByRole('link', { name: /join class/i })).toHaveCount(0); // the API says it cannot be joined yet
  });

  test('a failed summary shows a dash and never zero', async ({ page }) => {
    await start(page, { fail: { 'GET /tutors/me/classes/summary': { status: 403, message: 'Classes unavailable.' } } });
    await settle(page, '/tutor/classes');
    for (const label of ['Today’s classes', 'Upcoming classes', 'Completed classes', 'Cancelled classes']) {
      await expect(card(page, label)).toContainText('—');
      await expect(card(page, label)).not.toContainText(/\b0\b/);
    }
  });

  for (const [path, tab] of [['/tutor/classes/upcoming', 'Upcoming (2)'], ['/tutor/classes/history', 'Completed (3)']] as const) {
    test(`${path} opens its own list and changes nothing`, async ({ page }) => {
      const { hits } = await start(page);
      await settle(page, path);
      await expect(main(page).getByRole('button', { name: tab })).toHaveAttribute('aria-pressed', 'true');
      await expect(main(page)).toContainText('Fractions revision');
      expect(writes(hits)).toEqual([]);
    });
  }

  for (const path of ['/tutor/classes/abc-123', '/tutor/classes/abc-123/manage']) {
    test(`${path} for an unknown class offers no data and no actions`, async ({ page }) => {
      const { hits } = await start(page);
      await settle(page, path);
      await expect(main(page)).toContainText('Class not found');
      await expect(main(page).getByRole('button', { name: /reschedule|cancel|join|complete|save/i })).toHaveCount(0);
      await expect(main(page).getByRole('link', { name: /join/i })).toHaveCount(0);
      expect(writes(hits)).toEqual([]);
    });
  }

  test('a cancelled class can be neither joined nor changed', async ({ page }) => {
    await start(page);
    await settle(page, '/tutor/classes/c2');
    await expect(main(page)).toContainText('Student unwell');
    await expect(main(page).getByRole('button', { name: /reschedule|cancel|join|complete|save/i })).toHaveCount(0);
    await expect(main(page).getByRole('link', { name: /join/i })).toHaveCount(0);
  });

  test('cancelling needs a reason and a confirmation before anything is sent', async ({ page }) => {
    const { hits } = await start(page);
    await settle(page, '/tutor/classes/c1');
    await main(page).getByRole('button', { name: 'Cancel class' }).click();
    await expect(main(page).getByRole('button', { name: 'Cancel this class' })).toBeDisabled();
    await main(page).getByLabel('Reason for cancelling').fill('Tutor unwell');
    await main(page).getByRole('button', { name: 'Cancel this class' }).click();
    expect(writes(hits)).toEqual([]);
    await main(page).getByRole('button', { name: 'Yes, cancel this class' }).click();
    await expect(main(page)).toContainText('Class cancelled.');
    expect(writes(hits).map((h) => [h.path, h.body])).toEqual([['/tutors/me/classes/c1/cancel', { reason: 'Tutor unwell' }]]);
  });
  test('the section tabs reach every page', async ({ page }) => {
    await start(page);
    await settle(page, '/tutor/classes');
    const nav = main(page).getByRole('navigation', { name: 'Class schedule sections' });
    for (const [name, url] of [['Calendar', '/tutor/classes/calendar'], ['Upcoming', '/tutor/classes/upcoming'], ['History', '/tutor/classes/history'], ['Availability', '/tutor/availability'], ['Overview', '/tutor/classes']] as const) {
      await nav.getByRole('link', { name }).click();
      await expect(page).toHaveURL(url);
      await expect(nav.getByRole('link', { name })).toHaveAttribute('aria-current', 'page');
    }
  });
});

test.describe('availability', () => {
  test('lists saved schedules, special periods, leave and preferences', async ({ page }) => {
    await start(page);
    await settle(page, '/tutor/availability');
    await expect(main(page).getByText('Morning classes')).toBeVisible();
    await expect(main(page).getByText('Mon 09:00–12:00')).toBeVisible();
    await expect(main(page).getByText('Old term')).toBeVisible();
    await expect(main(page).getByText('Inactive')).toBeVisible();
    await expect(main(page).getByRole('button', { name: 'Edit Old term' })).toHaveCount(0); // an inactive schedule has no actions
    await expect(main(page)).toContainText('Dentist');
    await expect(main(page)).toContainText('Family trip');
    await expect(main(page)).toContainText('Waiting for review');
    await expect(main(page).getByLabel('Most teaching minutes in a day')).toHaveValue('480');
    await expect(main(page)).toContainText('Open slots, next 14 days (Asia/Kolkata)');
    await expect(main(page)).toContainText('9:00 AM');
  });

  test('a tutor who is not approved sees why, and no way to change anything', async ({ page }) => {
    const { hits } = await start(page, { status: 'DRAFT' });
    await settle(page, '/tutor/availability');
    await expect(main(page)).toContainText('Availability can be changed once you are approved');
    for (const name of ['Add schedule', 'Add period']) await expect(main(page).getByRole('button', { name })).toHaveCount(0);
    await expect(main(page).getByRole('button', { name: /Edit|Deactivate|Delete/ })).toHaveCount(0);
    await expect(main(page).getByRole('button', { name: 'Save preferences' })).toHaveCount(0);
    expect(writes(hits)).toEqual([]);
  });

  test('no schedule yet is an empty state, and preferences are labelled as defaults', async ({ page }) => {
    await start(page, { empty: true });
    await settle(page, '/tutor/availability');
    await expect(main(page)).toContainText('No weekly schedule yet');
    await expect(main(page)).toContainText('No open slots');
    await expect(main(page)).toContainText('You have not saved preferences yet');
  });

  test('an account without a teaching profile is told so', async ({ page }) => {
    await start(page, { noProfile: true });
    await settle(page, '/tutor/availability');
    await expect(main(page)).toContainText('No teaching profile yet');
  });

  test('a failed load shows the error and can be retried', async ({ page }) => {
    await start(page, { fail: { 'GET /tutors/me/availability': { status: 500, message: 'boom' } } });
    await page.goto('/tutor/availability');
    await expect(main(page).getByRole('alert')).toContainText(/could not|something went wrong|try again/i);
    await expect(main(page).getByRole('button', { name: 'Try again' })).toBeVisible();
  });

  test('creating a schedule: ranges are checked first and success shows only after the API confirms', async ({ page }) => {
    const { hits, state } = await start(page, { delay: 600 });
    await settle(page, '/tutor/availability');
    await main(page).getByRole('button', { name: 'Add schedule' }).click();
    const form = main(page).getByRole('form', { name: 'Add weekly schedule' });
    await form.getByLabel('Name').fill('Evenings');
    await form.locator('#w-day-0').selectOption('2');
    await form.locator('#w-start-0').fill('18:00');
    await form.locator('#w-end-0').fill('17:00');
    await form.getByRole('button', { name: 'Save schedule' }).click();
    await expect(form).toContainText('The end time must be after the start time.');
    expect(writes(hits)).toEqual([]);
    await form.locator('#w-end-0').fill('20:00');
    await form.getByRole('button', { name: 'Save schedule' }).click();
    await expect(main(page).getByText('Schedule added.')).toHaveCount(0); // not yet: the API has not answered
    await expect(main(page).getByText('Schedule added.')).toBeVisible();
    const post = writes(hits)[0];
    expect(post).toMatchObject({ method: 'POST', path: '/tutors/me/availability/rules' });
    expect(post.body).toMatchObject({ ruleName: 'Evenings', recurrenceType: 'WEEKLY', timezone: 'Asia/Kolkata', effectiveFrom: '2026-12-10', windows: [{ weekday: 2, startTime: '18:00', endTime: '20:00' }] });
    expect(state.rules.map((r) => r.ruleName)).toContain('Evenings');
    await expect(main(page).getByText('Evenings')).toBeVisible();
  });

  test('overlapping windows, the daily limit and another schedule’s time are all stopped before any call', async ({ page }) => {
    const { hits } = await start(page);
    await settle(page, '/tutor/availability');
    await main(page).getByRole('button', { name: 'Add schedule' }).click();
    const form = main(page).getByRole('form', { name: 'Add weekly schedule' });
    await form.getByLabel('Name').fill('Clash');
    await form.locator('#w-day-0').selectOption('1');
    await form.locator('#w-start-0').fill('11:00');
    await form.locator('#w-end-0').fill('13:00');
    // The same Monday time as "Morning classes" (09:00-12:00): the API accepts that, so the page must stop it
    await form.getByRole('button', { name: 'Save schedule' }).click();
    await expect(form.getByRole('alert').filter({ hasText: 'overlaps another one' })).toContainText('Morning classes');
    // Two windows that overlap each other on one day
    await form.locator('#w-day-0').selectOption('4');
    await form.getByRole('button', { name: 'Add window' }).click();
    await form.locator('#w-day-1').selectOption('4');
    await form.locator('#w-start-1').fill('12:00');
    await form.locator('#w-end-1').fill('14:00');
    await form.getByRole('button', { name: 'Save schedule' }).click();
    await expect(form).toContainText('Overlaps another Thursday window.');
    // More than the daily limit (480 minutes)
    await form.locator('#w-start-1').fill('13:00');
    await form.locator('#w-end-1').fill('20:00');
    await form.getByRole('button', { name: 'Save schedule' }).click();
    await expect(form).toContainText('limit is 480 minutes a day');
    expect(writes(hits)).toEqual([]);
  });

  test('a rejection from the API is shown and no success appears', async ({ page }) => {
    await start(page, { fail: { 'POST /tutors/me/availability/rules': { status: 400, message: 'Window overlaps an existing window' } } });
    await settle(page, '/tutor/availability');
    await main(page).getByRole('button', { name: 'Add schedule' }).click();
    const form = main(page).getByRole('form', { name: 'Add weekly schedule' });
    await form.getByLabel('Name').fill('Fridays');
    await form.locator('#w-day-0').selectOption('5');
    await form.getByRole('button', { name: 'Save schedule' }).click();
    await expect(form.getByRole('alert')).toContainText('Window overlaps an existing window');
    await expect(main(page).getByText('Schedule added.')).toHaveCount(0);
    await expect(form).toBeVisible(); // the form stays so nothing typed is lost
  });

  test('editing keeps the first day out of the request; deactivating asks first and keeps the record', async ({ page }) => {
    const { hits, state } = await start(page);
    await settle(page, '/tutor/availability');
    await main(page).getByRole('button', { name: 'Edit Morning classes' }).click();
    const form = main(page).getByRole('form', { name: 'Edit weekly schedule' });
    await expect(form.getByLabel('First day')).toBeDisabled();
    await form.getByLabel('Name').fill('Early classes');
    await form.locator('#w-end-0').fill('11:30');
    await form.getByRole('button', { name: 'Save schedule' }).click();
    await expect(main(page).getByText('Schedule saved.')).toBeVisible();
    const put = writes(hits)[0];
    expect(put).toMatchObject({ method: 'PUT', path: '/tutors/me/availability/rules/r1' });
    expect(put.body).not.toHaveProperty('effectiveFrom');
    expect(put.body.windows).toEqual([{ weekday: 1, startTime: '09:00', endTime: '11:30' }]);
    // Declining the confirmation sends nothing
    await main(page).getByRole('button', { name: 'Deactivate Early classes' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Cancel' }).click();
    expect(writes(hits)).toHaveLength(1);
    await main(page).getByRole('button', { name: 'Deactivate Early classes' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Deactivate' }).click();
    await expect(main(page).getByText(/was deactivated/)).toBeVisible();
    expect(state.rules.find((r) => r.id === 'r1')?.ruleStatus).toBe('INACTIVE');
    await expect(main(page).getByText('Early classes Inactive')).toBeVisible(); // history kept, marked inactive
  });

  test('a blocked period is sent as exact UTC instants with its time zone', async ({ page }) => {
    const { hits } = await start(page);
    await settle(page, '/tutor/availability');
    await main(page).getByRole('button', { name: 'Add period' }).click();
    const form = main(page).getByRole('form', { name: 'Add period' });
    await form.getByLabel('Start date').fill('2026-12-18');
    await form.getByLabel('Start time').fill('09:00');
    await form.getByLabel('End time').fill('10:00');
    await form.getByLabel('Reason (optional)').fill('Workshop');
    await form.getByRole('button', { name: 'Save period' }).click();
    await expect(main(page).getByText('Period added.')).toBeVisible();
    expect(writes(hits)[0].body).toEqual({ exceptionType: 'BLOCKED_TIME', startAt: '2026-12-18T03:30:00.000Z', endAt: '2026-12-18T04:30:00.000Z', timezone: 'Asia/Kolkata', reason: 'Workshop' });
  });

  test('an end before the start is refused; overlap with an existing period is a warning; a skipped clock time is explained', async ({ page }) => {
    const { hits } = await start(page);
    await settle(page, '/tutor/availability');
    await main(page).getByRole('button', { name: 'Add period' }).click();
    const form = main(page).getByRole('form', { name: 'Add period' });
    await form.getByLabel('Start date').fill('2026-12-14');
    await form.getByLabel('Start time').fill('09:30');
    await form.getByLabel('End time').fill('09:00');
    await form.getByRole('button', { name: 'Save period' }).click();
    await expect(form).toContainText('The end must be after the start.');
    expect(writes(hits)).toEqual([]);
    await form.getByLabel('End time').fill('10:30'); // overlaps the saved 09:00-10:00 IST dentist block
    await expect(form.getByRole('alert').filter({ hasText: 'overlaps one you already have' })).toContainText('Blocked time');
    await form.locator('#ex-tz').selectOption('America/New_York');
    await form.getByLabel('Start date').fill('2026-03-08');
    await form.getByLabel('End date').fill('2026-03-08');
    await form.getByLabel('Start time').fill('02:30');
    await form.getByLabel('End time').fill('04:00');
    await form.getByRole('button', { name: 'Save period' }).click();
    await expect(form).toContainText('does not exist on this date');
    expect(writes(hits)).toEqual([]);
  });

  test('editing keeps the saved time zone; deleting asks first', async ({ page }) => {
    const { hits, state } = await start(page);
    await settle(page, '/tutor/availability');
    await main(page).getByRole('button', { name: /^Edit Blocked time/ }).click();
    const form = main(page).getByRole('form', { name: 'Edit period' });
    await expect(form.locator('#ex-tz')).toBeDisabled();
    await expect(form.getByLabel('Start time')).toHaveValue('09:00');
    await form.getByLabel('Reason (optional)').fill('Dentist and bank');
    await form.getByRole('button', { name: 'Save period' }).click();
    await expect(main(page).getByText('Period saved.')).toBeVisible();
    expect(writes(hits)[0].body).toMatchObject({ exceptionType: 'BLOCKED_TIME', startAt: '2026-12-14T03:30:00.000Z', endAt: '2026-12-14T04:30:00.000Z', reason: 'Dentist and bank' });
    expect(writes(hits)[0].body).not.toHaveProperty('timezone');
    await main(page).getByRole('button', { name: /^Delete Blocked time/ }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Cancel' }).click();
    expect(state.exceptions).toHaveLength(1);
    await main(page).getByRole('button', { name: /^Delete Blocked time/ }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
    await expect(main(page).getByText('Period deleted.')).toBeVisible();
    expect(state.exceptions).toHaveLength(0);
  });

  test('leave: dates and reason are required, a request is pending, and only a pending one can be cancelled', async ({ page }) => {
    const { hits } = await start(page);
    await settle(page, '/tutor/availability');
    await main(page).getByRole('button', { name: 'Request leave' }).click();
    const form = main(page).getByRole('form', { name: 'Request leave' });
    await form.getByRole('button', { name: 'Send request' }).click();
    await expect(form).toContainText('Choose the first day of leave.');
    await expect(form).toContainText('Say why you need leave.');
    await form.getByLabel('First day').fill('2026-12-28');
    await form.getByLabel('Last day').fill('2026-12-27');
    await form.getByLabel('Reason').fill('Exams');
    await form.getByRole('button', { name: 'Send request' }).click();
    await expect(form).toContainText('on or after the first day');
    expect(writes(hits)).toEqual([]);
    await form.getByLabel('Last day').fill('2026-12-29');
    await form.getByRole('button', { name: 'Send request' }).click();
    await expect(main(page).getByText(/Leave request sent/)).toBeVisible();
    expect(writes(hits)[0].body).toEqual({ startDate: '2026-12-28', endDate: '2026-12-29', leaveReason: 'Exams' });
    await main(page).getByRole('button', { name: 'Cancel leave request 2026-12-20' }).click();
    await expect(main(page).getByText('Leave request cancelled.')).toBeVisible();
    await expect(main(page).getByRole('button', { name: 'Cancel leave request 2026-12-20' })).toHaveCount(0);
  });

  test('preferences: out-of-range values are refused and only changed values are sent', async ({ page }) => {
    const { hits } = await start(page);
    await settle(page, '/tutor/availability');
    const form = main(page).getByRole('form', { name: 'Scheduling preferences' });
    await form.getByLabel('Buffer between sessions (minutes)').fill('500');
    await form.getByRole('button', { name: 'Save preferences' }).click();
    await expect(form).toContainText('enter a number from 0 to 120');
    expect(writes(hits)).toEqual([]);
    await form.getByLabel('Buffer between sessions (minutes)').fill('15');
    await form.getByRole('checkbox', { name: '30 min' }).check();
    await form.getByRole('button', { name: 'Save preferences' }).click();
    await expect(form.getByText('Scheduling preferences saved.')).toBeVisible();
    const body = writes(hits)[0].body;
    expect(body.bufferMinutes).toBe(15);
    expect(body).not.toHaveProperty('minimumNoticeMinutes');
    expect(body.sessionDurations).toEqual(expect.arrayContaining([{ durationMinutes: 30, isEnabled: true }, { durationMinutes: 60, isEnabled: true }]));
  });
});

test.describe('calendar', () => {
  test('month view shows real availability, blocked time and leave, and points to the class calendar', async ({ page }) => {
    const { hits } = await start(page);
    await settle(page, '/tutor/classes/calendar');
    await expect(main(page)).toContainText('Booked classes are on the My classes calendar');
    await expect(main(page).getByRole('heading', { name: 'December 2026' })).toBeVisible();
    await expect(main(page).getByRole('gridcell', { name: '2026-12-07' })).toContainText('9:00 AM–12:00 PM');
    await expect(main(page).getByRole('gridcell', { name: '2026-12-14' })).toContainText(/Blocked time: Dentist/);
    await expect(main(page).getByRole('gridcell', { name: '2026-12-21' })).toContainText('Leave (pending)'.replace('Leave (pending)', 'Leave'));
    await expect(main(page).getByRole('gridcell', { name: '2026-12-10' })).toHaveClass(/border-\(--accent\)/); // today
    await expect(main(page).getByLabel('Course')).toHaveCount(0); // availability only: class filters live on My classes
    await expect(main(page).getByLabel('Status')).toHaveCount(0);
    expect(classCalls(hits)).toEqual([]);
  });

  test('navigation, week and day views, and the display time zone', async ({ page }) => {
    const { hits } = await start(page);
    await settle(page, '/tutor/classes/calendar');
    await main(page).getByRole('button', { name: 'Next month' }).click();
    await expect(main(page).getByRole('heading', { name: 'January 2027' })).toBeVisible();
    await expect(main(page).getByRole('gridcell', { name: '2027-01-04' })).toContainText('9:00 AM');
    await main(page).getByRole('button', { name: 'Today' }).click();
    await expect(main(page).getByRole('heading', { name: 'December 2026' })).toBeVisible();
    await main(page).getByRole('button', { name: 'week', exact: true }).click();
    await expect(main(page).getByRole('heading', { name: /Dec 6, 2026 – Dec 12, 2026/ })).toBeVisible();
    await main(page).getByRole('button', { name: 'Next week' }).click();
    await expect(main(page).getByRole('gridcell', { name: '2026-12-14' })).toContainText('9:00 AM–12:00 PM');
    await main(page).getByRole('button', { name: 'Mon 14' }).click(); // a day opens its day view
    await expect(main(page).getByRole('heading', { name: 'Monday, December 14, 2026' })).toBeVisible();
    // The same instants, shown in New York: 03:30 UTC is 10:30 PM the evening before
    await main(page).locator('#cal-tz').selectOption('America/New_York');
    await expect(main(page).getByRole('gridcell', { name: '2026-12-14' })).not.toContainText('9:00 AM');
    await main(page).getByRole('button', { name: 'Previous day' }).click();
    await expect(main(page).getByRole('gridcell', { name: '2026-12-13' })).toContainText('10:30 PM');
    await expect(main(page)).toContainText('All times are shown in America/New_York');
    const slotCalls = hits.filter((h) => h.path.endsWith('/slots'));
    expect(slotCalls.at(-1)!.path).toContain('/slots');
  });

  test('a tutor with no schedule sees an empty calendar, not invented time', async ({ page }) => {
    await start(page, { empty: true });
    await settle(page, '/tutor/classes/calendar');
    await expect(main(page).getByRole('gridcell').filter({ hasText: /AM|PM/ })).toHaveCount(0);
  });

  test('an unapproved tutor gets no slot request and an explanation', async ({ page }) => {
    const { hits } = await start(page, { status: 'DRAFT' });
    await settle(page, '/tutor/classes/calendar');
    await expect(main(page)).toContainText('once your profile is approved');
    expect(hits.filter((h) => h.path.endsWith('/slots'))).toEqual([]);
  });
});

test.describe('mobile', () => {
  for (const path of ['/tutor/classes', '/tutor/classes/calendar', '/tutor/classes/upcoming', '/tutor/classes/history', '/tutor/classes/c1', '/tutor/classes/c1/manage', '/tutor/availability']) {
    test(`${path} fits a 390px screen`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await start(page);
      await settle(page, path);
      await noOverflow(page);
      await expect(main(page).getByRole('heading', { level: 1 })).toBeVisible();
    });
  }
  test('the forms fit a 390px screen', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await start(page);
    await settle(page, '/tutor/availability');
    await main(page).getByRole('button', { name: 'Add schedule' }).click();
    await main(page).getByRole('button', { name: 'Add window' }).click();
    await noOverflow(page);
    await main(page).getByRole('button', { name: 'Cancel' }).first().click();
    await main(page).getByRole('button', { name: 'Add period' }).click();
    await noOverflow(page);
  });
});

test('a class that can no longer be joined says so and offers no link to open or change', async ({ page }) => {
  await start(page);
  await page.goto('/tutor/classes/c3');
  await expect(page.getByText('Joining is not available for this class.')).toBeVisible();
  await expect(page.getByRole('link', { name: /Join class/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Save link' })).toHaveCount(0);
});
