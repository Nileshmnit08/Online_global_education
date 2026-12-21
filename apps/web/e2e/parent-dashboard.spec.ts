import { expect, test, type Page } from '@playwright/test';

// EDU-PAR-002: the parent dashboard, against a mocked API that answers the way the real one does
// (NOT_INTEGRATED sections, RESTRICTED sections, 403 for a report card the link does not share).
// Screenshots go to test-results unless a sprint's evidence folder is named, so a routine run never overwrites evidence.
const EVIDENCE = process.env.PARENT_EVIDENCE ?? 'test-results/parent-evidence';

const ASHA = '11111111-1111-4111-8111-111111111111';
const ROHAN = '22222222-2222-4222-8222-222222222222';
const ALL = ['VIEW_PROFILE', 'VIEW_ENROLMENT', 'VIEW_PROGRESS', 'VIEW_ATTENDANCE', 'VIEW_ASSIGNMENTS', 'VIEW_RESULTS', 'RECEIVE_NOTIFICATIONS'];

type Child = { studentId: string; studentName: string; accessStatus: string; enrolmentCount: number; grantedPermissions: string[] };
const child = (studentId: string, studentName: string, grantedPermissions = ALL, accessStatus = 'ACTIVE'): Child =>
  ({ studentId, studentName: accessStatus === 'ACTIVE' ? studentName : 'Pending Verification', accessStatus, enrolmentCount: 1, grantedPermissions: accessStatus === 'ACTIVE' ? grantedPermissions : [] });

const NOT_INTEGRATED = { integrationStatus: 'NOT_INTEGRATED' };
const restricted = (p: string) => ({ status: 'RESTRICTED', requiredPermission: p });

function summary(c: Child) {
  const has = (p: string) => c.grantedPermissions.includes(p);
  return {
    overview: has('VIEW_PROFILE') || has('VIEW_ENROLMENT')
      ? {
          studentProfile: { studentId: c.studentId, displayName: c.studentName, profilePhotoId: null, timezone: 'Asia/Kolkata', academicStatus: 'ACTIVE' },
          academicContexts: [{ enrolmentId: 'e1', pathwayName: 'CBSE Grade 8', pathwayType: 'SCHOOL', status: 'ACTIVE' }],
          selectedContext: { enrolmentId: 'e1', pathwayName: 'CBSE Grade 8', status: 'ACTIVE' },
          activeCourses: [{ id: 'ce1', courseId: 'c1', status: 'ACTIVE' }, { id: 'ce2', courseId: 'c2', status: 'ACTIVE' }],
          groups: [{ groupId: 'g1', groupName: 'Section B', groupType: 'SECTION' }],
        }
      : restricted('VIEW_PROFILE'),
    attendance: has('VIEW_ATTENDANCE') ? { ...NOT_INTEGRATED, attendancePercentage: null } : restricted('VIEW_ATTENDANCE'),
    assignments: has('VIEW_ASSIGNMENTS') ? { integrationStatus: 'AVAILABLE' } : restricted('VIEW_ASSIGNMENTS'),
    results: has('VIEW_RESULTS') ? { ...NOT_INTEGRATED, items: [] } : restricted('VIEW_RESULTS'),
    learningProgress: has('VIEW_PROGRESS') ? { ...NOT_INTEGRATED, courses: [] } : restricted('VIEW_PROGRESS'),
    upcomingActivities: has('VIEW_ENROLMENT')
      ? { integrationStatus: 'AVAILABLE', events: [{ id: 'ev1', title: 'Term 2 begins', eventType: 'TERM', startDatetime: '2027-01-04T03:30:00.000Z', endDatetime: '2027-01-04T11:30:00.000Z', timezone: 'Asia/Kolkata' }] }
      : restricted('VIEW_ENROLMENT'),
    notifications: has('RECEIVE_NOTIFICATIONS') ? { ...NOT_INTEGRATED, items: [] } : restricted('RECEIVE_NOTIFICATIONS'),
  };
}

function reportCard(c: Child, empty = false) {
  const marks = c.grantedPermissions.includes('VIEW_RESULTS') && c.grantedPermissions.includes('VIEW_ASSIGNMENTS');
  return {
    studentId: c.studentId, studentName: c.studentName, studentEmail: null, generatedAt: '2026-12-21T06:00:00.000Z',
    courseCompletionPercentage: empty ? null : 64, assignmentAverage: marks && !empty ? 81 : null, examinationAverage: marks && !empty ? 77 : null,
    attendance: c.grantedPermissions.includes('VIEW_ATTENDANCE')
      ? (empty ? { totalSessions: 0, present: 0, late: 0, excused: 0, absent: 0, attendanceRate: null } : { totalSessions: 8, present: 5, late: 1, excused: 1, absent: 1, attendanceRate: 75 })
      : null,
    subjects: empty ? [] : [
      { subjectId: 's1', subjectName: 'Mathematics', completionPercentage: 70, assessmentAverage: marks ? 84 : null, grade: marks ? 'A' : 'N/A', performanceCategory: marks ? 'STRONG' : 'INSUFFICIENT_DATA' },
      { subjectId: 's2', subjectName: 'Physics', completionPercentage: 40, assessmentAverage: null, grade: 'N/A', performanceCategory: 'INSUFFICIENT_DATA' },
    ],
    coursesWithoutSubject: 0,
  };
}

const NOTES = [
  { id: 'n1', category: 'ASSIGNMENT', title: 'New assignment set', message: 'Linear equations practice is due on Friday.', priority: 'NORMAL', readAt: null, createdAt: '2026-12-20T09:00:00.000Z', deepLinkType: null, deepLinkReference: null },
  { id: 'n2', category: 'LIVE_CLASS', title: 'Class rescheduled', message: 'Physics moved to Tuesday 5 pm.', priority: 'NORMAL', readAt: '2026-12-19T10:00:00.000Z', createdAt: '2026-12-19T08:00:00.000Z', deepLinkType: null, deepLinkReference: null },
];

// EDU-PAR-004: a month of attendance as the API returns it. Months up to November 2026 have marked classes on
// weekdays; later months have none. The 18th is a holiday in October.
const MARKS: Record<string, string> = { '2026-11-03': 'ABSENT', '2026-11-10': 'LATE', '2026-11-24': 'EXCUSED', '2026-10-14': 'ABSENT' };
function monthOf(month: string, empty: boolean, test: boolean) {
  const [y, m] = month.split('-').map(Number);
  const n = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const marked = !empty && month <= '2026-11';
  const tally = { present: 0, late: 0, excused: 0, absent: 0 };
  let teachingDays = 0;
  let holidays = 0;
  const days = Array.from({ length: n }, (_, i) => {
    const date = `${month}-${String(i + 1).padStart(2, '0')}`;
    const weekday = new Date(date + 'T00:00:00Z').getUTCDay();
    const holiday = date === '2026-10-16' ? 'Festival holiday' : null;
    const teachingDay = weekday > 0 && weekday < 6 && !holiday;
    if (teachingDay) teachingDays++;
    if (holiday) holidays++;
    const status = marked && teachingDay ? (MARKS[date] ?? 'PRESENT') : null;
    if (status) tally[status.toLowerCase() as keyof typeof tally]++;
    return {
      date, weekday, teachingDay, holiday, status, countedInTotals: !holiday,
      classes: status ? [{ classId: `c-${date}`, title: `${test ? '[TEST] ' : ''}Mathematics class`, courseTitle: 'Mathematics 8', startAt: `${date}T10:00:00.000Z`, endAt: `${date}T11:00:00.000Z`, status, isTest: test }] : [],
    };
  });
  const total = tally.present + tally.late + tally.excused + tally.absent;
  const summary = { month, ...tally, totalSessions: total, attendanceRate: total ? Math.round(((tally.present + tally.late) / total) * 10000) / 100 : null, teachingDays, holidays, unmarkedTeachingDays: teachingDays - total };
  return { summary, days, containsTestData: test && total > 0 };
}
function monthly(studentId: string, month: string, empty: boolean, test: boolean) {
  const [y, m] = month.split('-').map(Number);
  const prev = new Date(Date.UTC(y, m - 2, 1));
  const previousMonth = `${prev.getUTCFullYear()}-${String(prev.getUTCMonth() + 1).padStart(2, '0')}`;
  const cur = monthOf(month, empty, test);
  const before = monthOf(previousMonth, empty, test);
  return {
    studentId, studentName: 'Asha Iyer', month, timezone: 'UTC', days: cur.days, summary: cur.summary, previous: before.summary,
    rateChange: cur.summary.attendanceRate !== null && before.summary.attendanceRate !== null ? Math.round((cur.summary.attendanceRate - before.summary.attendanceRate) * 100) / 100 : null,
    containsTestData: cur.containsTestData,
  };
}
function academicRecord(c: Child, empty: boolean, test: boolean) {
  const t = test ? '[TEST] ' : '';
  const result = (id: string, subject: string, title: string, heldAt: string, marks: number, grade: string) => ({
    id, examinationId: `e-${id}`, examinationTitle: `${t}${title}`, subjectId: subject, subjectName: subject, courseTitle: `${subject} 8`, maximumMarks: 100,
    marksObtained: marks, percentage: marks, grade, passStatus: 'PASS', heldAt, publishedAt: heldAt, isTest: test,
  });
  const has = (p: string) => c.grantedPermissions.includes(p);
  return {
    studentId: c.studentId, studentName: c.studentName,
    results: has('VIEW_RESULTS') ? (empty ? [] : [
      result('r2', 'Mathematics', 'Mathematics November Unit Test', '2026-11-23T09:00:00.000Z', 74, 'B'),
      result('r1', 'Mathematics', 'Mathematics October Unit Test', '2026-10-19T09:00:00.000Z', 68, 'C'),
      result('r3', 'Physics', 'Physics November Unit Test', '2026-11-24T09:00:00.000Z', 61, 'C'),
    ]) : null,
    resultsRestriction: has('VIEW_RESULTS') ? null : 'Missing required guardian permission: VIEW_RESULTS',
    feedback: has('VIEW_ASSIGNMENTS') ? (empty ? [] : [{
      id: 'f1', assignmentId: 'a9', assignmentTitle: `${t}Mathematics Worksheet 1`, subjectId: 's1', subjectName: 'Mathematics', courseTitle: 'Mathematics 8', tutorName: 'Ravi Kumar',
      marksObtained: 39, maximumMarks: 50, percentage: 78, feedback: `${t}Good understanding of basic concepts. Needs additional practice with advanced problem-solving.`, releasedAt: '2026-11-20T09:00:00.000Z', isTest: test,
    }]) : null,
    feedbackRestriction: has('VIEW_ASSIGNMENTS') ? null : 'Missing required guardian permission: VIEW_ASSIGNMENTS',
    containsTestData: test && !empty,
  };
}

interface Scenario {
  children?: Child[];
  failDashboard?: boolean;
  refuseDashboard?: boolean;
  failReportCard?: boolean;
  emptyReportCard?: boolean;
  notifications?: typeof NOTES;
  /** EDU-PAR-004: the child's records carry the [TEST] label. */
  testData?: boolean;
}

async function open(page: Page, s: Scenario = {}) {
  const children = s.children ?? [child(ASHA, 'Asha Iyer')];
  const seen: string[] = [];
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => localStorage.setItem('edu.session', '1'));
  await page.route('**/api/v1/**', (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace('/api/v1', '');
    seen.push(path + url.search);
    const ok = (data: unknown) => route.fulfill({ json: { data, meta: {}, error: null } });
    const fail = (status: number, message: string) => route.fulfill({ status, json: { data: null, error: { code: 'X', message } } });
    if (path === '/identity/refresh') return ok({ accessToken: 't', expiresInSeconds: 900, user: { id: 'p1', email: 'parent@example.test', roles: ['PARENT'], fullName: 'Meera Iyer' } });
    if (path === '/users/me/profile') return ok({ profile: { preferredLanguage: null } });
    if (path === '/students/me/notifications/unread-count') return ok({ unreadCount: (s.notifications ?? NOTES).filter((n) => !n.readAt).length });
    if (path === '/students/me/notifications') return ok({ notifications: s.notifications ?? NOTES, unreadCount: (s.notifications ?? NOTES).filter((n) => !n.readAt).length, total: (s.notifications ?? NOTES).length });
    if (path === '/parents/me/dashboard') {
      if (s.failDashboard) return fail(503, 'Service unavailable');
      if (s.refuseDashboard) return fail(403, 'Active verified guardian relationship required');
      const asked = url.searchParams.get('studentId');
      const active = children.filter((c) => c.accessStatus === 'ACTIVE');
      if (asked && !active.some((c) => c.studentId === asked)) return fail(403, 'Active verified guardian relationship required');
      const picked = active.find((c) => c.studentId === asked) ?? active[0];
      return ok({ parentProfile: { firstName: 'Meera', lastName: 'Iyer', displayName: 'Meera Iyer' }, children, selectedChildId: picked?.studentId, summary: picked ? summary(picked) : null });
    }
    const card = /^\/analytics\/parents\/me\/children\/([^/]+)\/report-card$/.exec(path);
    if (card) {
      const c = children.find((x) => x.studentId === card[1] && x.accessStatus === 'ACTIVE');
      if (!c || !c.grantedPermissions.includes('VIEW_PROGRESS')) return fail(403, 'An active guardian link with progress sharing is required for child analytics.');
      if (s.failReportCard) return fail(500, 'Internal error');
      return ok(reportCard(c, s.emptyReportCard));
    }
    if (path === '/parents/me/children/assignments') {
      const shared = children.filter((c) => c.accessStatus === 'ACTIVE');
      return ok({
        children: shared.map((c) => ({ studentId: c.studentId, studentName: c.studentName, shared: c.grantedPermissions.includes('VIEW_ASSIGNMENTS'), summary: null })),
        courses: [],
        items: shared.some((c) => c.grantedPermissions.includes('VIEW_ASSIGNMENTS'))
          ? [{ studentId: shared[0].studentId, studentName: shared[0].studentName, assignmentId: 'a1', title: 'Linear equations practice', courseId: 'c1', courseName: 'Mathematics 8', moduleTitle: null, lessonTitle: null, dueAt: '2027-01-08T12:00:00.000Z', status: 'NOT_STARTED', submittedAt: null, gradedAt: null, marksAwarded: null, maximumMarks: 20, gradeReleased: false }]
          : [],
      });
    }
    const month = /^\/parents\/me\/children\/([^/]+)\/attendance\/monthly$/.exec(path);
    if (month) {
      const c = children.find((x) => x.studentId === month[1] && x.accessStatus === 'ACTIVE');
      if (!c) return fail(403, 'Active verified guardian relationship required');
      if (!c.grantedPermissions.includes('VIEW_ATTENDANCE')) return fail(403, 'Missing required guardian permission: VIEW_ATTENDANCE');
      return ok(monthly(c.studentId, url.searchParams.get('month') ?? '2026-12', !!s.emptyReportCard, !!s.testData));
    }
    const record = /^\/parents\/me\/children\/([^/]+)\/academic-record$/.exec(path);
    if (record) {
      const c = children.find((x) => x.studentId === record[1] && x.accessStatus === 'ACTIVE');
      if (!c) return fail(403, 'Active verified guardian relationship required');
      return ok(academicRecord(c, !!s.emptyReportCard, !!s.testData));
    }
    if (path === '/parents/me/children/classes/summary') {
      return ok({
        children: children.filter((c) => c.accessStatus === 'ACTIVE').map((c) => ({ studentId: c.studentId, studentName: c.studentName, shared: true, counts: { today: 0, upcoming: 1, completed: 2, cancelled: 0, total: 3 }, next: null })),
        courses: [], recentCompleted: [], recentCancelled: [],
      });
    }
    return ok({});
  });
  await page.goto('/parent/dashboard');
  return { seen, errors };
}

const main = (page: Page) => page.getByRole('main');
const card = (page: Page, title: string) => main(page).locator('section').filter({ has: page.getByRole('heading', { name: title, exact: true }) });

test('before: the dashboard as it was (evidence only)', async ({ page }) => {
  test.skip(!process.env.PAR002_BEFORE, 'Only for the before screenshots');
  for (const [w, h, name] of [[1440, 1000, 'desktop'], [820, 1100, 'tablet'], [390, 900, 'mobile']] as const) {
    await page.setViewportSize({ width: w, height: h });
    await open(page, { children: [child(ASHA, 'Asha Iyer'), child(ROHAN, 'Rohan Iyer')] });
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${EVIDENCE}/before-${name}.png`, fullPage: true });
  }
});

test.describe('EDU-PAR-002 parent dashboard', () => {
  test('one child with everything shared: every section shows the records, and nothing invented', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    const { seen, errors } = await open(page);
    await expect(main(page).getByRole('heading', { name: /Welcome, Meera/ })).toBeVisible();
    await expect(main(page).getByText('Parent of Asha Iyer')).toBeVisible();

    const progress = card(page, 'Academic progress');
    await expect(progress.getByRole('progressbar', { name: 'Mathematics course completion' })).toHaveAttribute('aria-valuenow', '70');
    await expect(progress.getByRole('progressbar', { name: 'Physics course completion' })).toHaveAttribute('aria-valuenow', '40');
    await expect(progress).toContainText('84%');

    const attendance = card(page, 'Attendance');
    await expect(attendance).toContainText('75%');
    await expect(attendance).toContainText('5 present');
    await expect(attendance).toContainText('1 absent');

    const learning = card(page, 'Learning information');
    await expect(learning).toContainText('CBSE Grade 8');
    await expect(learning).toContainText('Section B');

    await expect(card(page, 'Upcoming activities')).toContainText('Term 2 begins');
    const updates = card(page, 'Notifications');
    await expect(updates).toContainText('New assignment set');
    await expect(updates.getByText('Unread', { exact: true })).toHaveCount(1);

    // Fees and messages: no permission for fees, and parent messaging has no data source; nothing is made up.
    await expect(card(page, 'Fees & payments')).toHaveCount(0);
    await expect(card(page, 'Messages')).toContainText('not available');
    await expect(main(page)).not.toContainText('₹');

    // Quick navigation reuses the portal's routes.
    const quick = main(page).getByRole('navigation', { name: 'Quick navigation' });
    await expect(quick.getByRole('link', { name: 'Child profile' })).toHaveAttribute('href', '/parent/children');
    await expect(quick.getByRole('link', { name: /Notifications/ })).toHaveAttribute('href', '/parent/notifications');
    await expect(quick.getByRole('link', { name: 'Settings' })).toHaveAttribute('href', '/parent/settings');

    await page.screenshot({ path: `${EVIDENCE}/after-desktop.png`, fullPage: true });
    // Each source is asked once; the browser never sends another child's id on its own.
    expect(seen.filter((p) => p.startsWith('/parents/me/dashboard')).length).toBe(1);
    expect(seen.filter((p) => p.includes('/report-card')).length).toBe(1);
    expect(seen.filter((p) => p === '/students/me/notifications/unread-count').length).toBe(1);
    expect(errors).toEqual([]);
  });

  test('several children: switching asks for the chosen child, and the cards follow', async ({ page }) => {
    const { seen } = await open(page, { children: [child(ASHA, 'Asha Iyer'), child(ROHAN, 'Rohan Iyer')] });
    await expect(main(page).getByText('Parent of Asha Iyer and Rohan Iyer')).toBeVisible();
    await main(page).getByRole('combobox', { name: 'Child' }).selectOption({ label: 'Rohan Iyer' });
    await expect(main(page).getByRole('heading', { name: 'Rohan Iyer', level: 3 })).toBeVisible();
    // EDU-PAR-PERF-001: the page asks only for the two sections it shows.
    expect(seen).toContain(`/parents/me/dashboard?sections=overview,upcoming&studentId=${ROHAN}`);
    expect(seen.filter((p) => p.startsWith('/parents/me/dashboard')).every((p) => p.includes('sections=overview,upcoming'))).toBe(true);
    expect(seen.some((p) => p.includes(`/children/${ROHAN}/report-card`))).toBe(true);
  });

  test('no linked child: the family composition stays, with honest empty cards and a way to link one', async ({ page }) => {
    const { seen, errors } = await open(page, { children: [] });
    await expect(main(page).getByText('No child linked yet')).toBeVisible();
    await expect(main(page).getByRole('link', { name: /Link a child/ })).toHaveAttribute('href', '/parent/children');
    await expect(main(page).getByTestId('family-illustration')).toBeVisible();
    await expect(card(page, 'Academic progress')).toContainText('No progress to show');
    await expect(card(page, 'Learning information')).toContainText('No enrolment to show');
    await expect(card(page, 'Attendance')).toContainText('No attendance to show');
    await expect(card(page, 'Fees & payments')).toContainText('not connected');
    await expect(card(page, 'Messages')).toContainText('not available');
    // The parent's own notifications are theirs, child or not.
    await expect(card(page, 'Notifications')).toContainText('New assignment set');
    // Nothing about any child is invented or asked for.
    await expect(main(page)).not.toContainText(/Asha|Mathematics|%|₹/);
    await expect(main(page).getByRole('table')).toHaveCount(0);
    expect(seen.some((p) => p.includes('/report-card') || p.includes('/children/assignments'))).toBe(false);
    expect(errors).toEqual([]);
  });

  test('a guardian refused by the API sees the error, not another child', async ({ page }) => {
    await open(page, { refuseDashboard: true });
    await expect(main(page).getByRole('alert').first()).toContainText(/guardian/i);
    await expect(main(page).getByTestId('family-illustration')).toHaveCount(0);
  });

  test('a link waiting for verification is named as such, and no data is asked for', async ({ page }) => {
    const { seen } = await open(page, { children: [child(ASHA, 'Asha Iyer', ALL, 'PENDING_VERIFICATION')] });
    await expect(main(page).getByText('Waiting for a link to be verified')).toBeVisible();
    expect(seen.some((p) => p.includes('/report-card'))).toBe(false);
  });

  test('a revoked link says access has ended', async ({ page }) => {
    await open(page, { children: [child(ASHA, 'Asha Iyer', ALL, 'REVOKED')] });
    await expect(main(page).getByText('Access to your linked child has ended')).toBeVisible();
  });

  test('fees appear only with VIEW_FEES, and say there are no fee records rather than invent any', async ({ page }) => {
    await open(page, { children: [child(ASHA, 'Asha Iyer', [...ALL, 'VIEW_FEES'])] });
    const fees = card(page, 'Fees & payments');
    await expect(fees).toBeVisible();
    await expect(fees).toContainText('not connected');
    await expect(fees).not.toContainText(/₹|\$|Paid|Pending/);
  });

  test('marks not shared: completion is shown, marks are not, and the reason is given', async ({ page }) => {
    await open(page, { children: [child(ASHA, 'Asha Iyer', ALL.filter((p) => p !== 'VIEW_RESULTS'))] });
    const progress = card(page, 'Academic progress');
    await expect(progress.getByRole('progressbar', { name: 'Mathematics course completion' })).toBeVisible();
    await expect(progress).not.toContainText('84%');
    await expect(progress).toContainText('Marks are not shared with you');
  });

  test('progress not shared: no report card is asked for, and the cards say why', async ({ page }) => {
    const { seen } = await open(page, { children: [child(ASHA, 'Asha Iyer', ['VIEW_PROFILE', 'VIEW_ENROLMENT'])] });
    await expect(card(page, 'Academic progress')).toContainText('Progress is not shared with you');
    await expect(card(page, 'Attendance')).toContainText('not shared with you');
    expect(seen.some((p) => p.includes('/report-card'))).toBe(false);
  });

  test('nothing recorded yet: dashes and plain words, never 0%', async ({ page }) => {
    await open(page, { emptyReportCard: true, notifications: [] });
    await expect(card(page, 'Academic progress')).toContainText('No subject has lessons');
    await expect(card(page, 'Attendance')).toContainText('No classes marked yet');
    await expect(card(page, 'Notifications')).toContainText('No notifications yet');
    await expect(main(page)).not.toContainText('0%');
  });

  test('a failed source is named with a retry, and the rest still shows', async ({ page }) => {
    await open(page, { failReportCard: true });
    await expect(card(page, 'Academic progress').getByRole('alert')).toBeVisible();
    await expect(card(page, 'Academic progress').getByRole('button', { name: 'Try again' })).toBeVisible();
    await expect(card(page, 'Learning information')).toContainText('CBSE Grade 8');
  });

  test('the dashboard itself failing shows an error with a retry, not empty cards', async ({ page }) => {
    await open(page, { failDashboard: true });
    await expect(main(page).getByRole('alert').first()).toBeVisible();
    await expect(card(page, 'Academic progress')).toHaveCount(0);
  });

  test('the notification bell and the quick link open a working notifications page', async ({ page }) => {
    await open(page);
    await main(page).getByRole('navigation', { name: 'Quick navigation' }).getByRole('link', { name: /Notifications/ }).click();
    await expect(page).toHaveURL('/parent/notifications');
    await expect(main(page)).toContainText('New assignment set');
    await expect(main(page)).not.toContainText(/could not be found|404/i);
  });

  for (const [w, h, name] of [[820, 1100, 'tablet'], [390, 900, 'mobile'], [360, 800, 'mobile-360']] as const) {
    test(`fits ${w}px with no sideways scrolling`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      await open(page, { children: [child(ASHA, 'Asha Iyer', [...ALL, 'VIEW_FEES']), child(ROHAN, 'Rohan Iyer')] });
      await expect(card(page, 'Academic progress')).toBeVisible();
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
      await page.screenshot({ path: `${EVIDENCE}/after-${name}.png`, fullPage: true });
    });
  }

  // EDU-PAR-003: the family-centred composition.
  const box = async (page: Page, title: string) => (await card(page, title).boundingBox())!;
  const centre = (b: { x: number; y: number; width: number; height: number }) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });

  for (const [label, kids, shot] of [['a child with fees shared', [child(ASHA, 'Asha Iyer', [...ALL, 'VIEW_FEES'])], 'after-desktop-fees'], ['no linked child', [], 'after-desktop-no-child']] as const) {
  test(`desktop, ${label}: the cards sit around the family picture, joined to it, not in a plain grid`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await open(page, { children: [...kids] });
    const art = main(page).getByTestId('family-illustration');
    await expect(art).toBeVisible();
    await expect(card(page, 'Academic progress')).toBeVisible();
    const fam = centre((await art.boundingBox())!);
    const header = centre((await main(page).getByRole('navigation', { name: 'Quick navigation' }).boundingBox())!);
    const at = async (t: string) => centre(await box(page, t));
    const [progress, info, notes, attend, fees, messages] = await Promise.all(
      ['Academic progress', 'Learning information', 'Notifications', 'Attendance', 'Fees & payments', 'Messages'].map(at));
    // Welcome card above the family, roughly in the middle.
    expect(header.y).toBeLessThan(fam.y);
    expect(Math.abs(header.x - fam.x)).toBeLessThan(60);
    // Left of the family: progress, notifications, fees; right: information, attendance, messages.
    for (const l of [progress, notes, fees]) expect(l.x).toBeLessThan(fam.x - 200);
    for (const r of [info, attend, messages]) expect(r.x).toBeGreaterThan(fam.x + 200);
    // Top to bottom on each side.
    expect(progress.y).toBeLessThan(notes.y);
    expect(notes.y).toBeLessThan(fees.y);
    expect(info.y).toBeLessThan(attend.y);
    expect(attend.y).toBeLessThan(messages.y);
    // The connector lines and platform are drawn.
    await expect(main(page).getByTestId('family-connectors').locator('path')).toHaveCount(7);
    await page.screenshot({ path: `${EVIDENCE}/${shot}.png`, fullPage: true });
  });
  }

  test('the attendance calendar shows the month without marking any day', async ({ page }) => {
    await open(page);
    const cal = card(page, 'Attendance').getByRole('table');
    await expect(cal).toHaveAttribute('aria-label', /calendar, no days marked/);
    await expect(cal.locator('[aria-current="date"]')).toHaveCount(1);
    await expect(card(page, 'Attendance').getByRole('link', { name: 'Monthly attendance' })).toHaveAttribute('href', '#attendance-month');
  });

  for (const [w, h, kids, name] of [[820, 1100, 1, 'tablet'], [390, 900, 1, 'mobile'], [820, 1100, 0, 'tablet-no-child'], [390, 900, 0, 'mobile-no-child']] as const) {
    test(`${w}px${kids ? '' : ', no linked child'}: the family picture is prominent and placed for the width, and no two cards overlap`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      await open(page, { children: kids ? [child(ASHA, 'Asha Iyer', [...ALL, 'VIEW_FEES'])] : [] });
      await expect(card(page, 'Academic progress')).toBeVisible();
      const art = (await main(page).getByTestId('family-illustration').boundingBox())!;
      expect(art.width).toBeGreaterThan(Math.min(300, w * 0.7));
      const titles = ['Academic progress', 'Learning information', 'Notifications', 'Attendance', 'Fees & payments', 'Messages'];
      const boxes = await Promise.all(titles.map((t) => box(page, t)));
      const bottom = art.y + art.height - 1;
      if (w < 640) {
        // Mobile: the picture near the top, before every card.
        for (const b of boxes) expect(b.y).toBeGreaterThanOrEqual(bottom);
      } else {
        // Tablet: progress and information above the family, the other four cards below it.
        for (const b of boxes.slice(0, 2)) expect(b.y + b.height).toBeLessThanOrEqual(art.y + 1);
        for (const b of boxes.slice(2)) expect(b.y).toBeGreaterThanOrEqual(bottom);
      }
      for (let i = 0; i < boxes.length; i++)
        for (let j = i + 1; j < boxes.length; j++) {
          const a = boxes[i], b = boxes[j];
          const overlap = a.x < b.x + b.width - 1 && b.x < a.x + a.width - 1 && a.y < b.y + b.height - 1 && b.y < a.y + a.height - 1;
          expect(overlap, `${titles[i]} overlaps ${titles[j]}`).toBe(false);
        }
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
      if (!kids) await page.screenshot({ path: `${EVIDENCE}/after-${name}.png`, fullPage: true });
    });
  }

  test('keyboard: the child picker and quick links are reachable with Tab', async ({ page }) => {
    await open(page, { children: [child(ASHA, 'Asha Iyer'), child(ROHAN, 'Rohan Iyer')] });
    await expect(main(page).getByRole('combobox', { name: 'Child' })).toBeVisible();
    const reached: string[] = [];
    for (let i = 0; i < 40 && reached.length < 60; i++) {
      await page.keyboard.press('Tab');
      reached.push(await page.evaluate(() => (document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent ?? '').trim()));
    }
    expect(reached.some((t) => t.includes('Child profile'))).toBe(true);
  });
});

// EDU-PAR-003-FIX-01: every card does something real. Pages open where the parent section router has them; modules
// with no page open an honest explanation, never a dead link.
const FIX = process.env.PARENT_FIX_EVIDENCE ?? 'test-results/parent-fix-evidence';
const FEES = [child(ASHA, 'Asha Iyer', [...ALL, 'VIEW_FEES'])];
/** A spot inside the card but away from its own links: the lower right padding. */
const corner = async (page: Page, title: string) => {
  const b = (await card(page, title).boundingBox())!;
  return { x: b.x + b.width - 10, y: b.y + b.height - 10 };
};
const clickCard = async (page: Page, title: string) => {
  await card(page, title).scrollIntoViewIfNeeded();
  const p = await corner(page, title);
  await page.mouse.click(p.x, p.y);
};

test.describe('EDU-PAR-003-FIX-01 card interactions', () => {
  for (const [title, url] of [
    ['Academic progress', '/parent/progress'],
    ['Learning information', '/parent/children'],
    ['Notifications', '/parent/notifications'],
    ['Attendance', '/parent/reports'],
  ] as const) {
    test(`with a child, clicking anywhere on ${title} opens ${url}; back and forward work`, async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 1000 });
      await open(page, { children: FEES });
      await expect(card(page, 'Academic progress')).toContainText('Mathematics');
      await clickCard(page, title);
      await expect(page).toHaveURL(url);
      await page.goBack();
      await expect(page).toHaveURL('/parent/dashboard');
      await expect(main(page).getByTestId('family-illustration')).toBeVisible();
      await page.goForward();
      await expect(page).toHaveURL(url);
    });
  }

  test('the card’s own links still go where they say, not where the card goes', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await open(page, { children: FEES });
    await card(page, 'Academic progress').getByRole('link', { name: /Report card/ }).click();
    await expect(page).toHaveURL('/parent/reports');
    await page.goBack();
    await card(page, 'Notifications').getByRole('link', { name: /View all/ }).click();
    await expect(page).toHaveURL('/parent/notifications');
  });

  for (const [title, heading, onward] of [
    ['Fees & payments', 'Fee records are not connected yet', null],
    ['Messages', 'Messaging is not available for parents yet', ['Open notifications', '/parent/notifications']],
  ] as const) {
    test(`${title} opens an honest explanation, with nothing invented`, async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 1000 });
      await open(page, { children: FEES });
      await clickCard(page, title);
      const drawer = page.getByRole('dialog', { name: heading });
      await expect(drawer).toBeVisible();
      await expect(drawer).not.toContainText(/₹|\$|Paid|Pending|Ms\.|Mr\./);
      if (title === 'Fees & payments') await page.screenshot({ path: `${FIX}/fees-drawer-desktop.png` });
      await drawer.getByRole('button', { name: 'Close' }).click();
      await expect(drawer).toHaveCount(0);
      await expect(page).toHaveURL('/parent/dashboard');
      if (onward) {
        await clickCard(page, title);
        await page.getByRole('dialog').getByRole('link', { name: onward[0] }).click();
        await expect(page).toHaveURL(onward[1]);
      }
    });
  }

  test('no linked child: every card does something, and the child cards lead to linking a child', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    const { errors } = await open(page, { children: [] });
    await expect(card(page, 'Academic progress')).toContainText('No progress to show');
    for (const [title, heading] of [
      ['Academic progress', 'Academic progress needs a linked child'],
      ['Learning information', 'Learning information needs a linked child'],
      ['Attendance', 'Attendance needs a linked child'],
      ['Fees & payments', 'Fee records are not connected yet'],
      ['Messages', 'Messaging is not available for parents yet'],
    ] as const) {
      await clickCard(page, title);
      const drawer = page.getByRole('dialog', { name: heading });
      await expect(drawer).toBeVisible();
      if (title === 'Academic progress') {
        await expect(drawer).toContainText('No child linked yet');
        await page.screenshot({ path: `${FIX}/no-child-progress-drawer.png` });
      }
      await page.keyboard.press('Escape');
      await expect(drawer).toHaveCount(0);
    }
    await clickCard(page, 'Attendance');
    await page.getByRole('dialog').getByRole('link', { name: 'Link a child' }).click();
    await expect(page).toHaveURL('/parent/children');
    await page.goBack();
    await clickCard(page, 'Notifications');
    await expect(page).toHaveURL('/parent/notifications');
    await page.goBack();
    await main(page).getByRole('link', { name: /Link a child/ }).click();
    await expect(page).toHaveURL('/parent/children');
    expect(errors).toEqual([]);
  });

  test('a pending link: the child cards say so and offer to check the link', async ({ page }) => {
    await open(page, { children: [child(ASHA, 'Asha Iyer', ALL, 'PENDING_VERIFICATION')] });
    await clickCard(page, 'Academic progress');
    const drawer = page.getByRole('dialog', { name: 'Academic progress needs a linked child' });
    await expect(drawer).toContainText('Waiting for a link to be verified');
    await expect(drawer.getByRole('link', { name: 'Check link status' })).toHaveAttribute('href', '/parent/children');
  });

  test('quick navigation: Child profile, Settings and Overview open their pages', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await open(page, { children: FEES });
    const quick = () => main(page).getByRole('navigation', { name: 'Quick navigation' });
    await quick().getByRole('link', { name: 'Child profile' }).click();
    await expect(page).toHaveURL('/parent/children');
    await page.goBack();
    await quick().getByRole('link', { name: 'Settings' }).click();
    await expect(page).toHaveURL('/parent/settings');
    await page.goBack();
    await expect(quick().getByRole('link', { name: 'Overview' })).toHaveAttribute('aria-current', 'page');
    await quick().getByRole('link', { name: 'Overview' }).click();
    await expect(page).toHaveURL('/parent/dashboard');
    await expect(main(page).getByTestId('family-illustration')).toBeVisible();
  });

  test('keyboard: Enter follows a card, Enter and Space open an explanation, Escape returns focus to the card', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await open(page, { children: FEES });
    const feesButton = card(page, 'Fees & payments').getByRole('button', { name: 'Fees & payments' });
    await feesButton.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog', { name: 'Fee records are not connected yet' })).toBeVisible();
    // Focus is inside the drawer while it is open.
    await expect.poll(() => page.evaluate(() => !!document.activeElement?.closest('dialog'))).toBe(true);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(feesButton).toBeFocused();
    await page.keyboard.press('Space');
    await expect(page.getByRole('dialog', { name: 'Fee records are not connected yet' })).toBeVisible();
    await page.keyboard.press('Escape');
    // Cards are links and buttons with a description of what they do.
    const progress = card(page, 'Academic progress').getByRole('link', { name: 'Academic progress' });
    await expect(progress).toHaveAccessibleDescription('Opens academic progress.');
    await progress.focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL('/parent/progress');
  });

  test('no decorative layer covers a card or a control (connectors, platform, picture)', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    for (const kids of [FEES, []]) {
      await open(page, { children: [...kids] });
      await expect(card(page, 'Messages')).toBeVisible();
      const covered = await page.evaluate(() => {
        const bad: string[] = [];
        const targets = [...document.querySelectorAll('main section, main section a, main section button')];
        for (const el of targets) {
          const r = el.getBoundingClientRect();
          if (r.bottom < 0 || r.top > innerHeight || !r.width) continue;
          for (const [x, y] of [[r.x + r.width / 2, r.y + r.height / 2], [r.right - 8, r.bottom - 8]]) {
            if (y > innerHeight) continue;
            const top = document.elementFromPoint(x, y);
            const owner = el.tagName === 'SECTION' ? el : el;
            if (!top || !owner.contains(top)) {
              // A card's spot may be its own overlay link/button (the stretched title) or one of its controls.
              const sec = el.closest('section');
              if (!(el.tagName === 'SECTION' && sec?.contains(top))) bad.push(`${el.tagName} ${(el.textContent ?? '').trim().slice(0, 30)} -> ${top?.tagName}.${String(top?.getAttribute('class')).slice(0, 30)}`);
            }
          }
        }
        return bad;
      });
      expect(covered).toEqual([]);
    }
  });
});

test.describe('EDU-PAR-003-FIX-01 touch', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
  test('mobile: tapping cards opens pages and explanations, with no sideways scroll', async ({ page }) => {
    await open(page, { children: FEES });
    await expect(card(page, 'Academic progress')).toContainText('Mathematics');
    await card(page, 'Messages').scrollIntoViewIfNeeded();
    let p = await corner(page, 'Messages');
    await page.touchscreen.tap(p.x, p.y);
    await expect(page.getByRole('dialog', { name: 'Messaging is not available for parents yet' })).toBeVisible();
    await page.screenshot({ path: `${FIX}/messages-drawer-mobile.png` });
    await page.getByRole('dialog').getByRole('button', { name: 'Close' }).tap();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await card(page, 'Attendance').scrollIntoViewIfNeeded();
    p = await corner(page, 'Attendance');
    await page.touchscreen.tap(p.x, p.y);
    await expect(page).toHaveURL('/parent/reports');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  });
});
// EDU-PAR-004: the month of attendance, results, tutor feedback, announcements and the test-data notice.
test.describe('EDU-PAR-004 parent academic record', () => {
  const section = (page: Page, title: string) => main(page).locator('section').filter({ has: page.getByRole('heading', { name: title, exact: true }) });
  async function goToMonth(page: Page, label: string) {
    const month = section(page, 'Monthly attendance');
    // Wait for the section and its first month to load before reading which month is shown.
    await expect(month.getByTestId('count-present')).toBeVisible();
    for (let i = 0; i < 36 && !(await month.getByText(label, { exact: true }).isVisible()); i++) {
      const previous = month.getByRole('button', { name: /^Previous month/ });
      const target = ((await previous.getAttribute('aria-label')) ?? '').replace('Previous month, ', '');
      await previous.click();
      await expect(month.getByText(target, { exact: true })).toBeVisible();
    }
    await expect(month.getByText(label, { exact: true })).toBeVisible();
  }

  test('a month of attendance: counts, a calendar marked by day, and the month before for comparison', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    const { seen, errors } = await open(page);
    await goToMonth(page, 'November 2026');
    const month = section(page, 'Monthly attendance');
    await expect(month.getByTestId('count-present')).toHaveText('18');
    await expect(month.getByTestId('count-late')).toHaveText('1');
    await expect(month.getByTestId('count-excused')).toHaveText('1');
    await expect(month.getByTestId('count-absent')).toHaveText('1');
    await expect(month.getByTestId('month-compare')).toContainText('October 2026');
    const cal = month.getByRole('table', { name: 'November 2026 attendance calendar' });
    await expect(cal.locator('[data-status="ABSENT"]')).toHaveCount(1);
    await expect(cal.getByLabel(/^2026-11-03, Absent/)).toBeVisible();
    await expect(cal.getByLabel('2026-11-01, Weekend')).toBeVisible();
    // Leave is the excused status.
    await expect(month).toContainText('Excused (leave)');
    // Every month is asked for with the parent's own child, never another.
    expect(seen.filter((p) => p.includes('/attendance/monthly')).every((p) => p.startsWith(`/parents/me/children/${ASHA}/attendance/monthly?month=`))).toBe(true);
    expect(errors).toEqual([]);
  });

  test('a holiday is shown as a holiday, never as an absence', async ({ page }) => {
    await open(page);
    await goToMonth(page, 'October 2026');
    const cal = section(page, 'Monthly attendance').getByRole('table');
    await expect(cal.getByLabel('2026-10-16, Holiday: Festival holiday')).toHaveAttribute('data-status', 'HOLIDAY');
    await expect(section(page, 'Monthly attendance')).toContainText('1 holiday');
  });

  test('a month with no marked classes says so, counts no absences and offers the month before', async ({ page }) => {
    await open(page);
    await goToMonth(page, 'December 2026');
    const month = section(page, 'Monthly attendance');
    await expect(month).toContainText('No classes marked in December 2026');
    await expect(month.getByTestId('count-absent')).toHaveText('0');
    await month.getByRole('button', { name: 'Show November 2026' }).click();
    await expect(month.getByTestId('count-present')).toHaveText('18');
  });

  test('examination results with grade and trend, tutor feedback and what to work on', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await open(page);
    const results = section(page, 'Examination results');
    await expect(results.getByTestId('exam-result')).toHaveCount(3);
    await expect(results.getByRole('row', { name: /Mathematics November Unit Test/ })).toContainText('74/100');
    const maths = results.getByTestId('result-trend').filter({ hasText: 'Mathematics' });
    await expect(maths).toContainText('74%');
    await expect(maths).toContainText('▲ 6 points');
    const feedback = section(page, 'Tutor feedback');
    await expect(feedback.getByTestId('tutor-feedback')).toContainText('Good understanding of basic concepts. Needs additional practice with advanced problem-solving.');
    const subjects = section(page, 'Academic progress by subject');
    await expect(subjects.getByTestId('subject-summary').filter({ hasText: 'Mathematics' })).toContainText('To work on: Needs additional practice with advanced problem-solving.');
    await expect(subjects.getByTestId('subject-summary').filter({ hasText: 'Mathematics' })).toContainText('74/100');
    // Real records carry no test label and no banner.
    await expect(main(page).getByTestId('test-data-banner')).toHaveCount(0);
  });

  test('test records are labelled: a TEST DATA banner, tags on each record and a notice on the results', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await open(page, { testData: true });
    await expect(main(page).getByTestId('test-data-banner')).toContainText('TEST DATA');
    await expect(section(page, 'Examination results')).toContainText('not officially released institutional results');
    await expect(section(page, 'Examination results').getByTestId('exam-result').first()).toContainText('Test');
    await page.screenshot({ path: `${EVIDENCE}/par004-mocked-test-data.png`, fullPage: true });
  });

  test('announcements come from the parent’s own notifications', async ({ page }) => {
    await open(page, {
      notifications: [...NOTES, { id: 'n3', category: 'INSTITUTION', title: 'Term progress reviews', message: 'Reviews will be arranged in January.', priority: 'MEDIUM', readAt: null, createdAt: '2026-12-10T09:00:00.000Z', deepLinkType: null, deepLinkReference: null }],
    });
    const ann = section(page, 'Announcements');
    await expect(ann.getByTestId('announcement')).toHaveCount(1);
    await expect(ann).toContainText('Term progress reviews');
    await expect(ann).toContainText('Unread');
  });

  test('what the link does not share is neither asked for nor shown', async ({ page }) => {
    const { seen } = await open(page, { children: [child(ASHA, 'Asha Iyer', ['VIEW_PROFILE', 'VIEW_ENROLMENT', 'VIEW_PROGRESS'])] });
    await expect(section(page, 'Monthly attendance')).toContainText('Attendance is not shared with you');
    await expect(section(page, 'Examination results')).toContainText('Results are not shared with you');
    await expect(section(page, 'Tutor feedback')).toContainText('not shared with you');
    expect(seen.some((p) => p.includes('/attendance/monthly') || p.includes('/academic-record'))).toBe(false);
  });

  test('nothing published yet: honest empty sections', async ({ page }) => {
    await open(page, { emptyReportCard: true, notifications: [] });
    await expect(section(page, 'Examination results')).toContainText('No published results yet');
    await expect(section(page, 'Tutor feedback')).toContainText('No released feedback yet');
    await expect(section(page, 'Announcements')).toContainText('No announcements');
    await expect(main(page)).not.toContainText('0%');
  });

  for (const [w, h] of [[390, 900], [360, 800]] as const) {
    test(`${w}px: the new sections fit with no sideways scrolling`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      await open(page, { testData: true });
      await goToMonth(page, 'November 2026');
      await expect(section(page, 'Examination results').getByTestId('exam-result')).toHaveCount(3);
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    });
  }
});
