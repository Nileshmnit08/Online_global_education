import { expect, test, type Page } from '@playwright/test';

// EDU-WEB-012. The API is mocked with a small in-memory server, so these tests cover the web app's behaviour:
// what is shown, what is withheld, and that no write is ever sent. The platform has no attendance API, no
// per-course progress, no per-exam results and no activity feed, so those pages are checked for honesty.
type Hit = { method: string; path: string; search: string };
type Opts = { students?: unknown[]; failSubmissions?: boolean; failStudents?: boolean; many?: number };

const ME = 'u1';
const S = { one: 's1000000-aaaa', two: 's2000000-bbbb', three: 's3000000-cccc', four: 's4000000-dddd' };
const learner = (id: string, completion: number | null, over: Record<string, unknown> = {}) => ({
  studentId: id, hasSufficientData: true, overallPerformanceScore: 61, overallCategory: 'ON_TRACK', courseCompletionPercentage: completion, totalCoursesEnrolled: 2,
  lessonsCompleted: 3, assignmentSubmissionRate: 50, assignmentAveragePercentage: 72, examinationAveragePercentage: null, activeLearningDays: 4, totalLearningMinutes: 95, dataFreshnessAt: '2026-06-10T00:00:00Z', ...over,
});
const LEARNERS = [learner(S.one, 40), learner(S.two, 100), learner(S.three, 0), learner(S.four, null)];
const course = (id: string, name: string) => ({ id, courseName: name, shortDescription: null, subjectName: 'Maths', educationLevelName: 'L7', difficultyLevel: 'BEGINNER', status: 'PUBLISHED' });
const asg = (id: string, courseId: string, title: string, dueAt: string | null) => ({ id, courseId, title, status: 'PUBLISHED', dueAt, maximumMarks: 10 });
const sub = (id: string, assignmentId: string, studentId: string, status: string, over: Record<string, unknown> = {}) => ({
  id, assignmentId, studentId, attemptNumber: 1, submissionStatus: status, submittedAt: status === 'IN_PROGRESS' ? null : '2026-06-02T10:00:00Z', isLate: false, evaluations: [], revisionRequests: [], ...over,
});
const SUBS: Record<string, unknown[]> = {
  a1: [
    sub('p1', 'a1', S.one, 'IN_PROGRESS'),
    sub('p2', 'a1', S.two, 'EVALUATED', { evaluations: [
      { id: 'e1', evaluationStatus: 'DRAFT', marksObtained: 2, maximumMarks: 10, feedback: 'DRAFT-FEEDBACK', privateNotes: 'PRIVATE-NOTE' },
      { id: 'e2', evaluationStatus: 'PUBLISHED', marksObtained: 8, maximumMarks: 10, feedback: 'Great work', privateNotes: 'PRIVATE-NOTE', publishedAt: '2026-06-05T10:00:00Z' }] }),
  ],
  a2: [sub('p3', 'a2', S.one, 'IN_PROGRESS'), sub('p4', 'a2', S.two, 'SUBMITTED', { submittedAt: '2026-06-04T10:00:00Z' })],
  a3: [sub('p6', 'a3', S.one, 'RETURNED_FOR_REVISION', { revisionRequests: [{ id: 'rv1', submissionId: 'p6', evaluatorId: ME, revisionInstructions: 'Add working', requestedAt: '2026-06-03T10:00:00Z', resolvedAt: null, status: 'OPEN' }] })],
};
const DETAIL: Record<string, unknown> = {
  [S.one]: { student: { name: 'Asha Rao', academicId: 'STU-1A2B3C4D' }, overview: LEARNERS[0], subjects: [], assignments: { assignedCount: 3, submittedCount: 1, pendingCount: 2, lateCount: 0, evaluatedCount: 0, submissionRate: 33.33, averageMarksPercentage: null }, examinations: { attemptedCount: 2, averageScorePercentage: 71.5, highestScorePercentage: 80, lowestScorePercentage: 63, passPercentage: 100 } },
  [S.two]: { overview: LEARNERS[1], subjects: [], assignments: { assignedCount: 2, submittedCount: 2, pendingCount: 0, lateCount: 0, evaluatedCount: 1, submissionRate: 100, averageMarksPercentage: 80 }, examinations: { attemptedCount: 0, averageScorePercentage: null, highestScorePercentage: null, lowestScorePercentage: null, passPercentage: null } },
  [S.three]: { overview: LEARNERS[2] }, [S.four]: { overview: LEARNERS[3] },
};

// EDU-PERF-006: the list is one page of the API's roster. This stands in for the API (search, filters, order, paging
// and the figures above the table) so the page's own behaviour, what it asks for and shows, is what is tested.
const COURSE_TITLE: Record<string, string> = { c1: 'Algebra Basics', c2: 'Cell Biology' };
const ON_COURSE: Record<string, string[]> = { c1: [S.one, S.two, S.three], c2: [S.one, S.four] };
const FLAGS: Record<string, string[]> = { [S.one]: ['OVERDUE', 'REVISION'] };
const bandOf = (c: number | null) => (c === null ? 'UNKNOWN' : c <= 0 ? 'NOT_STARTED' : c >= 100 ? 'COMPLETE' : 'IN_PROGRESS');
function rosterReply(url: URL, learners: ReturnType<typeof learner>[], many: number) {
  const q = (url.searchParams.get('q') ?? '').toLowerCase();
  const all = [...learners, ...Array.from({ length: many }, (_, i) => learner(`m${String(i).padStart(3, '0')}0000-xxxx`, i % 101))];
  const courseIdsOf = (id: string) => (id.startsWith('m') ? ['c1'] : Object.keys(ON_COURSE).filter((c) => ON_COURSE[c].includes(id)));
  const items = all.map((l) => ({
    studentId: l.studentId, name: null, completion: l.courseCompletionPercentage as number | null, lessonsCompleted: 3, band: bandOf(l.courseCompletionPercentage as number | null), attention: FLAGS[l.studentId] ?? [],
    courses: courseIdsOf(l.studentId).map((courseId) => ({ courseId, courseTitle: COURSE_TITLE[courseId], enrolledAt: '2026-05-01T10:00:00Z', completedLessons: 1, totalLessons: 4, completionStatus: 'IN_PROGRESS' })),
  }));
  const wantCourse = url.searchParams.get('courseId'); const band = url.searchParams.get('band'); const attention = url.searchParams.get('attention'); const sort = url.searchParams.get('sort') ?? 'id';
  const label = (i: { studentId: string }) => `Student ${i.studentId.slice(0, 8)}`;
  const shown = items.filter((i) => (!q || label(i).toLowerCase().includes(q) || i.studentId.startsWith(q) || i.courses.some((c) => c.courseTitle.toLowerCase().includes(q)))
    && (!wantCourse || i.courses.some((c) => c.courseId === wantCourse)) && (!band || i.band === band)
    && (attention !== 'FLAGGED' || i.attention.length > 0) && (attention !== 'CLEAR' || i.attention.length === 0));
  shown.sort((a, b) => (sort === 'progress' ? ((b.completion ?? -1) - (a.completion ?? -1)) : sort === 'attention' ? b.attention.length - a.attention.length : 0) || a.studentId.localeCompare(b.studentId));
  const pageSize = Number(url.searchParams.get('pageSize') ?? 25); const page = Number(url.searchParams.get('page') ?? 1);
  return {
    items: shown.slice((page - 1) * pageSize, page * pageSize), page, pageSize, total: shown.length,
    totals: { students: items.length, needingAttention: items.filter((i) => i.attention.length).length, pendingEvaluations: 1 },
    courses: [{ courseId: 'c1', title: 'Algebra Basics' }, { courseId: 'c2', title: 'Cell Biology' }],
  };
}

async function start(page: Page, opts: Opts = {}) {
  const hits: Hit[] = [];
  await page.clock.setFixedTime(new Date('2026-06-10T12:00:00Z'));
  await page.addInitScript(() => localStorage.setItem('edu.session', '1'));
  await page.route('**/api/v1/**', async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname.replace('/api/v1', '');
    hits.push({ method: req.method(), path, search: new URL(req.url()).search });
    const send = (status: number, data?: unknown, message?: string) => route.fulfill({ status, json: status < 400 ? { data, meta: {}, error: null } : { data: null, error: { code: 'X', message: message ?? 'Failed' } } });
    let m: RegExpMatchArray | null;
    if (path === '/identity/refresh') return send(200, { accessToken: 't', expiresInSeconds: 900, user: { id: ME, email: 'x@example.test', mobileNumber: null, accountStatus: 'ACTIVE', roles: ['TUTOR'] } });
    if (path === '/students/me/notifications') return send(200, { unreadCount: 0, notifications: [] });
    if (path === '/tutors/me/courses') return send(200, ['c1', 'c2'].map((courseId) => ({ courseId, title: courseId === 'c1' ? 'Algebra Basics' : 'Cell Biology', status: 'PUBLISHED', updatedAt: '2026-06-02T10:00:00Z', enrolledCount: 1 })));
    if (path === '/tutors/me/students') return send(200, []);
    if (path === '/tutors/me/students/roster') return opts.failStudents ? send(500, undefined, 'boom') : send(200, rosterReply(new URL(req.url()), (opts.students ?? LEARNERS) as ReturnType<typeof learner>[], opts.many ?? 0));
    if (path === '/tutors/me/profile') return send(200, { profile: { id: 'tp', professionalDisplayName: 'T', headline: null, professionalBio: null, experienceYears: 1, verificationStatus: 'VERIFIED', profileStatus: 'PUBLISHED', currentDesignation: null, organisationName: null, city: null, timezone: null, profilePhotoReference: null, profileCompletionPercentage: 80 }, categories: [], qualifications: [], experiences: [], languages: [], documents: [], completion: { percentage: 80, missingItems: [] }, expertise: [{ id: 'x1', subjectId: 's', courseId: 'c1', educationLevelId: null, expertiseDescription: null, experienceYears: 1 }, { id: 'x2', subjectId: 's', courseId: 'c2', educationLevelId: null, expertiseDescription: null, experienceYears: 1 }] });
    if ((m = path.match(/^\/courses\/(c\d)$/))) return send(200, course(m[1], m[1] === 'c1' ? 'Algebra Basics' : 'Cell Biology'));
    if (path === '/analytics/tutors/me/students') return opts.failStudents ? send(500, undefined, 'boom') : send(200, opts.students ?? LEARNERS);
    if (path === '/analytics/tutors/me/course-learners') return send(200, { courses: [{ courseId: 'c1', learnerCount: 3, studentIds: [S.one, S.two, S.three] }, { courseId: 'c2', learnerCount: 2, studentIds: [S.one, S.four] }] });
    if ((m = path.match(/^\/analytics\/tutors\/me\/courses\/(c\d)$/))) { const ids = m[1] === 'c1' ? [S.one, S.two, S.three] : [S.one, S.four]; return send(200, { courseId: m[1], learnerCount: ids.length, learners: LEARNERS.filter((l) => ids.includes(l.studentId)) }); }
    // EDU-TUTOR-E2E-003: attendance and the report card come from the class registers through this one read.
    if ((m = path.match(/^\/analytics\/tutors\/me\/students\/([^/]+)\/report-card$/))) return send(200, { studentId: m[1], studentName: 'Student s1000000', studentEmail: null, generatedAt: '2026-06-10T12:00:00Z', courseCompletionPercentage: 40, assignmentAverage: 70, examinationAverage: null, attendance: { totalSessions: 4, present: 2, late: 1, excused: 0, absent: 1, attendanceRate: 75 }, subjects: [{ subjectId: 'sub-math', subjectName: 'Mathematics', completionPercentage: 40, assessmentAverage: 70, grade: 'B', performanceCategory: 'GOOD' }], coursesWithoutSubject: 1 });
    if ((m = path.match(/^\/analytics\/tutors\/me\/students\/([^/]+)$/))) {
      if (m[1] === 'other') return send(403, undefined, 'Student is outside your assigned academic scope.');
      if (m[1] === 'ghost') return send(404, undefined, 'Student not found.');
      return DETAIL[m[1]] ? send(200, DETAIL[m[1]]) : send(403, undefined, 'Student is outside your assigned academic scope.');
    }
    if (path === '/assignments') return send(200, [asg('a1', 'c1', 'Essay', '2026-06-01T00:00:00Z'), asg('a2', 'c1', 'Report', '2026-06-03T00:00:00Z'), asg('a3', 'c2', 'Poster', '2027-01-01T00:00:00Z')]);
    if (path === '/tutors/me/assignments/submissions') return opts.failSubmissions ? send(500, undefined, 'boom') : send(200, Object.values(SUBS).flat());
    if ((m = path.match(/^\/assignments\/(a\d)\/submissions$/))) return opts.failSubmissions ? send(500, undefined, 'boom') : send(200, SUBS[m[1]]);
    return send(404, undefined, 'Not mocked');
  });
  return { hits };
}
const settle = async (page: Page, path: string) => {
  await page.goto(path);
  await expect(page.getByRole('status').filter({ hasText: /^Loading/ })).toHaveCount(0, { timeout: 20000 });
};
const main = (page: Page) => page.getByRole('main');
const card = (page: Page, label: string) => main(page).getByText(label, { exact: true }).locator('xpath=ancestor::div[contains(@class,"rounded-2xl")][1]');
const writes = (hits: Hit[]) => hits.filter((h) => h.method !== 'GET' && !h.path.startsWith('/identity/'));
const noOverflow = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
const dataRows = (page: Page) => main(page).getByRole('row').filter({ has: page.getByRole('cell') });

test.describe('students dashboard', () => {
  test('cards come from records; what the platform does not hold is a dash, never zero', async ({ page }) => {
    await start(page);
    await settle(page, '/tutor/students');
    await expect(card(page, 'Total Students')).toContainText('4');
    await expect(card(page, 'Active Students')).toContainText('—');
    await expect(card(page, 'Students Needing Attention')).toContainText('1'); // only s1: two overdue
    await expect(card(page, 'Attendance Rate')).toContainText('—');
    await expect(card(page, 'Attendance Rate')).toContainText('no attendance');
    await expect(card(page, 'Pending Academic Activities')).toContainText('1'); // p4 only
    for (const l of ['Active Students', 'Attendance Rate']) await expect(card(page, l)).not.toContainText(/\b0\b/);
  });

  test('the table shows ids, courses and progress, with no invented names, photos or attendance', async ({ page }) => {
    await start(page);
    await settle(page, '/tutor/students');
    await expect(dataRows(page)).toHaveCount(4);
    const one = dataRows(page).filter({ hasText: 'Student s1000000' });
    await expect(one).toContainText('Algebra Basics');
    await expect(one).toContainText('Cell Biology');
    await expect(one.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '40');
    await expect(dataRows(page).filter({ hasText: 'Student s4000000' })).toContainText('Not available'); // null progress is not 0%
    await expect(one).toContainText('overdue');
    await expect(main(page)).toContainText('no contact details');
    await expect(main(page).getByRole('img')).toHaveCount(0);
  });

  test('search, course, progress and attention filters, and sorting, all work on the real rows', async ({ page }) => {
    await start(page);
    await settle(page, '/tutor/students');
    const search = main(page).getByLabel('Search by name, ID or course');
    await search.fill('s2000');
    await expect(dataRows(page)).toHaveCount(1);
    await search.fill('cell bio');
    await expect(dataRows(page)).toHaveCount(2); // s1 and s4
    await search.fill('zzz');
    await expect(main(page).getByText('No students match these filters')).toBeVisible();
    await search.fill('');
    await main(page).getByLabel('Course', { exact: true }).selectOption('c2');
    await expect(dataRows(page)).toHaveCount(2);
    await main(page).getByLabel('Course', { exact: true }).selectOption('');
    await main(page).locator('#student-band').selectOption('NOT_STARTED');
    await expect(dataRows(page)).toHaveCount(1);
    await expect(dataRows(page).first()).toContainText('Student s3000000');
    await main(page).locator('#student-band').selectOption('');
    await main(page).getByLabel('Attention indicators').selectOption('FLAGGED');
    await expect(dataRows(page)).toHaveCount(1);
    await main(page).getByLabel('Attention indicators').selectOption('CLEAR');
    await expect(dataRows(page)).toHaveCount(3);
    await main(page).getByLabel('Attention indicators').selectOption('');
    await main(page).getByLabel('Sort by').selectOption('progress');
    await expect(dataRows(page).first()).toContainText('Student s2000000'); // 100%
    await expect(dataRows(page).last()).toContainText('Student s4000000'); // unknown last
    await expect(main(page)).toContainText('Showing 4 of 4 students.');
  });

  test('states: no students, and an API failure shows an error with a retry, never an empty or made-up list', async ({ page }) => {
    await start(page, { students: [] });
    await settle(page, '/tutor/students');
    await expect(main(page)).toContainText('No students are enrolled in your courses yet');
    const second = await page.context().newPage();
    await start(second, { failStudents: true });
    await second.goto('/tutor/students');
    await expect(second.getByRole('main').getByRole('alert')).toBeVisible();
    await expect(second.getByRole('main').getByRole('button', { name: 'Try again' })).toBeVisible();
    await expect(second.getByRole('main').getByRole('row').filter({ has: second.getByRole('cell') })).toHaveCount(0);
    await expect(card(second, 'Total Students')).toHaveCount(0);
  });

  test('the page asks for one bounded page of the roster and never for the full records', async ({ page }) => {
    const { hits } = await start(page, { many: 120 });
    await settle(page, '/tutor/students');
    await expect(dataRows(page)).toHaveCount(25);
    await page.waitForTimeout(800); // anything the page was going to request on load has been requested by now
    const paths = hits.map((h) => h.path);
    for (const heavy of ['/tutors/me/assignments/submissions', '/tutors/me/students', '/analytics/tutors/me/students', '/assignments', '/analytics/tutors/me/course-learners', '/tutors/me/courses']) expect(paths).not.toContain(heavy);
    const roster = hits.filter((h) => h.path === '/tutors/me/students/roster');
    expect(roster).toHaveLength(1); // not one per component or per render
    expect(roster[0].search).toBe('?page=1&pageSize=25');
    await expect(dataRows(page)).toHaveCount(25); // 124 students, 25 rows in the page: the DOM is bounded
    await expect(card(page, 'Total Students')).toContainText('124');
    await expect(main(page)).toContainText('Page 1 of 5');
  });

  test('paging moves through the list one page at a time and a filter returns to page 1', async ({ page }) => {
    const { hits } = await start(page, { many: 120 });
    await settle(page, '/tutor/students');
    const next = main(page).getByRole('button', { name: 'Next' });
    const prev = main(page).getByRole('button', { name: 'Previous' });
    await expect(prev).toBeDisabled();
    await next.click();
    await expect(main(page)).toContainText('Page 2 of 5');
    await expect(dataRows(page)).toHaveCount(25);
    await next.click(); await next.click(); await next.click();
    await expect(main(page)).toContainText('Page 5 of 5');
    await expect(dataRows(page)).toHaveCount(124 - 100);
    await expect(next).toBeDisabled();
    await prev.click();
    await expect(main(page)).toContainText('Page 4 of 5');
    await main(page).locator('#student-band').selectOption('COMPLETE');
    await expect(main(page)).toContainText('Showing 2 of 124 students.'); // 100% students: s2 and one generated
    await expect(main(page).getByRole('navigation', { name: 'Student pages' })).toHaveCount(0); // a single page needs no pager
    expect(hits.filter((h) => h.path === '/tutors/me/students/roster').at(-1)!.search).toContain('page=1');
    expect(hits.filter((h) => h.path === '/tutors/me/students/roster' && h.search.includes('page=5'))).toHaveLength(1);
  });

  test('typing in the search box sends one request after a pause, not one per key, and sorting asks the API to sort', async ({ page }) => {
    const { hits } = await start(page);
    await settle(page, '/tutor/students');
    await expect(dataRows(page)).toHaveCount(4); // the first page has arrived (loading can read as "done" just before it starts)
    const before = hits.filter((h) => h.path === '/tutors/me/students/roster').length;
    await main(page).getByLabel('Search by name, ID or course').pressSequentially('s2000', { delay: 40 });
    await expect(dataRows(page)).toHaveCount(1);
    await page.waitForTimeout(600); // a request per key, or a late repeat, would have arrived by now
    const after = hits.filter((h) => h.path === '/tutors/me/students/roster');
    expect(after.length - before).toBe(1);
    expect(after.at(-1)!.search).toContain('q=s2000');
    await main(page).getByLabel('Search by name, ID or course').fill('');
    await main(page).getByLabel('Sort by').selectOption('progress');
    await expect(dataRows(page).first()).toContainText('Student s2000000');
    expect(hits.filter((h) => h.path === '/tutors/me/students/roster').at(-1)!.search).toContain('sort=progress');
  });

  test('a repeated view of the same page is one cached read, and the table never goes blank while the next page loads', async ({ page }) => {
    const { hits } = await start(page, { many: 60 });
    await settle(page, '/tutor/students');
    await expect(dataRows(page)).toHaveCount(25);
    await main(page).getByRole('button', { name: 'Next' }).click();
    await expect(main(page)).toContainText('Page 2 of 3');
    await main(page).getByRole('button', { name: 'Previous' }).click();
    await expect(main(page)).toContainText('Page 1 of 3');
    await expect(dataRows(page)).toHaveCount(25);
    const page1 = hits.filter((h) => h.path === '/tutors/me/students/roster' && h.search === '?page=1&pageSize=25');
    expect(page1.length).toBeLessThanOrEqual(2); // the cached page may be refreshed once, never refetched per render
  });

  test('the indicator rules and what cannot be assessed are stated', async ({ page }) => {
    await start(page);
    await settle(page, '/tutor/students');
    await expect(main(page)).toContainText('How attention indicators work');
    await expect(main(page)).toContainText('2 or more assignments started, not handed in');
    await expect(main(page)).toContainText('Attendance: the platform records none');
    await expect(main(page)).not.toContainText(/weak|failing|at risk/i);
  });
});

test.describe('student profile and pages', () => {
  test('EDU-TUTOR-E2E-004: the report card grades subjects, with no blended overall score', async ({ page }) => {
    await start(page);
    await settle(page, `/tutor/students/${S.one}`);
    const rc = main(page).getByRole('heading', { name: 'Report card' }).locator('xpath=ancestor::section[1]');
    const summary = rc.getByLabel('Report card summary');
    await expect(summary).toContainText('Assignment average');
    await expect(summary).not.toContainText(/Overall|Standing/);
    const row = rc.getByRole('row', { name: /Mathematics/ });
    await expect(row).toContainText('40%');
    await expect(row).toContainText('70%');
    await expect(row).toContainText('B');
    await expect(rc).toContainText('1 course has no subject set, so it is counted in the summary above only.');
  });

  test('the profile shows only permitted facts, with the evidence behind each indicator', async ({ page }) => {
    await start(page);
    await settle(page, `/tutor/students/${S.one}`);
    // EDU-TUTOR-E2E-004 (management decision): the assigned tutor sees the name and academic id, never contact details.
    await expect(main(page).getByRole('heading', { name: 'Asha Rao' })).toBeVisible();
    await expect(main(page)).toContainText('STU-1A2B3C4D');
    await expect(main(page)).toContainText('Not shown to tutors (email, phone and parent details)');
    await expect(main(page)).not.toContainText(/@[a-z0-9-]+\.[a-z]/i);
    await expect(main(page)).toContainText('Algebra Basics, Cell Biology');
    await expect(main(page)).toContainText('40%');
    await expect(main(page)).toContainText('2 started, not handed in');
    await expect(main(page)).toContainText('On the report card, from your class registers');
    await expect(main(page)).not.toContainText(/Overall performance|overallPerformance|ON_TRACK|\b61\b/);
    const ind = main(page).getByRole('heading', { name: 'Attention indicators' }).locator('xpath=ancestor::section[1]');
    await expect(ind).toContainText('2 assignments past their due date and not handed in');
    await expect(ind.getByRole('link', { name: /Essay, due/ })).toHaveAttribute('href', '/tutor/submissions/p1?assignmentId=a1');
    await expect(ind).toContainText('1 assignment returned for revision');
    for (const l of ['View Progress', 'View Assignments', 'View Attendance', 'View Examination Results', 'View Learning Activity']) await expect(main(page).getByRole('link', { name: l })).toBeVisible();
  });

  test('a clean student has no indicator, and says so', async ({ page }) => {
    await start(page);
    await settle(page, `/tutor/students/${S.two}`);
    await expect(main(page)).toContainText('No indicator applies');
  });

  test('another tutor’s student is refused with the API’s message, and an unknown one is not found', async ({ page }) => {
    const { hits } = await start(page);
    await settle(page, '/tutor/students/other');
    await expect(main(page).getByRole('alert')).toContainText('This student is not available to you');
    await expect(main(page)).toContainText('outside your assigned academic scope');
    await expect(main(page)).not.toContainText('Course progress');
    for (const tab of ['/progress', '/assignments', '/examinations', '/attendance', '/activity']) {
      await settle(page, `/tutor/students/other${tab}`);
      await expect(main(page)).toContainText('outside your assigned academic scope');
      await expect(main(page)).not.toContainText('Not provided by the platform');
    }
    await settle(page, '/tutor/students/ghost');
    await expect(main(page).getByRole('alert')).toContainText('Student not found');
    expect(writes(hits)).toEqual([]);
  });

  test('progress explains every figure, shows no overall score, and does not split what the platform does not split', async ({ page }) => {
    await start(page);
    await settle(page, `/tutor/students/${S.one}/progress`);
    await expect(main(page).getByRole('progressbar', { name: 'Course completion' })).toHaveAttribute('aria-valuenow', '40');
    await expect(main(page)).toContainText('one combined figure, not one per course');
    await expect(main(page)).toContainText('Pending lessons');
    await expect(main(page)).toContainText('does not give tutors the number of lessons still to do');
    await expect(main(page)).toContainText('Not provided by the platform');
    await expect(main(page).getByRole('progressbar', { name: 'Assignment completion' })).toHaveAttribute('aria-valuenow', '33');
    await expect(main(page)).toContainText('71.5% average over 2 released results');
    await expect(main(page)).toContainText('95 min');
    await expect(main(page)).toContainText('not estimated from page visits');
    await expect(main(page)).toContainText('No overall score is shown');
    await expect(main(page)).not.toContainText(/Overall performance|ON_TRACK|61/);
  });

  test('assignments: only this student’s rows, released marks and feedback only, never drafts or private notes', async ({ page }) => {
    await start(page);
    await settle(page, `/tutor/students/${S.two}/assignments`);
    const essay = dataRows(page).filter({ hasText: 'Essay' });
    await expect(essay).toContainText('8 / 10');
    await expect(essay).toContainText('Great work');
    await expect(essay).toContainText('Published');
    await expect(main(page)).not.toContainText(/DRAFT-FEEDBACK|PRIVATE-NOTE|2 \/ 10/);
    const report = dataRows(page).filter({ hasText: 'Report' });
    await expect(report).toContainText('Awaiting evaluation');
    await expect(report).toContainText('Not released');
    await expect(essay.getByRole('link', { name: /Open/ })).toHaveAttribute('href', '/tutor/submissions/p2?assignmentId=a1');
    await expect(dataRows(page)).toHaveCount(2); // s1's rows are not here
    await settle(page, `/tutor/students/${S.one}/assignments`);
    await expect(dataRows(page)).toHaveCount(3);
    await expect(dataRows(page).filter({ hasText: 'Essay' })).toContainText('Not submitted');
    await expect(dataRows(page).filter({ hasText: 'Poster' })).toContainText('Returned for revision');
  });

  test('a student with no started work gets an empty state', async ({ page }) => {
    await start(page);
    await settle(page, `/tutor/students/${S.four}/assignments`);
    await expect(main(page)).toContainText('No assignment work on record');
  });

  test('examinations: released summary only, none released is stated, no per-exam rows or content', async ({ page }) => {
    await start(page);
    await settle(page, `/tutor/students/${S.one}/examinations`);
    await expect(main(page)).toContainText('Results released');
    await expect(main(page)).toContainText('71.5%');
    await expect(main(page)).toContainText('Individual results are not available');
    await expect(main(page).getByRole('table')).toHaveCount(0);
    await expect(main(page)).not.toContainText(/correct answer|option [a-d]\b/i);
    await settle(page, `/tutor/students/${S.two}/examinations`);
    await expect(main(page)).toContainText('No examination results released');
    await expect(main(page)).not.toContainText('0%');
  });

  // EDU-TUTOR-E2E-003: attendance is now recorded on each class's register. This page only reads it.
  test('attendance comes from the class registers: read-only here, no form, one read', async ({ page }) => {
    const { hits } = await start(page);
    await settle(page, `/tutor/students/${S.one}/attendance`);
    await expect(main(page)).toContainText('75% (2 present, 1 late, 0 excused, 1 absent of 4)');
    await expect(main(page)).toContainText('Mark a register from the class page');
    await expect(main(page).getByRole('button', { name: /record|save|present|absent|late|excused|correct/i })).toHaveCount(0);
    await expect(main(page).getByRole('form')).toHaveCount(0);
    expect(hits.filter((h) => /attendance/i.test(h.path))).toEqual([]);
    expect(hits.map((h) => h.path)).toContain(`/analytics/tutors/me/students/${S.one}/report-card`);
    expect(writes(hits)).toEqual([]);
  });

  test('activity lists real events newest first and says what is not available', async ({ page }) => {
    await start(page);
    await settle(page, `/tutor/students/${S.two}/activity`);
    const items = main(page).getByRole('listitem');
    await expect(items.nth(0)).toContainText('Evaluation released: Essay'); // 5 June
    await expect(items.nth(1)).toContainText('Submitted: Report (attempt 1)'); // 4 June
    await expect(items.nth(2)).toContainText('Submitted: Essay (attempt 1)'); // 2 June
    await expect(main(page)).toContainText('lesson completion, examination completion and class attendance have no tutor-facing record');
    await expect(main(page)).toContainText('never estimated from page visits');
    await settle(page, `/tutor/students/${S.one}/activity`);
    await expect(main(page)).toContainText('Revision requested: Poster');
  });

  test('every student page only reads', async ({ page }) => {
    const { hits } = await start(page);
    for (const p of ['', '/progress', '/assignments', '/examinations', '/attendance', '/activity']) await settle(page, `/tutor/students/${S.one}${p}`);
    await settle(page, '/tutor/students');
    expect(writes(hits)).toEqual([]);
  });

  test('the section tabs reach every page', async ({ page }) => {
    await start(page);
    await settle(page, `/tutor/students/${S.one}`);
    const nav = main(page).getByRole('navigation', { name: 'Student sections' });
    for (const [name, url] of [['Progress', '/progress'], ['Assignments', '/assignments'], ['Examinations', '/examinations'], ['Attendance', '/attendance'], ['Activity', '/activity'], ['Overview', '']] as const) {
      await nav.getByRole('link', { name }).click();
      await expect(page).toHaveURL(`/tutor/students/${S.one}${url}`);
      await expect(nav.getByRole('link', { name })).toHaveAttribute('aria-current', 'page');
    }
  });
});

test.describe('mobile', () => {
  for (const p of ['', '/progress', '/assignments', '/examinations', '/attendance', '/activity']) {
    test(`/tutor/students/…${p} fits a 390px screen`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await start(page);
      await settle(page, `/tutor/students/${S.one}${p}`);
      await noOverflow(page);
    });
  }
  test('the student list fits a 390px screen', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await start(page);
    await settle(page, '/tutor/students');
    await noOverflow(page);
  });
});

