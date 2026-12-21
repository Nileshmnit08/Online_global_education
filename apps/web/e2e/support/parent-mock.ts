import type { Page } from '@playwright/test';

// Shared mock of the parent APIs (moved out of parent-dashboard.spec.ts by EDU-PAR-005 so the performance spec uses the same answers).
export const EVIDENCE = process.env.PARENT_EVIDENCE ?? 'test-results/parent-evidence';

export const ASHA = '11111111-1111-4111-8111-111111111111';
export const ROHAN = '22222222-2222-4222-8222-222222222222';
export const ALL = ['VIEW_PROFILE', 'VIEW_ENROLMENT', 'VIEW_PROGRESS', 'VIEW_ATTENDANCE', 'VIEW_ASSIGNMENTS', 'VIEW_RESULTS', 'RECEIVE_NOTIFICATIONS'];

type Child = { studentId: string; studentName: string; accessStatus: string; enrolmentCount: number; grantedPermissions: string[] };
export const child = (studentId: string, studentName: string, grantedPermissions = ALL, accessStatus = 'ACTIVE'): Child =>
  ({ studentId, studentName: accessStatus === 'ACTIVE' ? studentName : 'Pending Verification', accessStatus, enrolmentCount: 1, grantedPermissions: accessStatus === 'ACTIVE' ? grantedPermissions : [] });

export const NOT_INTEGRATED = { integrationStatus: 'NOT_INTEGRATED' };
export const restricted = (p: string) => ({ status: 'RESTRICTED', requiredPermission: p });

export function summary(c: Child) {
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

export function reportCard(c: Child, empty = false) {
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

export const NOTES = [
  { id: 'n1', category: 'ASSIGNMENT', title: 'New assignment set', message: 'Linear equations practice is due on Friday.', priority: 'NORMAL', readAt: null, createdAt: '2026-12-20T09:00:00.000Z', deepLinkType: null, deepLinkReference: null },
  { id: 'n2', category: 'LIVE_CLASS', title: 'Class rescheduled', message: 'Physics moved to Tuesday 5 pm.', priority: 'NORMAL', readAt: '2026-12-19T10:00:00.000Z', createdAt: '2026-12-19T08:00:00.000Z', deepLinkType: null, deepLinkReference: null },
];

// EDU-PAR-004: a month of attendance as the API returns it. Months up to November 2026 have marked classes on
// weekdays; later months have none. The 18th is a holiday in October.
export const MARKS: Record<string, string> = { '2026-11-03': 'ABSENT', '2026-11-10': 'LATE', '2026-11-24': 'EXCUSED', '2026-10-14': 'ABSENT' };
export function monthOf(month: string, empty: boolean, test: boolean) {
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
export function monthly(studentId: string, month: string, empty: boolean, test: boolean) {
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
export function academicRecord(c: Child, empty: boolean, test: boolean) {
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

export interface Scenario {
  children?: Child[];
  failDashboard?: boolean;
  refuseDashboard?: boolean;
  failReportCard?: boolean;
  emptyReportCard?: boolean;
  notifications?: typeof NOTES;
  /** EDU-PAR-004: the child's records carry the [TEST] label. */
  testData?: boolean;
  /** EDU-PAR-005: every API answer waits this long, so before/after timings are taken under the same conditions. */
  latencyMs?: number;
  /** Where to go once the mock is in place. */
  start?: string;
}

export async function open(page: Page, s: Scenario = {}) {
  const children = s.children ?? [child(ASHA, 'Asha Iyer')];
  const seen: string[] = [];
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => localStorage.setItem('edu.session', '1'));
  await page.route('**/api/v1/**', async (route) => {
    if (s.latencyMs) await new Promise((r) => setTimeout(r, s.latencyMs));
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
  await page.goto(s.start ?? '/parent/dashboard');
  return { seen, errors };
}


/** EDU-PAR-005: the detail sections under the composition mount when scrolled to; this scrolls them in and waits for them. */
export async function showDetails(page: Page) {
  const placeholder = page.getByTestId('lazy-placeholder');
  await placeholder.waitFor({ timeout: 15_000 });
  await placeholder.evaluate((el) => el.scrollIntoView({ block: 'start' }));
  await placeholder.waitFor({ state: 'detached', timeout: 15_000 });
}

/** Opens a panel by its title, and returns it. Panels start minimized. */
export async function expandPanel(page: Page, title: string) {
  const panel = page.getByRole('main').locator('section').filter({ has: page.getByRole('heading', { name: title, exact: true }) });
  const toggle = panel.getByRole('button', { name: title, exact: true });
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
  return panel;
}
