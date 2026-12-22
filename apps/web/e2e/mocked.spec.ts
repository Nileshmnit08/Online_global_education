import { expect, test, type Page } from '@playwright/test';
import { NAV, PORTAL_LABEL } from '../src/lib/nav';

// The API is mocked here: these tests cover the web app's behaviour, not the backend.
const PORTALS = ['student', 'tutor', 'parent', 'admin'] as const;
const ROLE = { student: 'STUDENT', tutor: 'TUTOR', parent: 'PARENT', admin: 'SUPER_ADMIN' };

type Reply = { status?: number; data?: unknown; message?: string; delay?: number };

const auth = (role: string) => ({
  accessToken: 'test-token',
  expiresInSeconds: 900,
  user: { id: 'u1', email: 'person@example.test', mobileNumber: null, accountStatus: 'ACTIVE', roles: [role] },
});

const CLASS_SUMMARY = { today: 0, upcoming: 0, completed: 0, cancelled: 0, review: 0, scheduled: 0, total: 0, next: null, recentCompleted: [] };
const NO_CLASSES = { items: [], total: 0, page: 1, limit: 20 };

const DATA: Record<string, unknown> = {
  '/students/me/classes': NO_CLASSES,
  '/students/me/classes/summary': CLASS_SUMMARY,
  '/students/me/classes/options': { courses: [] },
  '/tutors/me/classes': NO_CLASSES,
  '/tutors/me/classes/summary': CLASS_SUMMARY,
  '/tutors/me/classes/options': { durations: [60], courses: [] },
  '/admin/classes': NO_CLASSES,
  '/admin/classes/summary': CLASS_SUMMARY,
  '/admin/classes/filters': { tutors: [], students: [], courses: [] },
  '/tutors/me/services': { services: [] },
  '/tutors/me/expertise': { expertise: [] },
  '/tutors/me/availability': { rules: [] },
  '/academic/subjects': { items: [] },
  '/academic/pathways': { items: [] },
  '/academic/levels': { items: [] },
  '/users/me/profile': { profile: { firstName: 'Test', lastName: 'Person' } },
  '/users/me/completion': { percentage: 40 },
  '/identity/verify/status': { emailVerifiedAt: null, mobileVerifiedAt: null },
  '/learning/progress/summary': { totalEnrolledCourses: 0, averageProgressPercentage: 0, courses: [] },
  '/students/me/assignments': [],
  '/learning/courses': [],
  '/enrolments/me/courses': [],
  '/learning/history': [],
  '/students/me/dashboard': { activeContext: null },
  '/students/me/examinations': [],
  '/students/me/attendance': { summary: { present: 0, late: 0, excused: 0, absent: 0, totalSessions: 0, attendanceRate: null }, byCourse: [], items: [], total: 0, page: 1, limit: 20 },
  '/students/me/learning-activity': { events: [] },
  '/students/me/notifications': { unreadCount: 0, notifications: [] },
  '/analytics/tutors/me/students': [],
  '/tutors/me/courses': [],
  '/tutors/me/students': [],
  '/tutors/me/profile': { profile: { id: 'tp1', verificationStatus: 'DRAFT' }, qualifications: [], experiences: [], expertise: [], documents: [], completion: { percentage: 0, missingItems: [] } },
  '/tutors/me/verification-status': { tutorId: 'tp1', verificationStatus: 'DRAFT', profileCompletionPercentage: 0, submittedAt: null, verifiedAt: null, feedback: null, canSubmit: false, requirements: { mandatory: [], optional: [] } },
  '/tutors/me/reputation': { averageRating: 0, totalPublishedReviews: 0 },
  '/tutors/me/availability/calendar': { availableSlots: [] },
  '/parents/me/dashboard': { children: [], selectedChild: null, summary: null },
  '/parents/me/children/assignments': { children: [], courses: [], items: [] },
  '/parents/me/children/classes': { items: [], total: 0, page: 1, limit: 10 },
  '/parents/me/children/classes/summary': { children: [], courses: [], recentCompleted: [], recentCancelled: [] },
  '/admin/users': [],
  '/admin/oversight/summary': { students: 0, tutors: 0, courses: { total: 0, published: 0, draft: 0 }, activeEnrolments: 0, completedCourses: 0, pendingApprovals: 0, pendingAssignmentReviews: 0, recentRegistrations: [], recentEnrolments: [], recentCourses: [], activity: [] },
  '/admin/oversight/students': { items: [], total: 0, page: 1, limit: 20 },
  '/admin/oversight/tutors': { items: [], total: 0, page: 1, limit: 20 },
  '/admin/oversight/enrolments': { items: [], total: 0, page: 1, limit: 20 },
  '/admin/oversight/performance': { items: [] },
  '/admin/announcements': { announcements: [] },
  '/admin/courses': { items: [], total: 0, page: 1, limit: 100 },
  '/communications/conversations': { items: [], total: 0, page: 1, limit: 20, unreadTotal: 0 },
  '/courses/catalogue': { items: [], total: 0 },
  '/discovery/tutors/search': { tutors: [], total: 0 },
  '/health': { status: 'ok', database: { configured: true, connected: true } },
};

async function mockApi(page: Page, role: string | null, override: Record<string, Reply> = {}) {
  if (role) await page.addInitScript(() => localStorage.setItem('edu.session', '1'));
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '');
    let reply: Reply | undefined = override[path];
    if (!reply && path === '/identity/refresh') reply = role ? { data: auth(role) } : { status: 401, message: 'No session' };
    if (!reply && path === '/identity/logout') reply = { data: {} };
    reply ??= path in DATA ? { data: DATA[path] } : { status: 404, message: 'Not mocked' };
    if (reply.delay) await new Promise((r) => setTimeout(r, reply.delay));
    const status = reply.status ?? 200;
    await route.fulfill({
      status,
      json: status < 400 ? { data: reply.data, meta: {}, error: null } : { data: null, error: { code: 'X', message: reply.message ?? 'Failed' } },
    });
  });
}

test.describe('route protection', () => {
  for (const path of ['/student/dashboard', '/tutor/dashboard', '/parent/dashboard', '/admin/dashboard', '/admin/users']) {
    test(`signed-out visitor cannot open ${path}`, async ({ page }) => {
      await mockApi(page, null);
      await page.goto(path);
      const login = path.startsWith('/admin/') ? '/admin/login' : '/login';
      await expect(page).toHaveURL(`${login}?next=${encodeURIComponent(path)}`);
    });
  }

  for (const own of PORTALS) {
    test(`${own} is sent home from other portals`, async ({ page }) => {
      await mockApi(page, ROLE[own]);
      for (const other of PORTALS.filter((p) => p !== own)) {
        await page.goto(`/${other}/dashboard`);
        await expect(page).toHaveURL(`/${own}/dashboard`);
      }
    });
  }

  test('an expired session returns to login', async ({ page }) => {
    await mockApi(page, 'STUDENT', {
      '/identity/refresh': { status: 401, message: 'Session expired' },
    });
    await page.goto('/student/dashboard');
    await expect(page).toHaveURL(/\/login\?next=/);
  });
});

test.describe('role navigation', () => {
  for (const portal of PORTALS) {
    test(`every ${portal} sidebar entry opens`, async ({ page }) => {
      await mockApi(page, ROLE[portal]);
      await page.goto(`/${portal}/dashboard`);
      const nav = page.getByRole('navigation', { name: `${PORTAL_LABEL[portal]} navigation` });
      for (const entry of NAV[portal].filter((e) => !e.soon)) {
        await nav.getByRole('link', { name: entry.preview ? `${entry.label} Coming soon` : entry.label, exact: true }).click();
        await expect(page).toHaveURL(`/${portal}/${entry.slug}`);
        await expect(page.getByRole('banner').getByRole('heading', { level: 1 })).toHaveText(entry.slug === 'dashboard' ? `${PORTAL_LABEL[portal]} Dashboard` : entry.label);
        await expect(page.getByText(/This page couldn.t load|Application error/)).toHaveCount(0);
      }
    });
  }
});

test.describe('authentication forms', () => {
  test('login validates, shows API errors and signs in', async ({ page }) => {
    await mockApi(page, null, { '/identity/login': { status: 401, message: 'Invalid credentials' } });
    await page.goto('/login');
    await page.getByRole('button', { name: 'Log In' }).click();
    await expect(page.getByText('Enter your email or mobile number')).toBeVisible();
    await expect(page.getByText('Enter your password')).toBeVisible();

    await page.getByLabel('Email or Mobile').fill('person@example.test');
    const password = page.getByLabel('Password', { exact: true });
    await password.fill('wrong-password');
    await page.getByRole('button', { name: 'Show password' }).click();
    await expect(password).toHaveAttribute('type', 'text');
    await page.getByRole('button', { name: 'Log In' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Invalid credentials' })).toBeVisible();

    await page.unroute('**/api/v1/**');
    await mockApi(page, null, { '/identity/login': { data: auth('PARENT') } });
    await page.getByRole('button', { name: 'Log In' }).click();
    await expect(page).toHaveURL('/parent/dashboard');
  });

  test('registration offers no admin role and validates the fields', async ({ page }) => {
    await mockApi(page, null);
    await page.goto('/register');
    await expect(page.getByRole('radio')).toHaveCount(3);
    await expect(page.getByRole('radio', { name: /admin/i })).toHaveCount(0);
    await page.getByText('Tutor', { exact: true }).click();
    await page.getByLabel('Password', { exact: true }).fill('longenough1');
    await page.getByLabel('Confirm Password', { exact: true }).fill('different11');
    await page.getByRole('button', { name: 'Register as Tutor' }).click();
    for (const message of ['Enter your full name', 'Enter a valid email address', 'Passwords do not match', 'Accept the terms and privacy policy to continue']) {
      await expect(page.getByText(message)).toBeVisible();
    }
  });
});

test.describe('loading, empty and error states', () => {
  test('student dashboard shows loading then empty states', async ({ page }) => {
    await mockApi(page, 'STUDENT', { '/learning/courses': { data: [], delay: 1500 } });
    await page.goto('/student/dashboard');
    await expect(page.getByRole('status').first()).toBeVisible();
    for (const message of ['No courses enrolled yet', 'Nothing pending', 'No activity yet', 'No subject progress yet', 'No upcoming classes', 'No classes marked yet']) {
      await expect(page.getByText(message).first()).toBeVisible();
    }
  });

  // Each failing source must show an error in its own card and leave the rest working (EDU-STUDENT-DASHBOARD-UI-001).
  for (const [path, card] of [
    ['/enrolments/me/courses', 'Recent Activity'],
    ['/learning/courses', 'Academic Progress'],
    ['/learning/courses', 'Learning Information'],
    ['/students/me/assignments', 'Assignments & Exams'],
    ['/students/me/examinations', 'Assignments & Exams'],
    ['/students/me/classes', 'Upcoming Classes'],
    ['/students/me/attendance', 'Attendance'],
  ]) {
    test(`a failing ${path} shows an error in ${card} and no invented number`, async ({ page }) => {
      await mockApi(page, 'STUDENT', { [path]: { status: 500 } });
      await page.goto('/student/dashboard');
      const section = page.locator('section', { has: page.getByRole('heading', { name: card, exact: true }) });
      await expect(section.getByRole('alert')).toBeVisible({ timeout: 15_000 });
      await expect(page.getByRole('heading', { name: 'Welcome, ', exact: false })).toBeVisible();
      for (const other of ['Academic Progress', 'Upcoming Classes', 'Attendance'].filter((h) => h !== card)) await expect(page.getByRole('heading', { name: other, exact: true })).toBeVisible();
    });
  }
  for (const path of ['/students/me/dashboard', '/learning/history', '/students/me/learning-activity']) {
    test(`a failing ${path} leaves the dashboard usable`, async ({ page }) => {
      await mockApi(page, 'STUDENT', { [path]: { status: 500 } });
      await page.goto('/student/dashboard');
      await expect(page.getByText(/could not be loaded|service is unavailable/).first()).toBeVisible({ timeout: 15_000 });
      await expect(page.getByText('Nothing pending')).toBeVisible();
    });
  }

  test('a session that expires while on the dashboard returns to login', async ({ page }) => {
    await mockApi(page, 'STUDENT');
    await page.goto('/student/dashboard');
    await expect(page.getByText('Nothing pending')).toBeVisible();
    await page.unroute('**/api/v1/**');
    await mockApi(page, null, { '/students/me/examinations': { status: 401 } });
    await page.getByRole('navigation', { name: 'Student navigation' }).getByRole('link', { name: 'Examinations' }).click();
    await expect(page).toHaveURL(/\/login\?next=/);
  });
});
test.describe('responsive layout', () => {
  const noOverflow = (page: Page) =>
    expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

  for (const width of [360, 768, 1280]) {
    test(`public pages fit ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await mockApi(page, null);
      for (const path of ['/', '/courses', '/tutors', '/about', '/contact', '/login', '/register', '/forgot-password']) {
        await page.goto(path);
        await expect(page.getByRole('heading').first()).toBeVisible();
        await noOverflow(page);
      }
    });

    for (const portal of PORTALS) {
      test(`every ${portal} page fits ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 800 });
        await mockApi(page, ROLE[portal]);
        await page.goto(`/${portal}/dashboard`);
        for (const entry of NAV[portal].filter((e) => !e.soon)) {
          if (width < 768) await page.getByRole('button', { name: 'Open menu' }).click();
          await page.locator(`a[href="/${portal}/${entry.slug}"]:visible`).filter({ hasNot: page.locator('div') }).first().click();
          await expect(page).toHaveURL(`/${portal}/${entry.slug}`);
          await page.waitForLoadState('networkidle');
          await noOverflow(page);
        }
      });
    }
  }
});

test.describe('courses and learning', () => {
  const summary = (courseId: string, courseName: string, over: object) => ({
    courseId, courseName, shortDescription: `About ${courseName}`, totalRequiredLessons: 10, completedLessons: 0, progressPercentage: 0, courseStatus: 'NOT_STARTED', lastAccessedAt: null, ...over,
  });
  const lesson = (id: string, title: string, status?: string) => ({ id, title, lessonType: 'TEXT', durationMinutes: 10, isMandatory: true, progress: status ? { lessonStatus: status } : null });
  const modules = [
    { id: 'm1', title: 'Module one', lessons: [lesson('l1', 'First lesson', 'COMPLETED'), lesson('l2', 'Second lesson')] },
    { id: 'm2', title: 'Module two', lessons: [lesson('l3', 'Third lesson')] },
  ];
  const resource = (id: string, title: string, over: object = {}) => ({
    id: `link-${id}`, resourceId: id, isDownloadable: false,
    resource: { resourceType: 'PDF', title, mimeType: 'application/pdf', fileSizeBytes: 2048, externalUrl: null, accessLevel: 'ENROLLED', status: 'ACTIVE', ...over },
  });
  const materials = [resource('r1', 'Worksheet'), resource('r2', 'Answer key', { accessLevel: 'TUTOR_ONLY' })];
  const meta = (subjectName: string) => ({ data: { subjectName, educationLevelName: 'Grade 8', estimatedHours: 12 } });
  const COURSES: Record<string, Reply> = {
    '/learning/courses': { data: [
      summary('c1', 'Biology', { completedLessons: 2, progressPercentage: 20, courseStatus: 'IN_PROGRESS', lastAccessedAt: '2026-12-01T10:00:00Z' }),
      summary('c2', 'Algebra', { completedLessons: 10, progressPercentage: 100, courseStatus: 'COMPLETED', lastAccessedAt: '2026-12-05T10:00:00Z' }),
      summary('c3', 'Chemistry', {}),
    ] },
    '/courses/c1': meta('Life science'), '/courses/c2': meta('Mathematics'), '/courses/c3': meta('Science'),
    '/learning/courses/c1': { data: { course: { courseName: 'Biology', shortDescription: 'About Biology' }, progress: { progressPercentage: 33, completedLessons: 1, totalRequiredLessons: 3, courseStatus: 'IN_PROGRESS' }, modules } },
    '/learning/courses/c1/outline': { data: { course: { courseName: 'Biology' }, modules } },
    '/learning/courses/c1/continue': { data: { resumeLesson: { id: 'l2' } } },
    '/learning/progress/courses/c1': { data: null },
    '/courses/c1/content': { data: { modules: [{ id: 'm1', lessons: [{ id: 'l1', resources: materials }, { id: 'l2' }] }] } },
    ...Object.fromEntries(modules.flatMap((m) => m.lessons).flatMap((l) => [
      [`/learning/lessons/${l.id}`, { data: { lesson: l, courseId: 'c1', contentBlocks: [{ id: 'b', title: 'Notes', contentPayload: { text: `Text of ${l.title}` } }], resources: [], progress: l.progress } }],
      [`/learning/lessons/${l.id}/start`, { data: {} }],
    ])),
  };
  const open = async (page: Page, path: string, override: Record<string, Reply> = {}) => {
    await mockApi(page, 'STUDENT', { ...COURSES, ...override });
    await page.goto(path);
  };
  const cardTitles = (page: Page) => page.getByRole('main').getByRole('listitem').getByRole('link');

  test('lists, searches, filters and sorts courses', async ({ page }) => {
    await open(page, '/student/courses');
    await expect(cardTitles(page)).toHaveText(['Algebra', 'Biology', 'Chemistry']); // recently accessed first, unopened last
    await page.getByLabel('Sort by').selectOption('progress');
    await expect(cardTitles(page)).toHaveText(['Algebra', 'Biology', 'Chemistry']);
    await page.getByLabel('Sort by').selectOption('name');
    await expect(cardTitles(page)).toHaveText(['Algebra', 'Biology', 'Chemistry']);

    await page.getByRole('button', { name: 'In Progress (1)' }).click();
    await expect(cardTitles(page)).toHaveText(['Biology']);
    await page.getByRole('button', { name: 'Completed (1)' }).click();
    await expect(cardTitles(page)).toHaveText(['Algebra']);
    await page.getByRole('button', { name: 'Not Started (1)' }).click();
    await expect(cardTitles(page)).toHaveText(['Chemistry']);
    await page.getByRole('button', { name: 'All Courses (3)' }).click();

    await page.getByLabel('Search courses').fill('mathem');
    await expect(cardTitles(page)).toHaveText(['Algebra']);
    await page.getByLabel('Search courses').fill('nothing like this');
    await expect(page.getByText('No courses match')).toBeVisible();
    await page.getByRole('button', { name: 'Clear search and filter' }).click();
    await expect(cardTitles(page)).toHaveCount(3);
  });

  test('a student with no enrolments gets an empty state', async ({ page }) => {
    await open(page, '/student/courses', { '/learning/courses': { data: [] } });
    await expect(page.getByText('No courses enrolled yet')).toBeVisible();
  });

  test('course details show the hierarchy and actions', async ({ page }) => {
    await open(page, '/student/courses/c1');
    await expect(page.getByText('Life science')).toBeVisible();
    await expect(page.getByText('1 of 3 required lessons completed')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Module two' })).toBeVisible();
    await expect(page.getByText('No assignments for this course')).toBeVisible();
    await page.getByRole('button', { name: 'Continue Learning' }).click();
    await expect(page).toHaveURL('/student/learning/l2');
  });

  for (const [status, heading] of [[403, 'You don’t have access to this course'], [404, 'This course is no longer available']] as const) {
    for (const path of ['', '/curriculum', '/materials']) {
      test(`course page ${path || '/'} explains a ${status}`, async ({ page }) => {
        const refused = { status, message: 'Refused by the API' };
        await open(page, `/student/courses/c1${path}`, { '/learning/courses/c1': refused, '/learning/courses/c1/outline': refused });
        await expect(page.getByRole('heading', { name: heading })).toBeVisible();
        await expect(page.getByRole('main').getByRole('link', { name: 'Back to My Courses' })).toBeVisible();
      });
    }
  }

  test('a server fault offers a retry', async ({ page }) => {
    await open(page, '/student/courses/c1', { '/learning/courses/c1': { status: 500 } });
    await expect(page.getByRole('button', { name: 'Try again' }).first()).toBeVisible({ timeout: 15_000 });
  });

  test('curriculum collapses, expands and marks resources', async ({ page }) => {
    await open(page, '/student/courses/c1/curriculum');
    await expect(page.getByRole('link', { name: /First lesson/ })).toContainText('1 resource'); // staff-only one not counted
    await expect(page.getByRole('link', { name: /First lesson/ })).toContainText('Completed');
    await page.getByRole('heading', { name: 'Module one' }).click();
    await expect(page.getByRole('link', { name: /First lesson/ })).toBeHidden();
    await page.getByRole('heading', { name: 'Module one' }).click();
    await expect(page.getByRole('link', { name: /First lesson/ })).toBeVisible();
  });

  test('empty curriculum and materials are explained', async ({ page }) => {
    await open(page, '/student/courses/c1/curriculum', { '/learning/courses/c1/outline': { data: { course: { courseName: 'Biology' }, modules: [] } } });
    await expect(page.getByText('No curriculum available yet')).toBeVisible();
    await page.goto('/student/courses/c1/materials');
    await expect(page.getByText('No materials available yet')).toBeVisible();
  });

  test('a material opens through a freshly requested link', async ({ page }) => {
    await page.context().route('https://files.example.test/**', (route) => route.fulfill({ contentType: 'text/plain', body: 'file' }));
    let signed = 0;
    await open(page, '/student/courses/c1/materials');
    await page.route('**/api/v1/learning/lessons/l1/resources', (route) =>
      route.fulfill({ json: { data: [{ ...materials[0], signedUrl: `https://files.example.test/worksheet?sig=${++signed}` }], meta: {}, error: null } }));
    await expect(page.getByText('Worksheet')).toBeVisible();
    await expect(page.getByText('PDF · 2 KB · First lesson')).toBeVisible();
    await expect(page.getByText('Answer key')).toHaveCount(0);
    for (const expected of [1, 2]) {
      const popup = page.waitForEvent('popup');
      await page.getByRole('button', { name: 'Open Worksheet' }).click();
      const tab = await popup;
      await expect(tab).toHaveURL(`https://files.example.test/worksheet?sig=${expected}`);
      await tab.close();
    }
  });

  test('a material that was withdrawn shows an error', async ({ page }) => {
    await open(page, '/student/courses/c1/materials', { '/learning/lessons/l1/resources': { data: [] } });
    await page.getByRole('button', { name: 'Open Worksheet' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'no longer available' })).toBeVisible();
  });

  test('previous and next follow the curriculum, and opening never completes', async ({ page }) => {
    const posts: string[] = [];
    page.on('request', (r) => r.method() === 'POST' && posts.push(new URL(r.url()).pathname.replace('/api/v1', '')));
    await open(page, '/student/learning/l1');
    const main = page.getByRole('main');
    await expect(main.getByText('Text of First lesson')).toBeVisible();
    await expect(main.getByRole('button', { name: '← Previous lesson' })).toBeDisabled();
    await main.getByRole('link', { name: 'Next lesson →' }).click();
    await expect(page).toHaveURL('/student/learning/l2');
    await expect(main.getByText('Text of Second lesson')).toBeVisible();
    await main.getByRole('link', { name: 'Next lesson →' }).click();
    await expect(page).toHaveURL('/student/learning/l3');
    await expect(main.getByRole('navigation', { name: 'Breadcrumb' })).toContainText('Module two');
    await expect(main.getByRole('button', { name: 'Next lesson →' })).toBeDisabled();
    await main.getByRole('link', { name: '← Previous lesson' }).click();
    await expect(page).toHaveURL('/student/learning/l2');
    await expect(page.getByRole('banner').getByRole('heading', { level: 1 })).toHaveText('My Courses');
    expect(posts.filter((p) => p.endsWith('/complete'))).toEqual([]);
    await main.getByRole('link', { name: 'Back to curriculum' }).click();
    await expect(page).toHaveURL('/student/courses/c1/curriculum');
  });

  test('a refused completion shows the reason', async ({ page }) => {
    await open(page, '/student/learning/l2', { '/learning/lessons/l2/complete': { status: 400, message: 'Video completion requires at least 48 watched seconds' } });
    await page.getByRole('button', { name: 'Mark Complete' }).click();
    await expect(page.getByRole('alert').filter({ hasText: '48 watched seconds' })).toBeVisible();
  });

  test('a video reports only the seconds actually watched', async ({ page }) => {
    const video = { id: 'link-v', resourceId: 'v', isDownloadable: false, signedUrl: null, videoPlayback: { playbackUrl: 'https://media.example.test/clip.mp4' }, resource: { ...materials[0].resource, resourceType: 'VIDEO', title: 'Clip', externalUrl: 'https://media.example.test/clip.mp4' } };
    // Never answered, so the player neither loads nor errors; time is driven by hand.
    await page.context().route('https://media.example.test/**', () => {});
    await open(page, '/student/learning/l2', {
      '/learning/lessons/l2': { data: { lesson: { ...lesson('l2', 'Second lesson'), lessonType: 'VIDEO' }, courseId: 'c1', contentBlocks: [], resources: [video], progress: null } },
    });
    // Registered after the catch-all mock so that it takes precedence.
    const watched: number[] = [];
    await page.route('**/api/v1/learning/lessons/l2/heartbeat', (route) => {
      watched.push(route.request().postDataJSON().deltaWatchedSeconds);
      return route.fulfill({ json: { data: {}, meta: {}, error: null } });
    });
    await page.locator('video').evaluate((el: HTMLVideoElement) => {
      let time = 0;
      Object.defineProperty(el, 'currentTime', { configurable: true, get: () => time });
      const at = (t: number) => { time = t; el.dispatchEvent(new Event('timeupdate')); };
      for (let t = 0; t <= 16; t++) at(t);
      at(500); // skipping ahead earns nothing
      el.dispatchEvent(new Event('pause'));
    });
    await expect.poll(() => watched).toEqual([15, 1]);
  });

  test('a refused lesson explains itself', async ({ page }) => {
    await open(page, '/student/learning/l1', { '/learning/lessons/l1': { status: 403, message: 'Active course enrolment is required.' } });
    await expect(page.getByRole('heading', { name: 'You don’t have access to this lesson' })).toBeVisible();
  });

  for (const width of [360, 768, 1280]) {
    test(`course pages fit ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await open(page, '/student/courses');
      for (const path of ['/student/courses', '/student/courses/c1', '/student/courses/c1/curriculum', '/student/courses/c1/materials', '/student/learning/l1']) {
        await page.goto(path);
        await page.waitForLoadState('networkidle');
        await expect(page.getByRole('status')).toHaveCount(0);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
      }
    });
  }
});

test.describe('assignments and submissions', () => {
  const past = '2020-01-10T12:00:00Z';
  const future = '2099-06-30T20:00:00Z';
  const evaluation = { publishedAt: '2020-02-01T12:00:00Z', marksObtained: 17, maximumMarks: 20, percentage: 85, feedback: 'Clear working.' };
  const attempt = (id: string, assignmentId: string, over: object = {}) => ({
    id, assignmentId, attemptNumber: 1, submissionStatus: 'SUBMITTED', submittedAt: '2020-01-09T12:00:00Z', updatedAt: '2020-01-09T12:00:00Z', isLate: false,
    writtenAnswer: 'My earlier answer', submissionComments: null, files: [], evaluations: [], revisionRequests: [], ...over,
  });
  const detail = (id: string, title: string, over: object = {}) => ({
    id, courseId: 'c1', title, description: 'About this work', instructions: `Instructions for ${title}`, startAt: '2019-12-01T12:00:00Z', dueAt: future, updatedAt: past,
    maximumMarks: 20, allowLateSubmission: false, allowResubmission: false, maximumAttempts: 1, resources: [], attempts: [] as ReturnType<typeof attempt>[], ...over,
  });
  const open1 = detail('a1', 'Cell essay', { resources: [{ id: 'ar1', resourceId: 'ref1', displayTitle: 'Marking guide' }] });
  const graded = detail('a2', 'Fractions sheet', { courseId: 'c2', dueAt: past, attempts: [attempt('s2', 'a2', { submissionStatus: 'EVALUATED', evaluations: [evaluation], files: [{ resourceId: 'f1', displayName: 'working.pdf', fileCategory: 'DOCUMENT', sequenceNumber: 1 }] })] });
  const missed = detail('a3', 'Lab report', { dueAt: past });
  const waiting = detail('a4', 'Poster', { attempts: [attempt('s4', 'a4', { evaluations: [{ ...evaluation, publishedAt: null, feedback: 'Not for students yet' }] })] });
  const all = [open1, graded, missed, waiting];
  const API: Record<string, Reply> = {
    '/users/me/profile': { data: { profile: { firstName: 'Test', lastName: 'Person', timezone: 'Asia/Kolkata' } } },
    '/students/me/assignments': { data: all.map(({ attempts, resources: _, ...a }) => ({ ...a, latestSubmission: attempts[0] ?? null })) },
    ...Object.fromEntries(all.map((a) => [`/students/me/assignments/${a.id}`, { data: a }])),
    '/courses/c1': { data: { courseName: 'Biology', subjectName: 'Life science' } },
    '/courses/c2': { data: { courseName: 'Algebra', subjectName: 'Mathematics' } },
    '/assignments/submissions/s2/status': { data: graded.attempts[0] },
    '/assignments/submissions/s4/status': { data: waiting.attempts[0] },
    '/resources/ref1': { data: { externalUrl: null, signedDownload: { downloadUrl: 'https://files.example.test/guide' } } },
    '/assignment-uploads/initiate': { data: { resource: { id: 'up1' }, upload: { uploadUrl: 'https://storage.example.test/up1', requiredHeaders: { 'Content-Type': 'application/pdf' } } } },
    '/assignment-uploads/complete': { data: { id: 'up1' } },
    '/assignments/a1/submissions': { data: attempt('d1', 'a1', { submissionStatus: 'IN_PROGRESS', submittedAt: null }) },
    '/assignments/submissions/d1/submit': { data: attempt('d1', 'a1', { submittedAt: '2026-12-11T09:30:00Z' }) },
  };
  const open = async (page: Page, path: string, override: Record<string, Reply> = {}) => {
    await mockApi(page, 'STUDENT', { ...API, ...override });
    await page.goto(path);
  };
  const titles = (page: Page) => page.getByRole('main').getByRole('listitem').getByRole('heading');
  const pdf = (name = 'essay.pdf') => ({ name, mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 test') });
  const storage = (page: Page, handle: (n: number) => Promise<number> | number) => {
    const seen: Record<string, string>[] = [];
    return page.route('https://storage.example.test/**', async (route) => {
      seen.push(route.request().headers());
      const status = await handle(seen.length);
      await route.fulfill({ status, headers: { 'access-control-allow-origin': '*' } }).catch(() => {});
    }).then(() => seen);
  };

  test('lists assignments with status and released marks, and filters, searches and sorts them', async ({ page }) => {
    await open(page, '/student/assignments');
    await expect(titles(page)).toHaveText(['Cell essay', 'Poster', 'Fractions sheet', 'Lab report']);
    const card = (title: string) => page.getByRole('main').getByRole('listitem').filter({ hasText: title });
    await expect(card('Cell essay')).toContainText('Not Submitted');
    await expect(card('Cell essay')).toContainText('Biology');
    await expect(card('Cell essay')).toContainText('Life science');
    await expect(card('Fractions sheet')).toContainText('17 / 20');
    await expect(card('Poster')).toContainText('Not released');
    await expect(card('Poster')).not.toContainText('17 / 20');
    await expect(card('Lab report')).toContainText('Overdue');
    await expect(card('Poster').getByRole('link', { name: 'Submit Poster' })).toHaveCount(0);

    for (const [filter, expected] of [
      ['Pending (2)', ['Cell essay', 'Lab report']], ['Submitted (1)', ['Poster']], ['Evaluated (1)', ['Fractions sheet']], ['Overdue (1)', ['Lab report']],
    ] as const) {
      await page.getByRole('button', { name: filter }).click();
      await expect(titles(page)).toHaveText([...expected]);
    }
    await page.getByRole('button', { name: 'All Assignments (4)' }).click();

    for (const [term, expected] of [['poster', 'Poster'], ['algebra', 'Fractions sheet'], ['mathema', 'Fractions sheet']]) {
      await page.getByLabel('Search assignments').fill(term);
      await expect(titles(page)).toHaveText([expected]);
    }
    await page.getByLabel('Search assignments').fill('nothing like this');
    await expect(page.getByText('No assignments match')).toBeVisible();
    await page.getByRole('button', { name: 'Clear search and filter' }).click();
    await page.getByLabel('Sort by').selectOption('assigned');
    await expect(titles(page)).toHaveCount(4);
  });

  test('an empty list and a failing list are explained', async ({ page }) => {
    await open(page, '/student/assignments', { '/students/me/assignments': { data: [] } });
    await expect(page.getByText('No assignments yet')).toBeVisible();
    await page.unroute('**/api/v1/**');
    await open(page, '/student/assignments', { '/students/me/assignments': { status: 500 } });
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible({ timeout: 15_000 });
  });

  test('summarises the work, shows descriptions and offers Under Review only when something is', async ({ page }) => {
    await open(page, '/student/assignments');
    const summary = page.getByRole('region', { name: 'Assignment summary' });
    for (const text of ['4Total', '2Pending', '1Submitted', '1Evaluated', '1Overdue']) await expect(summary).toContainText(text);
    await expect(titles(page)).toHaveCount(4);
    await expect(page.getByRole('main').getByText('About this work')).toHaveCount(4);
    await expect(page.getByRole('button', { name: /Under Review/ })).toHaveCount(0);

    const reviewing = { ...waiting, attempts: undefined, resources: undefined, latestSubmission: { ...waiting.attempts[0], submissionStatus: 'UNDER_REVIEW' } };
    await page.unroute('**/api/v1/**');
    await open(page, '/student/assignments', { '/students/me/assignments': { data: [reviewing] } });
    await page.getByRole('button', { name: 'Under Review (1)' }).click();
    await expect(titles(page)).toHaveText(['Poster']);
  });

  test('details show instructions, the deadline in the profile time zone and attachments', async ({ page }) => {
    await page.context().route('https://files.example.test/**', (route) => route.fulfill({ contentType: 'text/plain', body: 'file' }));
    await open(page, '/student/assignments/a1');
    const main = page.getByRole('main');
    await expect(main.getByText('Instructions for Cell essay')).toBeVisible();
    await expect(main.getByText(/Jul 1, 2099.*1:30.*(GMT\+5:30|IST)/).first()).toBeVisible();
    await expect(main.getByText('1 of 1')).toBeVisible();
    await expect(main.getByRole('link', { name: 'Submit Assignment' })).toBeVisible();
    const popup = page.waitForEvent('popup');
    await main.getByRole('button', { name: 'Open Marking guide' }).click();
    await expect(await popup).toHaveURL('https://files.example.test/guide');
  });

  test('a closed assignment offers no submission', async ({ page }) => {
    await open(page, '/student/assignments/a3/submit');
    await expect(page.getByRole('alert').filter({ hasText: 'late submissions are not accepted' })).toBeVisible();
    await expect(page.getByLabel('Written answer')).toHaveCount(0);
  });

  test('a late submission is offered with a warning when allowed', async ({ page }) => {
    await open(page, '/student/assignments/a3/submit', { '/students/me/assignments/a3': { data: { ...missed, allowLateSubmission: true } } });
    await expect(page.getByText('Late submissions are accepted and marked late')).toBeVisible();
    await expect(page.getByLabel('Written answer')).toBeVisible();
  });

  for (const [status, words] of [[403, 'You don’t have access to this'], [404, 'is no longer available']] as const) {
    test(`a ${status} on an assignment or submission is explained`, async ({ page }) => {
      const refused = { status, message: 'Refused by the API' };
      await open(page, '/student/assignments/a1', { '/students/me/assignments/a1': refused, '/assignments/submissions/s2/status': refused });
      await expect(page.getByRole('heading', { name: new RegExp(words) })).toBeVisible();
      await expect(page.getByRole('link', { name: 'Back to assignments' })).toBeVisible();
      await page.goto('/student/submissions/s2');
      await expect(page.getByRole('heading', { name: new RegExp(words) })).toBeVisible();
      await expect(page.getByRole('link', { name: 'Back to submission history' })).toBeVisible();
    });
  }

  // EDU-ASSIGNMENT-UPLOAD-URL-FIX-001: the upload contract and its failure states (mocked API: UI behaviour only).
  const PREPARE = "We couldn't prepare your file for upload. Please try again.";
  const STORAGE = "Your file couldn't be uploaded. Please check your connection and try again.";
  const CONFIRM = "We couldn't confirm your file. Please try again.";
  const started = (over: object = {}) => ({ data: { resource: { id: 'up1' }, upload: { uploadUrl: 'https://storage.example.test/up1', method: 'PUT', requiredHeaders: { 'Content-Type': 'application/pdf' }, ...over } } });
  const failedAlert = (page: Page, text: string) => page.getByRole('alert').filter({ hasText: text });

  test('the upload request names the assignment and the file is PUT to the signed address with its headers', async ({ page }) => {
    let body: Record<string, unknown> = {};
    await open(page, '/student/assignments/a1/submit');
    await page.route('**/api/v1/assignment-uploads/initiate', async (route) => {
      body = route.request().postDataJSON();
      await route.fulfill({ json: { data: started().data, meta: {}, error: null } });
    });
    const seen = await storage(page, () => 200);
    await page.getByLabel('Files', { exact: true }).setInputFiles(pdf());
    await expect(page.getByText('Uploaded')).toBeVisible();
    expect(body).toMatchObject({ assignmentId: 'a1', fileName: 'essay.pdf', mimeType: 'application/pdf', resourceType: 'PDF' });
    expect(seen).toHaveLength(1);
    expect(seen[0]['content-type']).toBe('application/pdf');
    expect(seen[0].authorization).toBeUndefined(); // the signed address is the credential; no API token goes to storage
  });

  for (const [label, response] of [
    ['no upload address', started({ uploadUrl: undefined })],
    ['an address that is not a web address', started({ uploadUrl: '/api/v1/resources/upload/transfer?key=x' })],
    ['a missing resource', { data: { upload: started().data.upload } }],
    ['a wrong method', started({ method: 'POST' })],
    ['malformed headers', started({ requiredHeaders: ['x'] })],
    ['an empty reply', { data: null }],
  ] as const) {
    test(`a response with ${label} says the file could not be prepared and sends nothing to storage`, async ({ page }) => {
      await open(page, '/student/assignments/a1/submit', { '/assignment-uploads/initiate': response });
      const seen = await storage(page, () => 200);
      await page.getByLabel('Files', { exact: true }).setInputFiles(pdf());
      await expect(failedAlert(page, PREPARE)).toBeVisible();
      await expect(page.getByText('Uploaded', { exact: true })).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Review and submit' })).toBeDisabled();
      expect(seen).toHaveLength(0);
    });
  }

  test('the API refusing the upload request gives the same plain message', async ({ page }) => {
    await open(page, '/student/assignments/a1/submit', { '/assignment-uploads/initiate': { status: 503, message: 'Boom at storage.supabase.co' } });
    await page.getByLabel('Files', { exact: true }).setInputFiles(pdf());
    await expect(failedAlert(page, PREPARE)).toBeVisible();
    await expect(page.locator('body')).not.toContainText(/supabase|Boom/);
  });

  test('an expired or refused storage address says the file was not uploaded; retry asks for a new address', async ({ page }) => {
    let initiated = 0;
    await open(page, '/student/assignments/a1/submit');
    await page.route('**/api/v1/assignment-uploads/initiate', async (route) => {
      initiated += 1;
      await route.fulfill({ json: { data: started({ uploadUrl: `https://storage.example.test/up${initiated}` }).data, meta: {}, error: null } });
    });
    await storage(page, (n) => (n === 1 ? 403 : 200));
    await page.getByLabel('Files', { exact: true }).setInputFiles(pdf());
    await expect(failedAlert(page, STORAGE)).toBeVisible();
    await expect(page.getByText('Uploaded', { exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: 'Retry essay.pdf' }).click();
    await expect(page.getByText('Uploaded')).toBeVisible();
    expect(initiated).toBe(2);
  });

  test('a network failure during the upload is reported as an upload failure, not success', async ({ page }) => {
    await open(page, '/student/assignments/a1/submit');
    await page.route('https://storage.example.test/**', (route) => route.abort('connectionreset'));
    await page.getByLabel('Files', { exact: true }).setInputFiles(pdf());
    await expect(failedAlert(page, STORAGE)).toBeVisible();
    await expect(page.getByText('Uploaded', { exact: true })).toHaveCount(0);
  });

  test('a file is reported as uploaded only after the API verified it; a not-yet-visible file is retried once', async ({ page }) => {
    let completes = 0;
    await open(page, '/student/assignments/a1/submit');
    await storage(page, () => 200);
    await page.route('**/api/v1/assignment-uploads/complete', async (route) => {
      completes += 1;
      if (completes === 1) return route.fulfill({ status: 409, json: { data: null, error: { code: 'CONFLICT', message: 'not yet' } } });
      await route.fulfill({ json: { data: { resource: { id: 'up1' } }, meta: {}, error: null } });
    });
    await page.getByLabel('Files', { exact: true }).setInputFiles(pdf());
    await expect(page.getByText('Uploaded')).toBeVisible({ timeout: 10_000 });
    expect(completes).toBe(2);
  });

  test('a file the API refuses to verify is never shown as uploaded', async ({ page }) => {
    await open(page, '/student/assignments/a1/submit', { '/assignment-uploads/complete': { status: 400, message: 'The file contents do not match its type.' } });
    await storage(page, () => 200);
    await page.getByLabel('Files', { exact: true }).setInputFiles(pdf());
    await expect(failedAlert(page, CONFIRM)).toBeVisible();
    await expect(page.getByText('Uploaded', { exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Review and submit' })).toBeDisabled();
  });

  test('double-clicking Retry starts one upload only', async ({ page }) => {
    let initiated = 0;
    await open(page, '/student/assignments/a1/submit');
    await page.route('**/api/v1/assignment-uploads/initiate', async (route) => {
      initiated += 1;
      await route.fulfill({ json: { data: started().data, meta: {}, error: null } });
    });
    await storage(page, (n) => (n === 1 ? 500 : 200));
    await page.getByLabel('Files', { exact: true }).setInputFiles(pdf());
    await expect(failedAlert(page, STORAGE)).toBeVisible();
    await page.getByRole('button', { name: 'Retry essay.pdf' }).dblclick();
    await expect(page.getByText('Uploaded')).toBeVisible();
    expect(initiated).toBe(2);
  });

  test('leaving the page cancels an upload that is still being sent', async ({ page }) => {
    let reached = false;
    await open(page, '/student/assignments/a1/submit');
    await page.route('https://storage.example.test/**', async (route) => {
      reached = true;
      await new Promise((r) => setTimeout(r, 4_000));
      await route.fulfill({ status: 200 }).catch(() => {});
    });
    await page.getByLabel('Files', { exact: true }).setInputFiles(pdf());
    await expect.poll(() => reached).toBe(true);
    await page.goto('/student/assignments');
    await expect(page.getByRole('main')).toBeVisible();
    // No stray failure message appears on the page we moved to.
    await page.waitForTimeout(500);
    await expect(page.getByRole('alert').filter({ hasText: /upload/i })).toHaveCount(0);
  });

  test('refuses files of the wrong type before any upload', async ({ page }) => {
    const calls: string[] = [];
    page.on('request', (r) => r.url().includes('/assignment-uploads/') && calls.push(r.url()));
    await open(page, '/student/assignments/a1/submit');
    await page.getByLabel('Files', { exact: true }).setInputFiles([
      { name: 'run.exe', mimeType: 'application/x-msdownload', buffer: Buffer.from('MZ') },
      { name: 'archive.zip', mimeType: 'application/pdf', buffer: Buffer.from('PK') },
      { name: 'fake.pdf', mimeType: 'text/html', buffer: Buffer.from('<p>') },
    ]);
    const errors = page.getByRole('alert').filter({ hasText: 'run.exe' });
    await expect(errors).toContainText('not accepted');
    await expect(errors).toContainText('do not match its extension');
    await expect(page.getByRole('button', { name: 'Review and submit' })).toBeDisabled();
    expect(calls).toEqual([]);
  });

  test('upload shows progress, can be cancelled, retried and removed', async ({ page }) => {
    let release = () => {};
    const held = new Promise<void>((resolve) => { release = resolve; });
    await open(page, '/student/assignments/a1/submit');
    await storage(page, async (n) => { if (n === 1) await held; return n === 2 ? 500 : 200; });
    const input = page.getByLabel('Files', { exact: true });

    await input.setInputFiles(pdf());
    await expect(page.getByRole('progressbar', { name: 'Uploading essay.pdf' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Review and submit' })).toBeDisabled();
    await page.getByRole('button', { name: 'Cancel essay.pdf' }).click();
    release();
    await expect(page.getByRole('list', { name: 'Selected files' }).getByRole('listitem')).toHaveCount(0);

    await input.setInputFiles(pdf());
    await expect(page.getByRole('alert').filter({ hasText: "Your file couldn't be uploaded. Please check your connection and try again." })).toBeVisible();
    await page.getByRole('button', { name: 'Retry essay.pdf' }).click();
    await expect(page.getByText('Uploaded')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Review and submit' })).toBeEnabled();
    await page.getByRole('button', { name: 'Remove essay.pdf' }).click();
    await expect(page.getByRole('list', { name: 'Selected files' }).getByRole('listitem')).toHaveCount(0);
  });

  test('confirms before submitting and reports success only after the API does', async ({ page }) => {
    const posts: { path: string; body: unknown }[] = [];
    page.on('request', (r) => r.method() === 'POST' && posts.push({ path: new URL(r.url()).pathname.replace('/api/v1', ''), body: r.postDataJSON() }));
    await open(page, '/student/assignments/a1/submit', { '/assignments/submissions/d1/submit': { ...API['/assignments/submissions/d1/submit'], delay: 1500 } });
    const seen = await storage(page, () => 200);
    await page.getByLabel('Written answer').fill('Cells divide by mitosis.');
    await page.getByLabel('Files', { exact: true }).setInputFiles(pdf());
    await expect(page.getByText('Uploaded')).toBeVisible();
    await page.getByRole('button', { name: 'Review and submit' }).click();

    const main = page.getByRole('main');
    await expect(main.getByText('Cell essay (attempt 1)')).toBeVisible();
    await expect(main.getByText('essay.pdf')).toBeVisible();
    await expect(main.getByText('Cells divide by mitosis.')).toBeVisible();
    expect(posts.filter((p) => p.path.startsWith('/assignments/'))).toEqual([]);

    await main.getByRole('button', { name: 'Confirm submission' }).dblclick();
    await expect(main.getByRole('button', { name: 'Confirm submission' })).toBeDisabled();
    await expect(page.getByText('Submission received')).toHaveCount(0);
    await expect(page.getByText('Submission received')).toBeVisible();
    await expect(main.getByText('d1', { exact: true })).toBeVisible();
    await expect(main.getByText(/Dec 11, 2026.*3:00/)).toBeVisible();

    expect(posts.filter((p) => p.path === '/assignments/submissions/d1/submit')).toHaveLength(1);
    expect(posts.find((p) => p.path === '/assignments/a1/submissions')!.body).toEqual({
      writtenAnswer: 'Cells divide by mitosis.', submissionComments: '', files: [{ resourceId: 'up1', fileCategory: 'DOCUMENT', displayName: 'essay.pdf', sequenceNumber: 1 }],
    });
    expect(posts.find((p) => p.path === '/assignment-uploads/complete')!.body).toEqual({ resourceId: 'up1' });
    expect(seen[0].authorization).toBeUndefined();
  });

  test('a failed submission says so and keeps the work', async ({ page }) => {
    await open(page, '/student/assignments/a1/submit', { '/assignments/submissions/d1/submit': { status: 400, message: 'The deadline has passed' } });
    await page.getByLabel('Written answer').fill('Keep me');
    await page.getByRole('button', { name: 'Save draft' }).click();
    await expect(page.getByText('Draft saved. It has not been submitted.')).toBeVisible();
    await page.getByRole('button', { name: 'Review and submit' }).click();
    await page.getByRole('button', { name: 'Confirm submission' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Not submitted. The deadline has passed' })).toBeVisible();
    await expect(page.getByText('Submission received')).toHaveCount(0);
    await page.getByRole('button', { name: 'Back to editing' }).click();
    await expect(page.getByLabel('Written answer')).toHaveValue('Keep me');
  });

  test('history lists submitted attempts and shows marks only once released', async ({ page }) => {
    await open(page, '/student/submissions');
    const rows = page.getByRole('main').getByRole('listitem');
    await expect(rows).toHaveCount(2);
    await expect(rows.filter({ hasText: 'Fractions sheet' })).toContainText('Marks 17 / 20');
    await expect(rows.filter({ hasText: 'Poster' })).toContainText('Marks not released');
    await expect(page.getByRole('banner').getByRole('heading', { level: 1 })).toHaveText('Assignments');

    await page.getByRole('link', { name: /Fractions sheet/ }).click();
    const main = page.getByRole('main');
    await expect(main.getByText('My earlier answer')).toBeVisible();
    await expect(main.getByText('working.pdf')).toBeVisible();
    await expect(main.getByText('Clear working.')).toBeVisible();
    await expect(main.getByText('85%')).toBeVisible();
    await expect(main.getByRole('textbox')).toHaveCount(0);
    await expect(main.getByRole('link', { name: 'Submit again' })).toHaveCount(0);

    await page.goto('/student/submissions/s4');
    await expect(main.getByText('Awaiting evaluation')).toBeVisible();
    await expect(page.getByText('Not for students yet')).toHaveCount(0);
  });

  test('a revision request is shown and allows another attempt', async ({ page }) => {
    const returned = attempt('s5', 'a1', { submissionStatus: 'RETURNED_FOR_REVISION', revisionRequests: [{ id: 'r1', revisionInstructions: 'Add a diagram.', requestedAt: past }] });
    await open(page, '/student/assignments/a1/submit', { '/students/me/assignments/a1': { data: { ...open1, maximumAttempts: 2, attempts: [returned] } } });
    await expect(page.getByText('Add a diagram.')).toBeVisible();
    await expect(page.getByText('Attempt 2 of 2')).toBeVisible();
    await expect(page.getByLabel('Written answer')).toBeVisible();
  });

  for (const width of [360, 768, 1280]) {
    test(`assignment pages fit ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await open(page, '/student/assignments');
      for (const path of ['/student/assignments', '/student/assignments/a1', '/student/assignments/a1/submit', '/student/submissions', '/student/submissions/s2']) {
        await page.goto(path);
        await page.waitForLoadState('networkidle');
        await expect(page.getByRole('status')).toHaveCount(0);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
      }
    });
  }
});

test.describe('examinations', () => {
  const at = (ms: number) => new Date(Date.now() + ms).toISOString();
  const instructions = () => ({ examinationId: 'e1', title: 'Biology mid-term', description: 'Answer every question.', durationMinutes: 30, totalMarks: 20, passingMarks: 9, startAt: at(-3.6e6), endAt: at(7.2e6), status: 'PUBLISHED' });
  const listed = (over: object = {}) => ({
    ...instructions(), id: 'e1', courseId: 'c1', subjectId: null,
    attemptLimit: 2, questionCount: 10, maxNegativeMarks: 0.5, attempts: [], ...over,
  });
  const sat = (over: object = {}) => ({
    id: 'at1', attemptNumber: 1, attemptStatus: 'SUBMITTED', resultStatus: 'PENDING', startedAt: at(-60e3), submittedAt: at(-30e3),
    serverDeadlineAt: at(1.5e6), totalMarks: 20, marksObtained: null as number | null, ...over,
  });
  const LIST = [
    listed(),
    listed({ id: 'e2', title: 'Algebra quiz', courseId: 'c2', startAt: at(86.4e6), endAt: at(90e6) }),
    listed({ id: 'e3', title: 'Old test', startAt: at(-172.8e6), endAt: at(-86.4e6) }),
  ];
  const options = (...text: string[]) => text.map((optionText, i) => ({ optionText, sequenceNumber: i + 1 }));
  const aq = (n: number, type: string, questionText: string, questionData: object = {}, opts: object[] = []) => ({
    id: `aq${n}`, questionId: `q${n}`, marks: 2, negativeMarks: n === 1 ? 0.5 : 0, sequenceNumber: n,
    questionSnapshot: { questionType: type, questionText, questionData, options: opts },
  });
  const QUESTIONS = [
    aq(1, 'MCQ_SINGLE', 'Which organelle makes energy?', {}, options('Nucleus', 'Mitochondrion', 'Ribosome')),
    aq(2, 'MCQ_MULTIPLE', 'Select the prime numbers.', {}, options('2', '4', '7')),
    aq(3, 'TRUE_FALSE', 'Water boils at 100 C at sea level.'),
    aq(4, 'NUMERICAL', 'What is 6 x 7?'),
    aq(5, 'FILL_BLANK', 'Cells divide by ____.'),
    aq(6, 'SHORT_ANSWER', 'Define osmosis.'),
    aq(7, 'LONG_ANSWER', 'Explain photosynthesis.'),
    aq(8, 'MATCH_FOLLOWING', 'Match symbol to element.', { leftItems: ['H', 'O'], rightItems: ['Hydrogen', 'Oxygen'] }),
    aq(9, 'ORDERING', 'Order the steps.', { items: ['third', 'first', 'second'] }),
    aq(10, 'IMAGE_BASED', 'Describe the diagram.'),
  ];

  /** A stand-in for the examination API: it owns the clock, the deadline, the answers and the closing of the attempt. */
  async function server(page: Page, o: { deadlineMs?: number; skewMs?: number; failing?: 'abort' | 500 | null; result?: 'released' | 'withheld' | 'pending' | 'refused'; extra?: Record<string, Reply> } = {}) {
    const s = {
      status: 'IN_PROGRESS', skew: o.skewMs ?? 0, deadline: Date.now() + (o.skewMs ?? 0) + (o.deadlineMs ?? 25 * 60e3),
      answers: {} as Record<string, Record<string, unknown>>, saves: [] as { question: string; body: { answerData: object; markedForReview: boolean } }[],
      submits: 0, starts: 0, failing: o.failing ?? null, submitDelay: 0, submitStatus: 200,
    };
    const serverNow = () => Date.now() + s.skew;
    const view = () => ({
      id: 'at1', examinationId: 'e1', attemptNumber: 1, attemptStatus: s.status, startedAt: at(-60e3), submittedAt: s.status === 'IN_PROGRESS' ? null : new Date().toISOString(),
      serverDeadlineAt: new Date(s.deadline).toISOString(), totalMarks: 20, marksObtained: 0, resultStatus: 'PENDING', result: null,
      questions: QUESTIONS.map((q) => ({ ...q, answer: s.answers[q.questionId] ? { answerData: s.answers[q.questionId], awardedMarks: null, isCorrect: null } : null })),
    });
    const send = (route: import('@playwright/test').Route, status: number, data: unknown) => route.fulfill({
      status, headers: { date: new Date(serverNow()).toUTCString() },
      json: status < 400 ? { data, meta: {}, error: null } : { data: null, error: { code: 'X', message: data } },
    });
    await mockApi(page, 'STUDENT', {
      '/students/me/examinations': { data: LIST }, '/examinations/e1/instructions': { data: instructions() },
      '/courses/c1': { data: { courseName: 'Biology', subjectName: 'Life science' } }, '/courses/c2': { data: { courseName: 'Algebra', subjectName: 'Mathematics' } },
      '/analytics/students/me/examinations': { data: { attemptedCount: 0, averageScorePercentage: null, highestScorePercentage: null, lowestScorePercentage: null, passPercentage: null } },
      ...o.extra,
    });
    await page.route('**/api/v1/examinations/e1/start', (route) => { s.starts++; return send(route, 201, view()); });
    await page.route('**/api/v1/examination-attempts/at1**', async (route) => {
      const url = new URL(route.request().url()).pathname.replace('/api/v1/examination-attempts/at1', '');
      const method = route.request().method();
      if (s.status === 'IN_PROGRESS' && serverNow() > s.deadline) s.status = 'AUTO_SUBMITTED';
      if (url === '' ) return send(route, 200, view());
      if (url === '/result') {
        if (o.result === 'refused') return send(route, 403, 'You do not have access to this examination result.');
        if (o.result !== 'released' && o.result !== 'withheld') return send(route, 403, 'Examination results have not been published yet.');
        const open = o.result === 'released';
        const questions = view().questions.map((q, i) => ({
          ...q,
          questionSnapshot: open && i === 0 ? { ...q.questionSnapshot, questionData: { correctOptionSequence: 2 }, explanation: 'Mitochondria release energy.' } : q.questionSnapshot,
          answer: {
            answerData: i === 0 ? { selectedOptionSequence: 2 } : {},
            awardedMarks: !open ? null : i === 0 ? 2 : i === 1 ? -0.5 : i === 5 ? 1 : null,
            isCorrect: !open ? null : i === 0 ? true : i === 1 ? false : null,
          },
        }));
        return send(route, 200, { ...view(), answersReleased: open, answersReleaseAt: at(7.2e6), submittedAt: at(-30e3), attemptStatus: 'EVALUATED', resultStatus: 'PUBLISHED', marksObtained: 11.5, questions, result: { marksObtained: 11.5, totalMarks: 20, percentage: 57.5, passStatus: 'PASS', publishedAt: at(-3600e3) } });
      }
      if (url === '/submit' && method === 'POST') {
        s.submits++;
        if (s.submitDelay) await new Promise((r) => setTimeout(r, s.submitDelay));
        if (s.status !== 'IN_PROGRESS') return send(route, 409, 'Attempt has already been submitted.');
        if (s.submitStatus !== 200) return send(route, s.submitStatus, 'The server could not submit.');
        s.status = 'SUBMITTED';
        return send(route, 201, view());
      }
      const save = url.match(/^\/answers\/(q\d+)$/);
      if (save && method === 'PUT') {
        if (s.failing === 'abort') return route.abort('failed');
        if (s.failing === 500) return send(route, 500, 'boom');
        if (s.status !== 'IN_PROGRESS') return send(route, 409, 'Server examination deadline expired; attempt has been automatically submitted.');
        const body = route.request().postDataJSON();
        s.saves.push({ question: save[1], body });
        s.answers[save[1]] = { ...body.answerData, markedForReview: body.markedForReview };
        return send(route, 200, {});
      }
      return send(route, 404, 'Not found');
    });
    return s;
  }
  const player = '/student/examinations/e1/attempt?attempt=at1';
  const nav = (page: Page) => page.getByRole('navigation', { name: 'Question navigation' });
  const status = (page: Page) => page.getByRole('status').filter({ hasText: /saved|Saving|offline|Time is up|Not saved/i });

  test('lists examinations with availability, schedule, marks and filters', async ({ page }) => {
    await server(page);
    await page.goto('/student/examinations');
    const titles = page.getByRole('main').getByRole('listitem').getByRole('heading');
    await expect(titles).toHaveText(['Biology mid-term', 'Algebra quiz', 'Old test']);
    const card = (t: string) => page.getByRole('main').getByRole('listitem').filter({ hasText: t });
    await expect(card('Biology mid-term')).toContainText('Available Now');
    await expect(card('Biology mid-term')).toContainText('Life science');
    await expect(card('Biology mid-term')).toContainText('30 minutes');
    await expect(card('Biology mid-term')).toContainText('Maximum marks20');
    await expect(card('Biology mid-term')).toContainText('Passing marks9');
    await expect(card('Algebra quiz')).toContainText('Upcoming');
    await expect(card('Old test')).toContainText('Closed');
    for (const [name, expected] of [['Upcoming (1)', 'Algebra quiz'], ['Available Now (1)', 'Biology mid-term'], ['Closed (1)', 'Old test']]) {
      await page.getByRole('button', { name }).click();
      await expect(titles).toHaveText([expected]);
    }
    for (const name of ['In Progress (0)', 'Completed (0)', 'Results Available (0)']) await expect(page.getByRole('button', { name })).toBeVisible();
  });

  test('shows where the student stands on each examination', async ({ page }) => {
    const mine = [
      listed({ attempts: [sat({ attemptStatus: 'IN_PROGRESS', submittedAt: null })] }),
      listed({ id: 'e2', title: 'Algebra quiz', attemptLimit: 1, attempts: [sat({ id: 'at2', resultStatus: 'PUBLISHED', marksObtained: 14 })] }),
    ];
    await server(page, { extra: { '/students/me/examinations': { data: mine } } });
    await page.goto('/student/examinations');
    const card = (t: string) => page.getByRole('main').getByRole('listitem').filter({ hasText: t });
    await expect(card('Biology mid-term')).toContainText('In Progress');
    await expect(card('Biology mid-term')).toContainText('Attempts used1 of 2');
    await expect(card('Biology mid-term').getByRole('link', { name: 'Resume Biology mid-term' })).toHaveAttribute('href', '/student/examinations/e1/attempt?attempt=at1');
    await expect(card('Algebra quiz')).toContainText('Completed');
    await expect(card('Algebra quiz').getByRole('link', { name: /^Open/ })).toHaveCount(0);
    await expect(card('Algebra quiz').getByRole('link', { name: 'View result of Algebra quiz' })).toHaveAttribute('href', '/student/examinations/results/at2');
    for (const [name, expected] of [['In Progress (1)', 'Biology mid-term'], ['Results Available (1)', 'Algebra quiz'], ['Completed (1)', 'Algebra quiz']]) {
      await page.getByRole('button', { name }).click();
      await expect(page.getByRole('main').getByRole('listitem').getByRole('heading')).toHaveText([expected]);
    }

    await page.goto('/student/examinations/results');
    const row = (t: string) => page.getByRole('main').getByRole('row').filter({ hasText: t });
    await expect(row('Algebra quiz')).toContainText('14 / 20');
    await expect(row('Algebra quiz').getByRole('link')).toHaveAttribute('href', '/student/examinations/results/at2');
    await expect(row('Biology mid-term')).toContainText('In progress');
    await expect(row('Biology mid-term').getByRole('link')).toHaveCount(0);
  });

  test('a released score without released answers shows no marking or key', async ({ page }) => {
    await server(page, { result: 'withheld' });
    await page.goto('/student/examinations/results/at1');
    const main = page.getByRole('main');
    await expect(main.getByText('11.5 / 20')).toBeVisible();
    await expect(main.getByRole('note')).toContainText('released after the examination closes');
    await expect(main.getByText('Mitochondrion')).toBeVisible(); // the student's own answer
    await expect(main.getByText(/Correct answer:|Explanation:/)).toHaveCount(0);
    await expect(main.getByText(/^(Correct|Incorrect|Awarded)$/)).toHaveCount(0);
  });

  test('the question list can show only unanswered or marked questions', async ({ page }) => {
    await server(page);
    await page.goto(player);
    const main = page.getByRole('main');
    await main.getByRole('radio', { name: 'Mitochondrion' }).check();
    await main.getByRole('checkbox', { name: 'Mark for review' }).check();
    await expect(page.getByRole('progressbar', { name: 'Questions answered' })).toHaveAttribute('aria-valuenow', '1');
    await nav(page).getByRole('button', { name: 'Unanswered' }).click();
    await expect(nav(page).getByRole('listitem')).toHaveCount(9);
    await nav(page).getByRole('button', { name: 'Marked' }).click();
    await expect(nav(page).getByRole('listitem')).toHaveCount(1);
    await nav(page).getByRole('button', { name: 'All' }).click();
    await expect(nav(page).getByRole('listitem')).toHaveCount(10);
  });

  test('an empty list and a failing list are explained', async ({ page }) => {
    await server(page, { extra: { '/students/me/examinations': { data: [] } } });
    await page.goto('/student/examinations');
    await expect(page.getByText('No examinations available')).toBeVisible();
    await page.unroute('**/api/v1/**');
    await server(page, { extra: { '/students/me/examinations': { status: 500 } } });
    await page.goto('/student/examinations');
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible({ timeout: 15_000 });
  });

  test('details show the schedule, marks, questions, negative marking and attempts', async ({ page }) => {
    await server(page);
    await page.goto('/student/examinations/e1');
    const main = page.getByRole('main');
    await expect(main.getByText('Total questions')).toBeVisible();
    for (const text of ['10', 'Some questions lose up to 0.5 mark(s) for a wrong answer', 'Attempts allowed', 'Biology', 'Answer every question.']) await expect(main.getByText(text).first()).toBeVisible();
    await expect(main.getByRole('link', { name: 'Read instructions' })).toBeVisible();
  });

  test('an examination that has not opened or has closed offers no start', async ({ page }) => {
    await server(page, { extra: { '/examinations/e1/instructions': { data: { ...instructions(), startAt: at(86.4e6), endAt: at(90e6) } } } });
    await page.goto('/student/examinations/e1/instructions');
    await expect(page.getByText(/This examination opens/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Start Examination' })).toHaveCount(0);
    await page.unroute('**/api/v1/**');
    await server(page, { extra: { '/examinations/e1/instructions': { data: { ...instructions(), startAt: at(-172.8e6), endAt: at(-86.4e6) } } } });
    await page.goto('/student/examinations/e1/instructions');
    await expect(page.getByText('This examination is closed.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Start Examination' })).toHaveCount(0);
  });

  for (const [code, heading] of [[403, 'You don’t have access to this examination'], [404, 'This examination is no longer available']] as const) {
    test(`a ${code} on an examination is explained`, async ({ page }) => {
      await server(page, { extra: { '/examinations/e1/instructions': { status: code, message: 'Refused by the API' } } });
      for (const path of ['/student/examinations/e1', '/student/examinations/e1/instructions']) {
        await page.goto(path);
        await expect(page.getByRole('heading', { name: heading })).toBeVisible();
        await expect(page.getByRole('link', { name: 'Back to examinations' })).toBeVisible();
      }
    });
  }

  test('instructions must be acknowledged, and only Start creates an attempt', async ({ page }) => {
    const s = await server(page);
    await page.goto('/student/examinations/e1/instructions');
    const start = page.getByRole('button', { name: 'Start Examination' });
    await expect(page.getByText('30 minutes from the moment you start.')).toBeVisible();
    await expect(page.getByText('2 attempt(s) allowed')).toBeVisible();
    await expect(start).toBeDisabled();
    await page.getByRole('checkbox').check();
    expect(s.starts).toBe(0); // acknowledging is not starting
    await start.click();
    await expect(page).toHaveURL(/\/student\/examinations\/e1\/attempt\?attempt=at1$/);
    expect(s.starts).toBe(1);
  });

  test('a refused start says why and stays on the instructions', async ({ page }) => {
    await server(page);
    await page.route('**/api/v1/examinations/e1/start', (route) => route.fulfill({ status: 400, json: { data: null, error: { code: 'X', message: 'Maximum examination attempts reached.' } } }));
    await page.goto('/student/examinations/e1/instructions');
    await page.getByRole('checkbox').check();
    await page.getByRole('button', { name: 'Start Examination' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Maximum examination attempts reached.' })).toBeVisible();
    await expect(page).toHaveURL(/instructions$/);
  });

  test('the player is distraction free and shows every supported question type', async ({ page }) => {
    await server(page);
    await page.goto(player);
    await expect(page.getByRole('heading', { level: 1, name: 'Biology mid-term' })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Student navigation' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Account menu' })).toHaveCount(0);
    await expect(page.getByText('0 of 10 answered')).toBeVisible();
    const main = page.getByRole('main');
    await expect(main.getByText('Which organelle makes energy?')).toBeVisible();
    await expect(main.getByText('2 marks · −0.5 for a wrong answer')).toBeVisible();
    await expect(main.getByRole('radio')).toHaveCount(3);
    const next = main.getByRole('button', { name: /Next/ });
    for (const [text, selector] of [
      ['Select the prime numbers.', () => main.getByRole('checkbox')], ['Water boils', () => main.getByRole('radio')], ['6 x 7', () => main.getByRole('textbox')],
      ['Cells divide', () => main.getByRole('textbox')], ['Define osmosis', () => main.getByRole('textbox')], ['Explain photosynthesis', () => main.getByRole('textbox')],
      ['Match symbol', () => main.getByRole('combobox')], ['Order the steps', () => main.getByRole('listitem')],
    ] as const) {
      await next.click();
      await expect(main.getByText(text)).toBeVisible();
      await expect(selector().first()).toBeVisible();
    }
    await next.click();
    await expect(main.getByText('cannot be answered in this version')).toBeVisible();
    // Nothing that looks like an answer key reaches the screen.
    await expect(page.getByText(/correct answer|explanation|rubric/i)).toHaveCount(0);
  });

  test('answers are saved as given, in the form the API reads, and emptied ones are sent as empty', async ({ page }) => {
    const s = await server(page);
    await page.goto(player);
    const main = page.getByRole('main');
    await main.getByRole('radio', { name: 'Mitochondrion' }).check();
    await expect(status(page)).toContainText('All answers saved');
    await main.getByRole('button', { name: /Next/ }).click();
    await main.getByRole('checkbox', { name: '2' }).check();
    await main.getByRole('checkbox', { name: '7' }).check();
    await expect.poll(() => s.answers.q2?.selectedOptionSequences).toEqual([1, 3]);
    await main.getByRole('checkbox', { name: '2' }).uncheck();
    await main.getByRole('checkbox', { name: '7' }).uncheck();
    await expect.poll(() => s.saves.at(-1)?.body.answerData).toEqual({}); // never []
    await main.getByRole('button', { name: /Next/ }).click();
    await main.getByRole('radio', { name: 'False' }).check();
    await main.getByRole('button', { name: /Next/ }).click();
    await main.getByRole('textbox').fill('42');
    await main.getByRole('button', { name: /Next/ }).click();
    await main.getByRole('textbox').fill('mitosis');
    await main.getByRole('button', { name: /Next/ }).click();
    await main.getByRole('button', { name: /Next/ }).click();
    await main.getByRole('button', { name: /Next/ }).click();
    await main.getByRole('combobox').first().selectOption('Hydrogen');
    await main.getByRole('combobox').nth(1).selectOption('Oxygen');
    await main.getByRole('button', { name: /Next/ }).click();
    await main.getByRole('button', { name: 'Move first up' }).click();
    await expect.poll(() => [s.answers.q1, s.answers.q3, s.answers.q4, s.answers.q5, s.answers.q8, s.answers.q9]).toEqual([
      { selectedOptionSequence: 2, markedForReview: false }, { selectedAnswer: false, markedForReview: false }, { numericValue: 42, markedForReview: false },
      { textAnswer: 'mitosis', markedForReview: false }, { pairs: [{ left: 'H', right: 'Hydrogen' }, { left: 'O', right: 'Oxygen' }], markedForReview: false },
      { orderedItems: ['first', 'third', 'second'], markedForReview: false },
    ]);
    await expect(page.getByText('6 of 10 answered')).toBeVisible();
    await expect(nav(page).getByRole('button', { name: 'Question 1, answered' })).toBeVisible();
    await expect(nav(page).getByRole('button', { name: 'Question 2, not answered' })).toBeVisible();
  });

  test('a number that is not a number is not saved', async ({ page }) => {
    const s = await server(page);
    await page.goto(player);
    await nav(page).getByRole('button', { name: /Question 4/ }).click();
    await page.getByRole('main').getByRole('textbox').fill('4x');
    await expect(page.getByRole('alert').filter({ hasText: 'Enter a number' })).toBeVisible();
    await expect.poll(() => s.saves.at(-1)?.body.answerData).toEqual({});
  });

  test('marking for review is saved and shown', async ({ page }) => {
    const s = await server(page);
    await page.goto(player);
    await page.getByRole('main').getByRole('checkbox', { name: 'Mark for review' }).check();
    await expect.poll(() => s.answers.q1).toEqual({ markedForReview: true });
    await expect(nav(page).getByRole('button', { name: 'Question 1, not answered, marked for review' })).toBeVisible();
  });

  test('a reload restores the answers and carries on with the same time left', async ({ page }) => {
    const s = await server(page, { deadlineMs: 20 * 60e3 + 5000 });
    await page.goto(player);
    await page.getByRole('main').getByRole('radio', { name: 'Mitochondrion' }).check();
    await page.getByRole('main').getByRole('checkbox', { name: 'Mark for review' }).check();
    await expect.poll(() => s.answers.q1).toEqual({ selectedOptionSequence: 2, markedForReview: true });
    const before = await page.getByRole('timer').getAttribute('aria-label');
    await page.reload();
    await expect(page.getByRole('main').getByRole('radio', { name: 'Mitochondrion' })).toBeChecked();
    await expect(page.getByRole('main').getByRole('checkbox', { name: 'Mark for review' })).toBeChecked();
    await expect(page.getByText('1 of 10 answered')).toBeVisible();
    // Time did not restart: the deadline is the server's, so the clock cannot have gone up.
    expect((await page.getByRole('timer').textContent())?.trim()).toMatch(/^(20:0\d|19:\d\d)$/);
    expect(before).toContain('minutes');
    expect(s.starts).toBe(0);
  });

  test('the countdown uses the server clock, not the device clock', async ({ page }) => {
    // The server is 10 minutes ahead of this device; the deadline is 25 minutes of server time away.
    await server(page, { skewMs: 600_000, deadlineMs: 25 * 60e3 });
    await page.goto(player);
    await page.getByRole('main').getByRole('radio', { name: 'Mitochondrion' }).check(); // a response carrying the server's Date
    await expect.poll(async () => ((await page.getByRole('timer').textContent()) ?? '').trim()).toMatch(/^(25:00|24:5\d)$/);
  });

  test('the device clock being wrong does not submit anything; at zero the server decides', async ({ page }) => {
    const s = await server(page, { deadlineMs: 3000 });
    await page.goto(player);
    await page.getByRole('main').getByRole('radio', { name: 'Mitochondrion' }).check();
    await expect(page.getByRole('heading', { name: 'Time ran out. Your answers were submitted.' })).toBeVisible({ timeout: 15_000 });
    expect(s.submits).toBe(0); // the page never sent a submission of its own
    await expect(page.getByText('Results pending')).toBeVisible();
  });

  test('losing the connection keeps the answers, says so, and saves them when it returns', async ({ page }) => {
    const s = await server(page, { failing: 'abort' });
    await page.goto(player);
    await page.getByRole('main').getByRole('radio', { name: 'Mitochondrion' }).check();
    await expect(page.getByRole('status').filter({ hasText: 'offline' })).toBeVisible();
    await expect(page.getByRole('main').getByRole('radio', { name: 'Mitochondrion' })).toBeChecked();
    s.failing = null;
    await expect(status(page)).toContainText('All answers saved', { timeout: 15_000 });
    expect(s.answers.q1).toEqual({ selectedOptionSequence: 2, markedForReview: false });
  });

  test('a server error is retried and shown', async ({ page }) => {
    const s = await server(page, { failing: 500 });
    await page.goto(player);
    await page.getByRole('main').getByRole('radio', { name: 'Mitochondrion' }).check();
    await expect(page.getByRole('status').filter({ hasText: 'Not saved yet' })).toBeVisible();
    s.failing = null;
    await expect(status(page)).toContainText('All answers saved', { timeout: 15_000 });
  });

  test('submitting shows the summary, warns, refuses unsaved work and prevents duplicates', async ({ page }) => {
    const s = await server(page);
    await page.goto(player);
    const main = page.getByRole('main');
    await main.getByRole('radio', { name: 'Mitochondrion' }).check();
    await main.getByRole('checkbox', { name: 'Mark for review' }).check();
    await expect(status(page)).toContainText('All answers saved');
    await page.getByRole('button', { name: 'Submit', exact: true }).click();
    await expect(main.getByRole('heading', { name: 'Check before you submit' })).toBeVisible();
    await expect(main.getByText('Answered', { exact: true })).toBeVisible();
    await expect(main.locator('dd').nth(0)).toHaveText('1');
    await expect(main.locator('dd').nth(1)).toHaveText('9');
    await expect(main.locator('dd').nth(2)).toHaveText('1');
    await expect(main.getByText('cannot change your answers')).toBeVisible();
    await expect(main.getByText('1 question(s) cannot be answered')).toBeVisible();
    expect(s.submits).toBe(0);

    s.failing = 'abort'; // an edit that cannot be saved must hold the submission back
    await main.getByRole('button', { name: 'Return to the examination' }).click();
    await main.getByRole('radio', { name: 'Ribosome' }).check();
    await page.getByRole('button', { name: 'Submit', exact: true }).click();
    await main.getByRole('button', { name: 'Confirm and submit' }).click();
    await expect(main.getByRole('alert').filter({ hasText: 'nothing was submitted' })).toBeVisible();
    expect(s.submits).toBe(0);

    s.failing = null;
    s.submitDelay = 800;
    await main.getByRole('button', { name: 'Confirm and submit' }).dblclick();
    await expect(page.getByRole('heading', { name: 'Examination submitted' })).toBeVisible();
    expect(s.submits).toBe(1);
    await expect(page.getByText(/Submitted:/)).toBeVisible();
    await expect(page.getByText('Results pending')).toBeVisible();
    expect(s.answers.q1).toEqual({ selectedOptionSequence: 3, markedForReview: true });
  });

  test('an attempt that is already submitted opens as submitted, and cannot be changed', async ({ page }) => {
    const s = await server(page);
    s.status = 'SUBMITTED';
    await page.goto(player);
    await expect(page.getByRole('heading', { name: 'Examination submitted' })).toBeVisible();
    await expect(page.getByRole('radio')).toHaveCount(0);
  });

  test('a refused submission shows the reason and the attempt stays open', async ({ page }) => {
    const s = await server(page);
    s.submitStatus = 500;
    await page.goto(player);
    await page.getByRole('main').getByRole('radio', { name: 'Mitochondrion' }).check();
    await page.getByRole('button', { name: 'Submit', exact: true }).click();
    await page.getByRole('button', { name: 'Confirm and submit' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Not submitted' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Check before you submit' })).toBeVisible();
  });

  test('without an attempt in the address the player sends you to the instructions', async ({ page }) => {
    const s = await server(page);
    await page.goto('/student/examinations/e1/attempt');
    await expect(page).toHaveURL(/\/e1\/instructions$/);
    expect(s.starts).toBe(0); // opening the player never starts an attempt
  });

  test('another student’s attempt is refused', async ({ page }) => {
    await server(page, { extra: {} });
    await page.route('**/api/v1/examination-attempts/at9', (route) => route.fulfill({ status: 403, json: { data: null, error: { code: 'X', message: 'Cross-student examination attempt access is denied.' } } }));
    await page.goto('/student/examinations/e1/attempt?attempt=at9');
    await expect(page.getByRole('heading', { name: 'You don’t have access to this attempt' })).toBeVisible();
  });

  test('a session that ends mid-examination returns to login', async ({ page }) => {
    await server(page);
    await page.goto(player);
    await page.getByRole('main').getByRole('radio', { name: 'Mitochondrion' }).check();
    await expect(status(page)).toContainText('All answers saved');
    await page.unroute('**/api/v1/**');
    await mockApi(page, null, {});
    await page.route('**/api/v1/examination-attempts/at1/answers/q1', (route) => route.fulfill({ status: 401, json: { data: null, error: { code: 'X', message: 'Session expired' } } }));
    await page.getByRole('main').getByRole('radio', { name: 'Ribosome' }).check();
    await expect(page).toHaveURL(/\/login\?next=/);
  });

  test('results appear only when released, and show the platform’s own figures', async ({ page }) => {
    await server(page, { result: 'pending' });
    await page.goto('/student/examinations/results/at1');
    await expect(page.getByRole('heading', { name: 'Results pending' })).toBeVisible();
    await expect(page.getByText(/Marks obtained|\/ 20/)).toHaveCount(0);
    await page.unroute('**/api/v1/**');
    await server(page, { result: 'released' });
    await page.goto('/student/examinations/results/at1');
    const main = page.getByRole('main');
    await expect(main.getByText('11.5 / 20')).toBeVisible();
    await expect(main.getByText('57.5%')).toBeVisible();
    await expect(main.getByText('Passed')).toBeVisible();
    await expect(main.getByText('Correct', { exact: true })).toBeVisible();
    await expect(main.getByText('Incorrect', { exact: true })).toBeVisible();
    await expect(main.getByText('Awarded', { exact: true })).toBeVisible();
    await expect(main.getByText('Not answered').first()).toBeVisible();
    await expect(main.getByText('Correct answer: Mitochondrion')).toBeVisible();
    await expect(main.getByText('Explanation: Mitochondria release energy.')).toBeVisible();
    await expect(main.getByText(/Time taken/)).toBeVisible();
  });

  test('a result that belongs to someone else is refused', async ({ page }) => {
    await server(page, { result: 'refused' });
    await page.goto('/student/examinations/results/at1');
    await expect(page.getByRole('heading', { name: 'You don’t have access to this result' })).toBeVisible();
  });

  test('performance figures come from the platform, and nothing is made up without them', async ({ page }) => {
    await server(page);
    await page.goto('/student/examinations/results');
    await expect(page.getByText('No released results yet')).toBeVisible();
    await expect(page.getByText('No attempts yet')).toBeVisible();
    await page.unroute('**/api/v1/**');
    await server(page, { extra: { '/analytics/students/me/examinations': { data: { attemptedCount: 2, averageScorePercentage: 63.89, highestScorePercentage: 70, lowestScorePercentage: 57.78, passPercentage: 100 } } } });
    await page.goto('/student/examinations/results');
    await expect(page.getByText('63.89%')).toBeVisible();
    await expect(page.getByText('100%')).toBeVisible();
    await expect(page.getByText(/not enough to show a trend/)).toBeVisible();
  });

  for (const width of [360, 768, 1280]) {
    test(`examination pages fit ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await server(page, { result: 'released' });
      for (const path of ['/student/examinations', '/student/examinations/e1', '/student/examinations/e1/instructions', player, '/student/examinations/results', '/student/examinations/results/at1']) {
        await page.goto(path);
        await page.waitForLoadState('networkidle');
        await expect(page.getByRole('status').filter({ hasText: /^Loading/ })).toHaveCount(0);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), path).toBeLessThanOrEqual(0);
      }
      if (width < 1024) {
        await page.goto(player);
        await expect(nav(page)).toBeHidden();
        await page.getByRole('button', { name: /Questions/ }).click();
        await expect(nav(page)).toBeVisible();
        await nav(page).getByRole('button', { name: /Question 3/ }).click();
        await expect(page.getByText('Water boils at 100 C at sea level.')).toBeVisible();
        await expect(nav(page)).toBeHidden();
      } else {
        await page.goto(player);
        await expect(nav(page)).toBeVisible();
      }
    });
  }
});

test.describe('student analytics', () => {
  const course = (id: string, total: number, done: number, status: string) => ({ courseId: id, courseName: `Course ${id}`, shortDescription: null, totalRequiredLessons: total, completedLessons: done, progressPercentage: 0, courseStatus: status, lastAccessedAt: null });
  const evaluated = (id: string, courseId: string, dueAt: string, submittedAt: string, late: boolean, evaluations: unknown[]) => ({ id, courseId, title: `Task ${id}`, dueAt, latestSubmission: { submissionStatus: 'EVALUATED', submittedAt, isLate: late, evaluations } });
  const FIXTURE: Record<string, Reply> = {
    '/learning/courses': { data: [course('A', 10, 4, 'IN_PROGRESS'), course('B', 5, 5, 'COMPLETED'), course('C', 0, 0, 'NOT_STARTED'), course('D', 4, 6, 'IN_PROGRESS')] },
    '/enrolments/me/courses': { data: [['A', 'ACTIVE'], ['B', 'COMPLETED'], ['C', 'IN_PROGRESS'], ['D', 'COMPLETED']].map(([courseId, status]) => ({ id: `e${courseId}`, courseId, status, createdAt: '2026-01-01T12:00:00Z' })) },
    '/students/me/assignments': {
      data: [
        evaluated('a1', 'A', '2026-06-01T12:00:00Z', '2026-05-30T12:00:00Z', false, [{ publishedAt: '2026-06-02T12:00:00Z', percentage: 80 }]),
        evaluated('a2', 'A', '2026-06-05T12:00:00Z', '2026-06-07T12:00:00Z', true, [{ publishedAt: '2026-06-09T12:00:00Z', marksObtained: 15, maximumMarks: 20 }]),
        { id: 'a3', courseId: 'B', title: 'Task a3', dueAt: '2026-06-10T12:00:00Z', latestSubmission: { submissionStatus: 'IN_PROGRESS', submittedAt: null, isLate: false } },
        { id: 'a4', courseId: 'B', title: 'Task a4', dueAt: '2099-06-30T12:00:00Z', latestSubmission: null },
        evaluated('a5', 'A', '2026-05-20T12:00:00Z', '2026-05-19T12:00:00Z', false, [{ publishedAt: null, percentage: 10 }]),
        evaluated('a6', 'A', '2026-05-25T12:00:00Z', '2026-05-24T12:00:00Z', false, [{ publishedAt: '2026-05-26T12:00:00Z' }]),
      ],
    },
    '/learning/history': { data: [{ id: 'v1', courseId: 'A', eventType: 'LESSON_COMPLETED', occurredAt: '2026-06-10T12:00:00Z' }, { id: 'v2', courseId: 'B', eventType: 'LESSON_COMPLETED', occurredAt: '2026-06-12T12:00:00Z' }] },
    '/analytics/students/me/examinations': { data: { attemptedCount: 2, averageScorePercentage: 71.5, highestScorePercentage: 80, lowestScorePercentage: 63, passPercentage: 50 } },
    '/courses/A': { data: { courseName: 'Course A', subjectName: 'Maths', educationLevelName: null, estimatedHours: 1 } },
    '/courses/B': { data: { courseName: 'Course B', subjectName: 'Maths', educationLevelName: null, estimatedHours: 1 } },
    '/courses/C': { data: { courseName: 'Course C', subjectName: 'Biology', educationLevelName: null, estimatedHours: 1 } },
    '/courses/D': { data: { courseName: 'Course D', subjectName: 'Chemistry', educationLevelName: null, estimatedHours: 1 } },
    // EDU-TUTOR-E2E-004: attendance as the tutors' registers recorded it.
    '/students/me/attendance': { data: {
      summary: { present: 2, late: 1, excused: 0, absent: 1, totalSessions: 4, attendanceRate: 75 },
      byCourse: [{ courseId: 'A', courseTitle: 'Course A', present: 2, late: 1, excused: 0, absent: 1, totalSessions: 4, attendanceRate: 75 }],
      items: [
        { id: 'r1', status: 'LATE', classTitle: 'Quadratics workshop', startAt: '2026-06-10T09:00:00Z', courseTitle: 'Course A', bookingType: 'GROUP', deliveryFormat: 'OFFLINE' },
        { id: 'r2', status: 'ABSENT', classTitle: 'Linear equations', startAt: '2026-06-03T09:00:00Z', courseTitle: 'Course A', bookingType: 'PRIVATE', deliveryFormat: 'ONLINE' },
      ],
      total: 4, page: 1, limit: 20,
    } },
  };
  const open = async (page: Page, path: string, override: Record<string, Reply> = {}) => {
    await mockApi(page, 'STUDENT', { ...FIXTURE, ...override });
    await page.goto(path);
    await expect(page.getByRole('status').filter({ hasText: /^Loading/ })).toHaveCount(0);
  };
  const card = (page: Page, label: string) => page.getByRole('main').getByText(label, { exact: true }).locator('xpath=ancestor::div[contains(@class,"rounded-2xl")][1]');

  test('the overview shows figures calculated from the records', async ({ page }) => {
    await open(page, '/student/analytics');
    await expect(card(page, 'Overall progress')).toContainText('68%');
    await expect(card(page, 'Overall progress')).toContainText('13 of 19 required lessons');
    await expect(card(page, 'Courses completed')).toContainText('2');
    await expect(card(page, 'Active courses')).toContainText('2');
    await expect(card(page, 'Assignments evaluated')).toContainText('3');
    await expect(card(page, 'Assignments evaluated')).toContainText('of 6');
    await expect(card(page, 'Average exam score')).toContainText('71.5%');
    // EDU-TUTOR-E2E-004: attendance is recorded by the class registers now, so the card shows it.
    await expect(card(page, 'Attendance rate')).toContainText('75%');
    await expect(card(page, 'Attendance rate')).toContainText('3 of 4 marked classes attended');
  });

  test('missing data is shown as unavailable, never as zero', async ({ page }) => {
    await open(page, '/student/analytics', {
      '/analytics/students/me/examinations': { data: { attemptedCount: 0, averageScorePercentage: null, highestScorePercentage: null, lowestScorePercentage: null, passPercentage: null } },
      '/learning/courses': { data: [course('C', 0, 0, 'NOT_STARTED')] },
      '/students/me/assignments': { data: [] },
    });
    await expect(card(page, 'Average exam score')).toContainText('—');
    await expect(card(page, 'Average exam score')).toContainText('No results released yet');
    await expect(card(page, 'Overall progress')).toContainText('No required lessons');
    await expect(card(page, 'Overall progress')).not.toContainText('0%');
    await page.goto('/student/analytics/academic-performance');
    await expect(page.getByText('No examination results released')).toBeVisible();
    await expect(page.getByText('No assignments in this view')).toBeVisible();
  });

  test('assignment analytics ignore drafts, unreleased marks and missing marks', async ({ page }) => {
    await open(page, '/student/analytics/academic-performance');
    const main = page.getByRole('main');
    await expect(main.getByText('77.5%').first()).toBeVisible(); // (80 + 75) / 2
    await expect(main.getByText('No released marks').first()).toBeVisible();
    await expect(page.getByText('Drafts are not counted')).toBeVisible();
    await expect(page.getByText(/Trend, history and subject comparison are not available/)).toBeVisible();
    // The pass rate is the platform's figure, with no threshold of our own.
    await expect(page.getByText('Platform pass rule')).toBeVisible();
  });

  test('charts carry a table alternative', async ({ page }) => {
    await open(page, '/student/analytics/course-progress');
    const t = page.locator('table.sr-only', { hasText: 'Completion percentage by course' });
    await expect(t).toHaveCount(1);
    await expect(t.getByRole('row')).toHaveCount(5); // header + four courses
    await expect(t).toContainText('Course A');
    await expect(t).toContainText('No data'); // Course C has no required lessons
  });

  test('filters update every section and carry across pages', async ({ page }) => {
    await open(page, '/student/analytics/academic-performance');
    await page.getByLabel('Course', { exact: true }).selectOption({ label: 'Course B' });
    await expect(page.getByRole('main').getByText('Assignments', { exact: true }).locator('xpath=..').first()).toContainText('2');
    await page.getByRole('link', { name: 'Course progress' }).click();
    await expect(page.getByLabel('Course', { exact: true })).toHaveValue(/B/);
    await expect(page.getByRole('link', { name: 'Course A' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Course B' })).toBeVisible();
    await page.getByRole('button', { name: 'Clear filters' }).click();
    await expect(page.getByRole('link', { name: 'Course A' })).toBeVisible();
  });

  test('a custom date range filters assignments by due date, and a bad range is explained', async ({ page }) => {
    await open(page, '/student/analytics/academic-performance');
    await page.getByLabel('Reporting period', { exact: true }).selectOption('custom');
    await page.getByLabel('From', { exact: true }).fill('2026-06-01');
    await page.getByLabel('To', { exact: true }).fill('2026-06-30');
    // a1, a2, a3 are due in June; a4 is due in 2099
    await expect(page.getByRole('main').getByText('Assignments', { exact: true }).locator('xpath=..').first()).toContainText('3');
    await page.getByLabel('From', { exact: true }).fill('2026-07-01');
    await expect(page.getByRole('alert').filter({ hasText: 'The start date is after the end date.' })).toBeVisible();
    await expect(page.getByText('No assignments in this view')).toHaveCount(0);
  });

  test('subject performance keeps lessons and marks separate', async ({ page }) => {
    await open(page, '/student/analytics/academic-performance');
    const row = page.locator('table:not(.sr-only)').getByRole('row', { name: /^Maths/ });
    await expect(row).toContainText('60% (9/15)');
    await expect(row).toContainText('77.5% (2 marked)');
    await expect(row).toContainText('Not available by subject');
    await expect(page.locator('table:not(.sr-only)').getByRole('row', { name: /^Biology/ })).toContainText('No released marks');
  });

  test('insights state the figures they rest on', async ({ page }) => {
    await open(page, '/student/analytics');
    await expect(page.getByText('Course A has 6 required lessons left.')).toBeVisible();
    await expect(page.getByText(/4 of 10 required lessons are recorded as completed/)).toBeVisible();
    await expect(page.getByText('1 assignment is overdue.')).toBeVisible();
  });

  test('a course opens its own page', async ({ page }) => {
    await open(page, '/student/analytics/course-progress');
    await page.getByRole('link', { name: 'Course A' }).click();
    await expect(page).toHaveURL(/\/student\/courses\/A$/);
  });

  // EDU-TUTOR-E2E-004 replaced "attendance is reported as not recorded": the registers tutors keep are now shown.
  test('attendance shows what the class registers recorded, read through a "me" endpoint', async ({ page }) => {
    const seen: string[] = [];
    // API calls only: the page's own address (/student/analytics/attendance) also contains "/attendance".
    page.on('request', (r) => { const u = new URL(r.url()); if (u.pathname.startsWith('/api/v1/') && u.pathname.includes('/attendance')) seen.push(u.pathname + u.search); });
    await open(page, '/student/analytics/attendance');
    const main = page.getByRole('main');
    await expect(card(page, 'Marked classes')).toContainText('4');
    await expect(card(page, 'Attended')).toContainText('2 present, 1 late');
    await expect(card(page, 'Attendance rate')).toContainText('75%');
    await expect(main.locator('table:not(.sr-only)').getByRole('row', { name: /Linear equations/ })).toContainText('Absent');
    await expect(main.locator('table:not(.sr-only)').getByRole('row', { name: /^Course A/ })).toContainText('75%');
    const late = main.locator('table:not(.sr-only)').getByRole('row', { name: /Quadratics workshop/ });
    await expect(late).toContainText('Late');
    await expect(late).toContainText('In person, group');
    await expect(main).not.toContainText('Attendance is not recorded yet');
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((p) => p.startsWith('/api/v1/students/me/attendance?'))).toBe(true);
    expect(seen.some((p) => /studentId|userId/i.test(p))).toBe(false);
  });

  test('attendance with no marked class says so, and shows no rate rather than 0%', async ({ page }) => {
    await open(page, '/student/analytics/attendance', {
      '/students/me/attendance': { data: { summary: { present: 0, late: 0, excused: 0, absent: 0, totalSessions: 0, attendanceRate: null }, byCourse: [], items: [], total: 0, page: 1, limit: 20 } },
    });
    await expect(page.getByText('No classes marked yet', { exact: true }).first()).toBeVisible();
    await expect(card(page, 'Attendance rate')).toContainText('—');
    await expect(card(page, 'Attendance rate')).not.toContainText('0%');
  });

  test('attendance that fails to load says so, with a retry', async ({ page }) => {
    await open(page, '/student/analytics/attendance', { '/students/me/attendance': { status: 500, message: 'Attendance is unavailable' } });
    // A 5xx is shown with the platform's own plain wording (as on every page), not the server's text.
    const alert = page.getByRole('main').getByRole('alert');
    await expect(alert).toContainText('Could not load this');
    await expect(alert.getByRole('button', { name: 'Try again' })).toBeVisible();
    await expect(card(page, 'Attendance rate')).toHaveCount(0);
    await expect(page.getByRole('main')).not.toContainText('0%');
  });

  test('learning activity does not invent study time', async ({ page }) => {
    await open(page, '/student/analytics/course-progress');
    const main = page.getByRole('main');
    await expect(main).toContainText('Study time is not shown');
    await expect(main).not.toContainText(/\d+ (hours|minutes) studied/i);
  });

  test('the report holds the student’s own figures and can be printed', async ({ page }) => {
    await page.addInitScript(() => { (window as unknown as { printed: number }).printed = 0; window.print = () => { (window as unknown as { printed: number }).printed++; }; });
    await open(page, '/student/analytics/reports');
    const report = page.getByRole('article', { name: 'Academic progress report' });
    await expect(report).toContainText('Test Person');
    await expect(report).toContainText('person@example.test');
    await expect(report).toContainText('68% (13 of 19 required lessons)');
    await expect(report).toContainText('71.5% over 2 released results');
    await expect(report).toContainText('On your report card, from class registers');
    await expect(report.getByRole('row', { name: /Course A/ })).toContainText('40%');
    await page.getByRole('button', { name: 'Print or save as PDF' }).click();
    expect(await page.evaluate(() => (window as unknown as { printed: number }).printed)).toBe(1);
  });

  test('a failed source is named and the rest still show', async ({ page }) => {
    await open(page, '/student/analytics', { '/students/me/assignments': { status: 500 } });
    await expect(page.getByRole('alert').filter({ hasText: /Some data could not be loaded.*Assignments/ })).toBeVisible({ timeout: 20000 });
    await expect(card(page, 'Overall progress')).toContainText('68%');
    await expect(card(page, 'Assignments evaluated')).toContainText('—');
  });

  test('a session that has ended returns to login', async ({ page }) => {
    await mockApi(page, null, {});
    await page.goto('/student/analytics');
    await expect(page).toHaveURL(/\/login\?next=/);
  });

  test('only “me” endpoints are requested, with no student id from the browser', async ({ page }) => {
    const seen: string[] = [];
    page.on('request', (r) => { if (r.url().includes('/api/v1/')) seen.push(new URL(r.url()).pathname + new URL(r.url()).search); });
    await open(page, '/student/analytics/reports');
    await expect(page.getByRole('article', { name: 'Academic progress report' })).toBeVisible(); // every source has answered
    const analytics = seen.filter((p) => p.includes('/analytics/'));
    // EDU-TUTOR-E2E-003 added the report card, also a "me" endpoint.
    expect([...new Set(analytics)].sort()).toEqual(['/api/v1/analytics/students/me/examinations', '/api/v1/analytics/students/me/report-card']); // refetches may repeat them
    expect(seen.some((p) => /studentId|userId/i.test(p))).toBe(false);
  });

  for (const width of [360, 768, 1280]) {
    test(`analytics pages fit ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await open(page, '/student/analytics');
      for (const path of ['/student/analytics', '/student/analytics/academic-performance', '/student/analytics/course-progress', '/student/analytics/attendance', '/student/analytics/reports']) {
        await page.goto(path);
        await page.waitForLoadState('networkidle');
        await expect(page.getByRole('status').filter({ hasText: /^Loading/ })).toHaveCount(0);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), path).toBeLessThanOrEqual(0);
      }
    });
  }
});


test.describe('student account', () => {
  type Hit = { method: string; path: string; body: any };
  const PROFILE = {
    userId: 'u1', email: 'person@example.test', mobileNumber: null, emailVerified: true, mobileVerified: false,
    commonProfile: { firstName: 'Asha', lastName: 'Rao', displayName: 'Asha Rao', dateOfBirth: '2009-04-12T00:00:00.000Z', city: 'Pune', countryCode: 'IN', timezone: 'Europe/London', preferredLanguage: 'en', profilePhotoId: null },
    studentProfile: { studentCode: 'STU-1234ABCD', academicStatus: 'ACTIVE', profileCompletionPercentage: 70 },
    profileCompletion: { percentage: 70, missingItems: [] },
  };
  const note = (id: number, o: Record<string, unknown> = {}) => ({ id: `n${id}`, title: `Notice ${id}`, message: `Body ${id}`, category: 'ASSIGNMENT', priority: 'NORMAL', isRead: false, createdAt: `2026-06-${String(10 + (id % 18)).padStart(2, '0')}T10:00:00Z`, ...o });
  async function start(page: Page, over: Record<string, (hit: Hit) => Reply | undefined> = {}) {
    const hits: Hit[] = [];
    await page.addInitScript(() => localStorage.setItem('edu.session', '1'));
    await page.route('**/api/v1/**', async (route) => {
      const req = route.request();
      const path = new URL(req.url()).pathname.replace('/api/v1', '');
      const hit: Hit = { method: req.method(), path, body: req.postData() ? JSON.parse(req.postData()!) : undefined };
      if (hit.method !== 'GET' || path.startsWith('/students/me/notifications')) hits.push(hit);
      let reply = over[`${hit.method} ${path}`]?.(hit);
      if (!reply) {
        if (path === '/identity/refresh') reply = { data: auth('STUDENT') };
        else if (path === '/students/me/profile') reply = { data: PROFILE };
        else if (path === '/students/me/academic-contexts') reply = { data: [] };
        else if (path === '/students/me/notifications') reply = { data: { unreadCount: 1, notifications: [note(1)] } };
        else if (path === '/students/me/notification-preferences') reply = { data: { preferences: [] } };
        else if (path === '/users/me/preferences') reply = { data: { language: 'en', timezone: 'Europe/London', dateFormat: 'YYYY-MM-DD' } };
        else if (path === '/students/me/learning-preferences') reply = { data: {} };
        else if (path === '/identity/password/security-events') reply = { data: [] };
        else if (hit.method !== 'GET') reply = { data: {} };
        else if (path in DATA) reply = { data: DATA[path] };
        else reply = { status: 404, message: 'Not mocked' };
      }
      const status = reply.status ?? 200;
      await route.fulfill({ status, json: status < 400 ? { data: reply.data, meta: {}, error: null } : { data: null, error: { code: 'X', message: reply.message ?? 'Failed' } } });
    });
    return hits;
  }
  const settle = async (page: Page, path: string) => {
    await page.goto(path);
    await expect(page.getByRole('status').filter({ hasText: /^Loading/ })).toHaveCount(0, { timeout: 15000 });
  };
  const main = (page: Page) => page.getByRole('main');

  test('profile page shows the student’s own details and only real fields', async ({ page }) => {
    await start(page);
    await settle(page, '/student/profile');
    await expect(main(page).getByRole('heading', { name: 'Asha Rao' })).toBeVisible();
    await expect(main(page)).toContainText('person@example.test');
    await expect(main(page)).toContainText('STU-1234ABCD');
    await expect(main(page)).toContainText('Pune');
    await expect(main(page).getByRole('link', { name: 'Edit profile' })).toHaveAttribute('href', '/student/profile/edit');
    await expect(main(page)).not.toContainText(/home address|postal|passport|guardian/i);
  });

  test('profile load failure and forbidden access show an error, not data', async ({ page }) => {
    await start(page, { 'GET /students/me/profile': () => ({ status: 403, message: 'You cannot view this profile.' }) });
    await settle(page, '/student/profile');
    await expect(main(page)).toContainText('You cannot view this profile.');
    await expect(main(page)).not.toContainText('STU-1234ABCD');
  });

  test('editing sends only changed permitted fields and confirms only after the API answers', async ({ page }) => {
    const hits = await start(page, { 'PUT /students/me/profile': () => ({ data: {}, delay: 0 }) });
    await settle(page, '/student/profile/edit');
    const form = page.getByRole('form', { name: 'Edit profile' });
    await expect(form.getByLabel('First name')).toHaveValue('Asha');
    await expect(form.getByLabel('Date of birth')).toHaveValue('2009-04-12');
    await form.getByLabel('City').fill('Mumbai');
    await form.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Your profile was updated.' })).toBeVisible();
    const put = hits.find((h) => h.method === 'PUT' && h.path === '/students/me/profile')!;
    expect(put.body).toEqual({ city: 'Mumbai' });
    expect(JSON.stringify(put.body)).not.toMatch(/email|mobile|role|studentCode|academicStatus/i);
  });

  test('validation messages appear per field and nothing is sent', async ({ page }) => {
    const hits = await start(page);
    await settle(page, '/student/profile/edit');
    const form = page.getByRole('form', { name: 'Edit profile' });
    await form.getByLabel('First name').fill('   ');
    await form.getByLabel('Date of birth').fill('2999-01-01');
    await form.getByLabel('City').fill('x'.repeat(200));
    await form.getByRole('button', { name: 'Save changes' }).click();
    await expect(form.getByText('Enter your first name.')).toBeVisible();
    await expect(form.getByText('Date of birth cannot be in the future.')).toBeVisible();
    expect(hits.filter((h) => h.method === 'PUT')).toHaveLength(0);
    await expect(page.getByRole('status').filter({ hasText: 'Your profile was updated.' })).toHaveCount(0);
  });

  test('a rejected save shows the server message and no success', async ({ page }) => {
    await start(page, { 'PUT /students/me/profile': () => ({ status: 409, message: 'That value is already in use.' }) });
    await settle(page, '/student/profile/edit');
    await page.getByLabel('City').fill('Delhi');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByRole('alert').filter({ hasText: /already in use|could not/i })).toBeVisible();
    await expect(page.getByRole('status').filter({ hasText: 'Your profile was updated.' })).toHaveCount(0);
  });

  test('unsaved changes are guarded when leaving', async ({ page }) => {
    await start(page);
    await settle(page, '/student/profile/edit');
    await page.getByLabel('City').fill('Elsewhere');
    let message = '';
    page.once('dialog', async (d) => { message = d.message(); await d.dismiss(); });
    await page.getByRole('link', { name: 'Assignments' }).first().click();
    expect(message).toMatch(/unsaved changes/);
    await expect(page).toHaveURL(/profile\/edit/);
  });

  test('photo: bad type, mismatched extension, oversize and unreadable files are refused with nothing uploaded', async ({ page }) => {
    const hits = await start(page);
    await settle(page, '/student/profile/edit');
    const pick = page.getByLabel('Choose a profile photo');
    await pick.setInputFiles({ name: 'a.gif', mimeType: 'image/gif', buffer: Buffer.from('GIF89a') });
    await expect(page.getByRole('alert').filter({ hasText: 'Choose a JPEG, PNG or WebP image.' })).toBeVisible();
    await pick.setInputFiles({ name: 'a.png', mimeType: 'image/jpeg', buffer: Buffer.from('x') });
    await expect(page.getByRole('alert').filter({ hasText: 'ends in .png' })).toBeVisible();
    await pick.setInputFiles({ name: 'big.png', mimeType: 'image/png', buffer: Buffer.alloc(5 * 1024 * 1024 + 1) });
    await expect(page.getByRole('alert').filter({ hasText: 'under 5 MB' })).toBeVisible();
    await pick.setInputFiles({ name: 'bad.png', mimeType: 'image/png', buffer: Buffer.from('not an image') });
    await expect(page.getByRole('alert').filter({ hasText: /could not be read/ })).toBeVisible();
    expect(hits.filter((h) => h.path.includes('profile-photo'))).toHaveLength(0);
  });

  test('notifications: list, mark read, mark all, filters, load more', async ({ page }) => {
    const all = Array.from({ length: 20 }, (_, i) => note(i + 1, { category: i % 2 ? 'EXAMINATION' : 'ASSIGNMENT', isRead: i % 4 === 0 }));
    all.push(note(99, { category: 'SYSTEM', title: 'Legacy notice' }));
    const unread = all.filter((n) => !n.isRead).length;
    const hits = await start(page, { 'GET /students/me/notifications': () => ({ data: { unreadCount: unread, notifications: all } }) });
    await settle(page, '/student/notifications');
    const list = main(page).getByRole('listitem');
    await expect(list).toHaveCount(15);
    await main(page).getByRole('button', { name: /load more/i }).click();
    await expect(list).toHaveCount(21);
    await page.getByLabel('Status').selectOption('unread');
    await expect(list).toHaveCount(Math.min(15, unread));
    await page.getByLabel('Category').selectOption('EXAMINATION');
    await expect(list.first()).toContainText('Examination');
    await page.getByLabel('Status').selectOption({ index: 0 });
    await page.getByLabel('Category').selectOption({ index: 0 });
    await list.filter({ hasText: 'Notice 2' }).getByRole('button', { name: 'Mark as read' }).click();
    await expect.poll(() => hits.some((h) => h.path === '/students/me/notifications/n2/read')).toBe(true);
    await main(page).getByRole('button', { name: 'Mark all as read' }).click();
    await expect.poll(() => hits.some((h) => h.path === '/students/me/notifications/read-all')).toBe(true);
    await expect(main(page).getByRole('button', { name: 'Mark all as read' })).toBeDisabled();
  });

  test('a failed mark-as-read leaves the notification unread and says so', async ({ page }) => {
    await start(page, { 'POST /students/me/notifications/n1/read': () => ({ status: 500, message: 'x' }) });
    await settle(page, '/student/notifications');
    await main(page).getByRole('button', { name: 'Mark as read' }).first().click();
    await expect(page.getByRole('alert').filter({ hasText: /\S/ }).first()).toBeVisible({ timeout: 20000 });
    await expect(main(page).getByRole('listitem').first()).toContainText('(unread)');
  });

  test('an empty notification list and a failed list are explained', async ({ page }) => {
    await start(page, { 'GET /students/me/notifications': () => ({ data: { unreadCount: 0, notifications: [] } }) });
    await settle(page, '/student/notifications');
    await expect(main(page)).toContainText(/no notifications/i);
  });

  test('notification preferences: only changed rows are sent, security and push are not offered', async ({ page }) => {
    const hits = await start(page);
    await settle(page, '/student/settings/notifications');
    await expect(page.getByText('Push notifications are not available on the web')).toBeVisible();
    await page.getByLabel('Show Assignment updates in the app').uncheck();
    await page.getByRole('button', { name: 'Save notification preferences' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Your notification preferences were saved.' })).toBeVisible();
    const put = hits.find((h) => h.method === 'PUT')!;
    expect(put.body.preferences).toHaveLength(1);
    expect(put.body.preferences[0]).toMatchObject({ notificationCategory: 'ASSIGNMENT', channel: 'IN_APP', enabled: false });
    await expect(page.getByLabel(/Security/)).toHaveCount(0);
  });

  test('preferences save through the verified endpoints', async ({ page }) => {
    const hits = await start(page);
    await settle(page, '/student/settings/preferences');
    await page.getByLabel('Date format').selectOption('DD/MM/YYYY');
    await page.getByRole('button', { name: 'Save preferences', exact: true }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Your preferences were saved.' })).toBeVisible();
    expect(hits.find((h) => h.path === '/users/me/preferences' && h.method === 'PUT')!.body).toMatchObject({ dateFormat: 'DD/MM/YYYY' });
    await expect(main(page)).toContainText('Theme choice is not available');
  });

  test('security: no invented password or session controls; sign out of all devices needs confirmation', async ({ page }) => {
    const hits = await start(page);
    await settle(page, '/student/settings/security');
    await expect(main(page)).toContainText('A list of your signed-in devices is not available');
    await expect(main(page).getByLabel(/current password|new password/i)).toHaveCount(0);
    await expect(main(page).getByRole('link', { name: 'Reset my password' })).toHaveAttribute('href', '/forgot-password');
    await main(page).getByRole('button', { name: 'Sign out of all devices' }).click();
    expect(hits.some((h) => h.path === '/identity/logout-all')).toBe(false);
    await page.getByRole('button', { name: 'Yes, sign out everywhere' }).click();
    await expect(page).toHaveURL(/\/login/);
    expect(hits.some((h) => h.path === '/identity/logout-all')).toBe(true);
  });

  test('an expired session sends the student to sign in', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('edu.session', '1'));
    await page.route('**/api/v1/**', (route) => route.fulfill({ status: 401, json: { data: null, error: { code: 'X', message: 'Session expired' } } }));
    await page.goto('/student/profile');
    await expect(page).toHaveURL(/\/login/);
  });

  for (const path of ['/student/profile', '/student/profile/edit', '/student/settings', '/student/settings/preferences', '/student/settings/notifications', '/student/settings/security', '/student/notifications']) {
    for (const width of [360, 768, 1280]) {
      test(`no horizontal overflow at ${width}px on ${path}`, async ({ page }) => {
        await page.setViewportSize({ width, height: 800 });
        await start(page);
        await settle(page, path);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
      });
    }
  }
});


test.describe('tutor portal', () => {
  const COURSE = (id: string, name: string, subject: string, status: string) => ({ id, courseName: name, shortDescription: `About ${name}`, subjectName: subject, educationLevelName: 'Level 7', difficultyLevel: 'BEGINNER', status });
  const PROFILE = (courseIds: string[]) => ({
    profile: { id: 'tp1', professionalDisplayName: 'Dr Meera Nair', headline: 'Maths tutor', professionalBio: 'Ten years teaching.', experienceYears: 10, verificationStatus: 'VERIFIED', profileStatus: 'PUBLISHED', currentDesignation: null, organisationName: null, city: 'Pune', timezone: 'Asia/Kolkata', profilePhotoReference: null, profileCompletionPercentage: 80 },
    categories: [{ categoryName: 'School tutor' }], qualifications: [], experiences: [], languages: [{ languageCode: 'en', proficiencyLevel: 'FLUENT', isPrimary: true }], documents: [], completion: { percentage: 80, missingItems: [] },
    expertise: courseIds.map((courseId, i) => ({ id: `x${i}`, subjectId: 's', courseId, educationLevelId: null, expertiseDescription: null, experienceYears: 1 })),
  });
  const learner = (id: string, extra: Record<string, unknown> = {}) => ({ studentId: id, hasSufficientData: true, overallPerformanceScore: 61, overallCategory: 'ON_TRACK', courseCompletionPercentage: 40, totalCoursesEnrolled: 2, ...extra });
  const sub = (id: string, assignmentId: string, status: string, over: Record<string, unknown> = {}) => ({ id, assignmentId, studentId: `${id}0000000-aaaa`, attemptNumber: 1, submissionStatus: status, submittedAt: '2026-06-01T10:00:00Z', isLate: false, evaluations: [], ...over });
  const asg = (id: string, courseId: string, title: string, status = 'PUBLISHED') => ({ id, courseId, title, status, dueAt: null, maximumMarks: 10 });
  const MINE = (courseId: string, title: string, status: string) => ({ courseId, title, status, updatedAt: '2026-06-02T10:00:00Z', enrolledCount: 2 });
  const record = (studentId: string, name: string | null, courseId: string, courseTitle: string, enrolledAt: string) => ({ studentId, name, courseId, courseTitle, enrolledAt, completedLessons: 1, totalLessons: 4, completionStatus: 'IN_PROGRESS' });
  // EDU-PERF-006: the dashboard reads one summary, and the student list reads one page of the roster, instead of every record.
  const SUMMARY = {
    students: { total: 2 }, assignments: { total: 2 },
    submissions: { total: 4, pendingEvaluation: 2, byStatus: { SUBMITTED: 1, IN_PROGRESS: 1, EVALUATED: 1, LATE_SUBMITTED: 1 } },
    pendingEvaluations: [
      { submissionId: 'p1', assignmentId: 'a1', assignmentTitle: 'Linear equations', studentId: 'p10000000-aaaa', submittedAt: '2026-06-01T10:00:00Z', isLate: false, submissionStatus: 'SUBMITTED' },
      { submissionId: 'p4', assignmentId: 'a2', assignmentTitle: 'Quadratics', studentId: 'p40000000-aaaa', submittedAt: '2026-06-01T10:00:00Z', isLate: true, submissionStatus: 'LATE_SUBMITTED' },
    ],
    recentActivity: [{ key: 'p3-e', kind: 'EVALUATED', at: '2026-06-05T10:00:00Z', title: 'Linear equations', studentId: 'p30000000-aaaa' }, { key: 'p1-s', kind: 'SUBMITTED', at: '2026-06-01T10:00:00Z', title: 'Linear equations', studentId: 'p10000000-aaaa' }],
    recentEnrolments: [
      { studentId: 's1000000-aaaa', name: 'Ravi Kumar', courseId: 'c2', courseTitle: 'Cell Biology', enrolledAt: '2026-05-09T10:00:00Z' },
      { studentId: 's2000000-aaaa', name: null, courseId: 'c1', courseTitle: 'Algebra Basics', enrolledAt: '2026-05-03T10:00:00Z' },
      { studentId: 's1000000-aaaa', name: 'Ravi Kumar', courseId: 'c1', courseTitle: 'Algebra Basics', enrolledAt: '2026-05-01T10:00:00Z' },
    ],
  };
  const EMPTY_SUMMARY = { students: { total: 0 }, assignments: { total: 0 }, submissions: { total: 0, pendingEvaluation: 0, byStatus: {} }, pendingEvaluations: [], recentActivity: [], recentEnrolments: [] };
  const rec = (courseId: string, courseTitle: string, enrolledAt: string) => ({ courseId, courseTitle, enrolledAt, completedLessons: 1, totalLessons: 4, completionStatus: 'IN_PROGRESS' });
  const ROSTER_ITEMS = [
    { studentId: 's1000000-aaaa', name: 'Ravi Kumar', completion: 40, lessonsCompleted: 2, band: 'IN_PROGRESS', attention: [], courses: [rec('c1', 'Algebra Basics', '2026-05-01T10:00:00Z'), rec('c2', 'Cell Biology', '2026-05-09T10:00:00Z')] },
    { studentId: 's2000000-aaaa', name: null, completion: 40, lessonsCompleted: 1, band: 'IN_PROGRESS', attention: [], courses: [rec('c1', 'Algebra Basics', '2026-05-03T10:00:00Z')] },
  ];
  const rosterPage = (items = ROSTER_ITEMS, total = items.length) => ({ items, page: 1, pageSize: 25, total, totals: { students: 2, needingAttention: 0, pendingEvaluations: 2 }, courses: [{ courseId: 'c1', title: 'Algebra Basics' }, { courseId: 'c2', title: 'Cell Biology' }] });
  const FULL: Record<string, Reply> = {
    '/tutors/me/dashboard/summary': { data: SUMMARY },
    '/tutors/me/students/roster': { data: rosterPage() },
    '/tutors/me/profile': { data: PROFILE(['c1', 'c2']) },
    '/tutors/me/verification-status': { data: { tutorId: 'tp1', verificationStatus: 'DRAFT', profileCompletionPercentage: 0, submittedAt: null, verifiedAt: null, feedback: null, canSubmit: false, requirements: { mandatory: [], optional: [] } } },
    '/tutors/me/courses': { data: [MINE('c1', 'Algebra Basics', 'PUBLISHED'), MINE('c2', 'Cell Biology', 'DRAFT')] },
    '/tutors/me/students': { data: [record('s1000000-aaaa', 'Ravi Kumar', 'c1', 'Algebra Basics', '2026-05-01T10:00:00Z'), record('s1000000-aaaa', 'Ravi Kumar', 'c2', 'Cell Biology', '2026-05-09T10:00:00Z'), record('s2000000-aaaa', null, 'c1', 'Algebra Basics', '2026-05-03T10:00:00Z')] },
    '/users/me/profile': { data: { email: 'meera@example.test', mobileNumber: '+910000000001', emailVerified: true, mobileVerified: false, profile: { firstName: 'Meera', lastName: 'Nair', displayName: 'Meera Nair' } } },
    '/courses/c1': { data: COURSE('c1', 'Algebra Basics', 'Mathematics', 'PUBLISHED') },
    '/courses/c2': { data: COURSE('c2', 'Cell Biology', 'Biology', 'DRAFT') },
    '/analytics/tutors/me/course-learners': { data: { courses: [{ courseId: 'c1', learnerCount: 2, studentIds: ['s1000000-aaaa', 's2000000-aaaa'] }, { courseId: 'c2', learnerCount: 5, studentIds: ['s1000000-aaaa'] }] } },
    '/analytics/tutors/me/courses/c1': { data: { courseId: 'c1', learnerCount: 2, learners: [learner('s1000000-aaaa'), learner('s2000000-aaaa')] } },
    '/analytics/tutors/me/courses/c2': { data: { courseId: 'c2', learnerCount: 5, learners: [learner('s1000000-aaaa')] } },
    '/analytics/tutors/me/students': { data: [learner('s1000000-aaaa'), learner('s2000000-aaaa', { hasSufficientData: false })] },
    '/analytics/tutors/me/students/s1000000-aaaa': { data: { overview: { ...learner('s1000000-aaaa'), lessonsCompleted: 3, assignmentSubmissionRate: 50, assignmentAveragePercentage: 72 } } },
    '/assignments': { data: [asg('a1', 'c1', 'Linear equations'), asg('a2', 'c1', 'Quadratics'), asg('a3', 'c2', 'Draft task', 'DRAFT')] },
    '/assignments/a1/submissions': { data: [sub('p1', 'a1', 'SUBMITTED'), sub('p2', 'a1', 'IN_PROGRESS', { submittedAt: null }), sub('p3', 'a1', 'EVALUATED', { evaluations: [{ evaluatedAt: '2026-06-05T10:00:00Z' }] })] },
    '/assignments/a2/submissions': { data: [sub('p4', 'a2', 'LATE_SUBMITTED', { isLate: true })] },
    // The tutor-wide list that the dashboard now reads in one request (EDU-PERF-004): the union of the per-assignment arrays.
    '/tutors/me/assignments/submissions': { data: [sub('p1', 'a1', 'SUBMITTED'), sub('p2', 'a1', 'IN_PROGRESS', { submittedAt: null }), sub('p3', 'a1', 'EVALUATED', { evaluations: [{ evaluatedAt: '2026-06-05T10:00:00Z' }] }), sub('p4', 'a2', 'LATE_SUBMITTED', { isLate: true })] },
    '/students/me/notifications': { data: { unreadCount: 2, notifications: [] } },
    '/students/me/notifications/unread-count': { data: { unreadCount: 2 } },
    '/tutors/me/classes/summary': { data: { ...CLASS_SUMMARY, upcoming: 3, completed: 4, cancelled: 1, scheduled: 3, total: 8 } },
  };
  const open = async (page: Page, path: string, over: Record<string, Reply> = {}) => {
    await mockApi(page, 'TUTOR', { ...FULL, ...over });
    await page.goto(path);
    await expect(page.getByRole('status').filter({ hasText: /^Loading/ })).toHaveCount(0, { timeout: 20000 });
  };
  const main = (page: Page) => page.getByRole('main');
  const card = (page: Page, label: string) => main(page).getByText(label, { exact: true }).locator('xpath=ancestor::div[contains(@class,"rounded-2xl")][1]');

  // EDU-TUTOR-DASHBOARD-OPTIMIZATION-001: the dashboard is figures first; every detail card starts collapsed and is read only once opened.
  const kpi = (page: Page, label: string) => page.getByRole('region', { name: 'Key figures' }).getByText(label, { exact: true }).locator('xpath=ancestor::div[contains(@class,"rounded-2xl")][1]');
  const expand = async (page: Page, title: string) => {
    const b = main(page).getByRole('button', { name: title, exact: true });
    await b.click();
    await expect(b).toHaveAttribute('aria-expanded', 'true');
    return main(page).getByRole('region', { name: `${title} details` });
  };
  const hits = (page: Page) => {
    const seen: string[] = [];
    page.on('request', (r) => { const u = new URL(r.url()); if (u.pathname.includes('/api/v1/')) seen.push(u.pathname.replace('/api/v1', '') + u.search); });
    return (needle: string) => seen.filter((s) => s.includes(needle)).length;
  };

  test('dashboard figures are computed from the records, not made up', async ({ page }) => {
    await open(page, '/tutor/dashboard');
    await expect(main(page).getByRole('heading', { name: /Welcome, / })).toBeVisible();
    await expect(main(page)).toContainText('Verified');
    await expect(main(page)).toContainText('School tutor');
    await expect(kpi(page, 'My Courses')).toContainText('2');
    await expect(kpi(page, 'Total Students')).toContainText('2');
    await expect(kpi(page, 'Pending Evaluations')).toContainText('2'); // SUBMITTED + LATE_SUBMITTED; not the draft, not the evaluated one, not the DRAFT assignment
    await expect(kpi(page, 'Upcoming Classes')).toContainText('3');
    await expect(kpi(page, 'Classes Completed')).toContainText('4');
    await expect(main(page).getByRole('navigation', { name: 'Quick actions' }).getByRole('link', { name: 'Create Course' })).toHaveAttribute('href', '/tutor/courses/new');
    await expect(main(page).getByRole('navigation', { name: 'Quick actions' }).getByRole('link', { name: 'Schedule Class' })).toHaveAttribute('href', '/tutor/classes');
    await expect(page.getByRole('link', { name: 'Notifications, 2 unread' })).toHaveAttribute('href', '/tutor/notifications'); // the top bar's bell
    await expect(main(page).getByRole('link', { name: 'Open notifications (2 unread)' })).toHaveAttribute('href', '/tutor/notifications');
    await expect(main(page).getByRole('link', { name: 'Help' })).toHaveAttribute('href', '/contact');
    // The to-do list links to the existing modules.
    await expect(main(page).getByRole('region', { name: 'To do' }).getByRole('link', { name: /Assignments waiting for evaluation/ })).toHaveAttribute('href', '/tutor/assignments');
    const courses = await expand(page, 'My Courses');
    await expect(courses).toContainText('PUBLISHED');
    await expect(courses).toContainText('DRAFT');
    const recent = await expand(page, 'Recent Enrolments');
    await expect(recent.getByRole('listitem').first()).toContainText('Ravi Kumar'); // newest enrolment first
    await expect(recent.getByRole('listitem').first()).toContainText('Cell Biology');
    await expect(await expand(page, 'Recent Teaching Activity')).toContainText('Assignment evaluated');
  });

  test('a new tutor sees explained empty states, not zeros dressed as data', async ({ page }) => {
    await open(page, '/tutor/dashboard', { '/tutors/me/profile': { data: PROFILE([]) }, '/tutors/me/courses': { data: [] }, '/tutors/me/dashboard/summary': { data: EMPTY_SUMMARY }, '/tutors/me/students/roster': { data: rosterPage([], 0) }, '/students/me/notifications/unread-count': { data: { unreadCount: 0 } } });
    await expect(main(page).getByRole('region', { name: 'To do' })).toContainText('You are all caught up');
    await expect(await expand(page, 'My Courses')).toContainText('Start sharing your expertise with students.');
    await expect(await expand(page, 'My Students')).toContainText('No students are enrolled in your courses yet');
    await expect(await expand(page, 'Recent Enrolments')).toContainText('No enrolments on your courses yet');
    await expect(await expand(page, 'Recent Teaching Activity')).toContainText('No teaching activity yet');
  });

  test('an API failure shows a dash and an error, and never a zero', async ({ page }) => {
    await open(page, '/tutor/dashboard', { '/tutors/me/dashboard/summary': { status: 403, message: 'Assignments unavailable.' } });
    await expect(kpi(page, 'Total Students')).toContainText('—');
    await expect(kpi(page, 'Total Students')).not.toContainText(/\b0\b/);
    await expect(kpi(page, 'Pending Evaluations')).toContainText('—');
    await expect(await expand(page, 'Recent Enrolments')).toContainText('Access restricted'); // the shared error state's wording for a 403
  });

  test('detail cards are collapsed and fetch nothing until first opened; reopening costs nothing', async ({ page }) => {
    const count = hits(page);
    await open(page, '/tutor/dashboard');
    for (const t of ['My Courses', 'My Students', 'Student Performance Overview', 'Recent Enrolments', 'Recent Teaching Activity', 'Notifications & Announcements', 'Calendar']) {
      await expect(main(page).getByRole('button', { name: t, exact: true })).toHaveAttribute('aria-expanded', 'false');
    }
    await expect(main(page).getByRole('region', { name: /details$/ })).toHaveCount(0);
    expect(count('/students/roster')).toBe(0);
    expect(count('/communications')).toBe(0);
    expect(count('/students/me/notifications?')).toBe(0); // the list; the unread count is part of the header
    expect(count('/tutors/me/classes?tab=upcoming&limit=50')).toBe(0);
    await expand(page, 'My Students');
    await expect.poll(() => count('/students/roster')).toBe(1);
    // Close, reopen, and open it again in quick succession: one request in all, answered from the cache.
    const b = main(page).getByRole('button', { name: 'My Students', exact: true });
    await b.click(); await b.click(); await b.click(); await b.click();
    await expect(b).toHaveAttribute('aria-expanded', 'true');
    expect(count('/students/roster')).toBe(1);
    await expand(page, 'Student Performance Overview');
    await expect.poll(() => count('/students/roster')).toBe(2);
    expect(count('sort=attention')).toBe(1);
  });

  test('each card keeps its own state, and the choice is remembered', async ({ page }) => {
    await open(page, '/tutor/dashboard');
    await expand(page, 'Calendar');
    await expand(page, 'My Courses');
    await main(page).getByRole('button', { name: 'My Courses', exact: true }).click();
    await expect(main(page).getByRole('button', { name: 'Calendar', exact: true })).toHaveAttribute('aria-expanded', 'true');
    await page.reload();
    await expect(page.getByRole('status').filter({ hasText: /^Loading/ })).toHaveCount(0, { timeout: 20000 });
    await expect(main(page).getByRole('button', { name: 'Calendar', exact: true })).toHaveAttribute('aria-expanded', 'true');
    await expect(main(page).getByRole('button', { name: 'My Courses', exact: true })).toHaveAttribute('aria-expanded', 'false');
    await expect(main(page).getByRole('button', { name: 'My Students', exact: true })).toHaveAttribute('aria-expanded', 'false');
  });

  test('one card failing does not affect the others, and it can be retried', async ({ page }) => {
    let fail = true;
    await open(page, '/tutor/dashboard');
    await page.route('**/api/v1/tutors/me/students/roster*', (route) => fail
      ? route.fulfill({ status: 503, json: { data: null, error: { code: 'X', message: 'Roster unavailable.' } } })
      : route.fulfill({ status: 200, json: { data: rosterPage(), meta: {}, error: null } }));
    const students = await expand(page, 'My Students');
    await expect(students).toContainText('Temporarily unavailable', { timeout: 20000 }); // after the shared retries
    await expect(await expand(page, 'Recent Enrolments')).toContainText('Ravi Kumar');
    await expect(kpi(page, 'Total Students')).toContainText('2');
    fail = false;
    await students.getByRole('button', { name: /retry|try again/i }).click();
    await expect(students).toContainText('Ravi Kumar');
  });

  test('today’s classes: the period tabs ask only for what they show', async ({ page }) => {
    const iso = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString();
    const item = (id: string, title: string, h: number) => ({
      id, title, description: null, courseId: 'c1', courseTitle: 'Algebra Basics', bookingType: 'PRIVATE', deliveryFormat: 'ONLINE', tutor: { id: 't1', name: 'Meera' }, student: { id: 's1', name: 'Ravi Kumar' },
      startAt: iso(h), endAt: iso(h + 1), timezone: 'UTC', status: 'SCHEDULED', cancellationReason: null, inProgress: false, awaitingReview: false, hasMeetingLink: false, meetingUrl: null,
      canJoin: false, joinOpensAt: iso(h - 1), canReschedule: false, canCancel: false, canComplete: false, canEditLink: false,
    });
    const count = hits(page);
    await mockApi(page, 'TUTOR', FULL);
    await page.route('**/api/v1/tutors/me/classes?*', (route) => {
      const tab = new URL(route.request().url()).searchParams.get('tab');
      const items = tab === 'today' ? [item('k1', 'Algebra today', 2)] : [item('k2', 'Biology tomorrow', 26), item('k3', 'Chemistry next month', 24 * 20)];
      return route.fulfill({ status: 200, json: { data: { items, total: items.length, page: 1, limit: 5 }, meta: {}, error: null } });
    });
    await page.goto('/tutor/dashboard');
    const panel = main(page).getByRole('tabpanel');
    await expect(panel).toContainText('Algebra today');
    expect(count('tab=upcoming')).toBe(0);
    await main(page).getByRole('tab', { name: 'Upcoming' }).click();
    await expect(panel).toContainText('Chemistry next month');
    await main(page).getByRole('tab', { name: 'This Week' }).click();
    await expect(panel).toContainText('Biology tomorrow');
    await expect(panel).not.toContainText('Chemistry next month'); // beyond seven days
    await expect(main(page).getByRole('tab', { name: 'This Week' })).toHaveAttribute('aria-selected', 'true');
  });

  // --- Parent & Student Communication Centre ---------------------------------------------------------------------
  const TEMPLATES = {
    feeTemplates: [{ id: 'FEE_REMINDER_GENERIC', label: 'Fee payment reminder', title: 'Fee payment reminder', message: 'This is a friendly reminder to check the fee payment status for {student}.' }],
    limits: { maxStudents: 50, titleMax: 120, messageMax: 1000, dailyLimit: 300 },
    fees: { amountsAvailable: false, reason: 'Outstanding fee amounts are not available to tutors; reminders carry no amount.' },
    channels: { inApp: true, push: 'Sent to parents who have a registered device', email: 'NOT_CONFIGURED' },
  };
  const RECIPIENTS = { items: [{ studentId: 's1000000-aaaa', name: 'Ravi Kumar', eligibleParents: 1 }, { studentId: 's2000000-aaaa', name: 'Asha Rao', eligibleParents: 1 }, { studentId: 's3000000-aaaa', name: 'Neha Das', eligibleParents: 0 }], total: 3, page: 1, pageSize: 10 };
  const commsApi = async (page: Page, sent: Record<string, unknown>[], reply: (body: Record<string, unknown>) => { status: number; json: unknown }) => {
    await page.route('**/api/v1/tutors/me/communications/**', (route) => {
      const u = new URL(route.request().url());
      const ok = (data: unknown) => route.fulfill({ status: 200, json: { data, meta: {}, error: null } });
      if (u.pathname.endsWith('/templates')) return ok(TEMPLATES);
      if (u.pathname.endsWith('/recipients')) return ok(RECIPIENTS);
      if (u.pathname.endsWith('/published-results')) return ok([{ examinationId: 'e1', title: 'Unit test', publishedAt: '2026-06-01T10:00:00Z', marksObtained: 87, totalMarks: 100, percentage: 87 }]);
      if (u.pathname.endsWith('/history')) return ok({ items: [{ id: 'h1', sentAt: '2026-06-02T10:00:00Z', category: 'CUSTOM', channel: 'IN_APP', studentId: 's1000000-aaaa', studentName: 'Ravi Kumar', guardianUserId: 'g1', relatedReference: null, status: 'DELIVERED', failureReason: null }], total: 1, page: 1, pageSize: 10 });
      if (u.pathname.endsWith('/send')) {
        const body = route.request().postDataJSON() as Record<string, unknown>;
        sent.push(body);
        const r = reply(body);
        return route.fulfill({ status: r.status, json: r.json });
      }
      return route.fulfill({ status: 404, json: { data: null, error: { code: 'X', message: 'Not mocked' } } });
    });
  };
  const centre = (page: Page) => main(page).getByRole('region', { name: 'Parent and student communication' });
  const delivered = (body: Record<string, unknown>) => ({
    status: 200,
    json: { data: { requestId: body.requestId, summary: { recipients: (body.studentIds as string[]).length, delivered: (body.studentIds as string[]).length, alreadySent: 0, suppressed: 0, failed: 0, skipped: 0 },
      results: (body.studentIds as string[]).map((studentId) => ({ studentId, guardianUserId: 'g1', status: 'DELIVERED', failureReason: null })) }, meta: {}, error: null },
  });

  test('communication centre: nothing is requested until an action is chosen; fee reminder carries no amount', async ({ page }) => {
    const sent: Record<string, unknown>[] = [];
    const count = hits(page);
    await open(page, '/tutor/dashboard');
    await commsApi(page, sent, delivered);
    await expect(centre(page)).toBeVisible();
    expect(count('/communications')).toBe(0);
    await centre(page).getByRole('button', { name: /Fee Reminder/ }).click();
    const form = centre(page).getByRole('form', { name: 'Fee reminder' });
    await expect(form.getByLabel('Message')).toHaveValue(/friendly reminder/);
    await expect(form).toContainText('Email is not configured yet');
    // A parent-less student cannot be chosen.
    await expect(form.getByLabel('Neha Das')).toBeDisabled();
    await expect(form).toContainText('No parent can be messaged');
    await form.getByLabel('Ravi Kumar').check();
    await expect(form.getByLabel('Preview')).toContainText('fee payment status for Ravi Kumar'); // {student} filled in
    // Stating an amount is refused before anything is sent.
    await form.getByLabel('Message').fill('Please pay ₹5000 now');
    await expect(form.getByRole('button', { name: 'Send' })).toBeDisabled();
    await expect(form).toContainText('cannot state an amount');
    await form.getByLabel('Message').fill('A friendly reminder for {student}.');
    await form.getByRole('button', { name: 'Send' }).click();
    await expect(centre(page).getByRole('status')).toContainText('1 delivered');
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ type: 'FEE_REMINDER', studentIds: ['s1000000-aaaa'], message: 'A friendly reminder for {student}.' });
    expect(sent[0].requestId).toMatch(/^[0-9a-f-]{36}$/);
    expect(sent[0]).not.toHaveProperty('confirmBulk');
    expect(JSON.stringify(sent[0])).not.toMatch(/₹|amount/i);
  });

  test('communication centre: bulk sends need confirmation; a retry repeats the request ID, an edit does not', async ({ page }) => {
    const sent: Record<string, unknown>[] = [];
    let n = 0;
    await open(page, '/tutor/dashboard');
    await commsApi(page, sent, (b) => (++n === 1 ? { status: 503, json: { data: null, error: { code: 'X', message: 'Messaging is busy.' } } } : delivered(b)));
    await centre(page).getByRole('button', { name: /Custom Notification/ }).click();
    const form = centre(page).getByRole('form', { name: 'Custom notification' });
    await form.getByLabel('Ravi Kumar').check();
    await form.getByLabel('Asha Rao').check();
    await form.getByLabel('Title').fill('Holiday');
    await form.getByLabel('Message').fill('No class on Friday.');
    const send = form.getByRole('button', { name: 'Send' });
    await expect(send).toBeDisabled(); // two students and no confirmation
    await form.getByLabel(/I confirm sending this to the parents of 2 students/).check();
    await send.click();
    await expect(form.getByRole('alert')).toContainText('The service is unavailable right now');
    await form.getByRole('button', { name: 'Try again' }).click();
    await expect(centre(page).getByRole('status')).toContainText('2 delivered');
    expect(sent).toHaveLength(2);
    expect(sent[0]).toMatchObject({ type: 'CUSTOM', confirmBulk: true, title: 'Holiday' });
    expect(sent[1].requestId).toBe(sent[0].requestId); // same request: the server will not send twice
  });

  test('communication centre: an edited message is a new request, and an assessment report names a published result', async ({ page }) => {
    const sent: Record<string, unknown>[] = [];
    await open(page, '/tutor/dashboard');
    await commsApi(page, sent, () => ({ status: 403, json: { data: null, error: { code: 'X', message: 'These students are not assigned to you.' } } }));
    await centre(page).getByRole('button', { name: /Assessment Report/ }).click();
    const form = centre(page).getByRole('form', { name: 'Assessment report' });
    await form.getByLabel('Ravi Kumar').check();
    await expect(form.getByRole('button', { name: 'Send' })).toBeDisabled(); // no assessment chosen yet
    await form.getByLabel('Published assessment').selectOption('e1');
    await expect(form.getByLabel('Preview')).toContainText('Ravi Kumar scored 87 out of 100 (87%) in Unit test.');
    await form.getByRole('button', { name: 'Send' }).click();
    await expect(form.getByRole('alert')).toContainText('These students are not assigned to you.'); // the server's refusal is shown
    await form.getByLabel('Note to add (optional)').fill('Well done.');
    await form.getByRole('button', { name: /Send|Try again/ }).click();
    await expect.poll(() => sent.length).toBe(2);
    expect(sent[0]).toMatchObject({ type: 'ASSESSMENT_REPORT', examinationId: 'e1' });
    expect(sent[1].requestId).not.toBe(sent[0].requestId);
  });

  test('dashboard is operable by keyboard and stays inside the screen with everything open at 360px', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    const sent: Record<string, unknown>[] = [];
    await open(page, '/tutor/dashboard');
    await commsApi(page, sent, delivered);
    const students = main(page).getByRole('button', { name: 'My Students', exact: true });
    await students.focus();
    await page.keyboard.press('Enter');
    await expect(students).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Space');
    await expect(students).toHaveAttribute('aria-expanded', 'false');
    for (const t of ['My Courses', 'My Students', 'Student Performance Overview', 'Recent Enrolments', 'Recent Teaching Activity', 'Notifications & Announcements', 'Calendar']) await expand(page, t);
    await centre(page).getByRole('button', { name: /Assessment Report/ }).click();
    await centre(page).getByLabel('Ravi Kumar').check();
    await centre(page).getByLabel('Asha Rao').check();
    await centre(page).getByRole('button', { name: 'Sent history' }).click();
    await expect(centre(page).getByLabel('Sent history')).toContainText('Ravi Kumar');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  });

  test('evidence screenshots', async ({ page }) => {
    test.skip(!process.env.E2E_EVIDENCE, 'set E2E_EVIDENCE=1 to write the screenshots');
    const dir = '../../docs/evidence/EDU-TUTOR-DASHBOARD-OPTIMIZATION-001';
    const sent: Record<string, unknown>[] = [];
    await page.setViewportSize({ width: 1366, height: 900 });
    await open(page, '/tutor/dashboard');
    await commsApi(page, sent, delivered);
    await page.screenshot({ path: `${dir}/01-desktop-collapsed.png`, fullPage: true });
    for (const t of ['My Courses', 'My Students', 'Recent Enrolments', 'Calendar']) await expand(page, t);
    await page.screenshot({ path: `${dir}/02-desktop-expanded.png`, fullPage: true });
    await centre(page).getByRole('button', { name: /Fee Reminder/ }).click();
    await centre(page).getByLabel('Ravi Kumar').check();
    await centre(page).getByLabel('Asha Rao').check();
    await centre(page).scrollIntoViewIfNeeded();
    await centre(page).screenshot({ path: `${dir}/03-communication-fee-reminder.png` });
    await centre(page).getByLabel(/I confirm sending/).check();
    await centre(page).getByRole('button', { name: 'Send' }).click();
    await expect(centre(page).getByRole('status')).toContainText('2 delivered');
    await centre(page).screenshot({ path: `${dir}/04-communication-sent.png` });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload();
    await expect(page.getByRole('status').filter({ hasText: /^Loading/ })).toHaveCount(0, { timeout: 20000 });
    await page.screenshot({ path: `${dir}/05-mobile.png`, fullPage: true });
  });

  test('communication centre: history shows status and is read only when opened', async ({ page }) => {
    const sent: Record<string, unknown>[] = [];
    const count = hits(page);
    await open(page, '/tutor/dashboard');
    await commsApi(page, sent, delivered);
    expect(count('/communications/history')).toBe(0);
    await centre(page).getByRole('button', { name: 'Sent history' }).click();
    await expect(centre(page).getByLabel('Sent history')).toContainText('Custom notification · Ravi Kumar');
    await expect(centre(page).getByLabel('Sent history')).toContainText('Delivered to the parent’s inbox');
    expect(count('/communications/history')).toBe(1);
  });

  test('courses: search, subject, status and sort', async ({ page }) => {
    await open(page, '/tutor/courses');
    const items = main(page).getByRole('list', { name: 'Your courses' }).getByRole('listitem');
    await expect(items.first()).toContainText('Algebra Basics'); // name order
    await main(page).getByLabel('Sort by').selectOption('students');
    await expect(items.first()).toContainText('Cell Biology'); // 5 students > 2
    await main(page).getByLabel('Subject').selectOption('Mathematics');
    await expect(items).toHaveCount(1);
    await main(page).getByLabel('Subject').selectOption('');
    await main(page).getByLabel('Status').selectOption('DRAFT');
    await expect(items).toHaveCount(1);
    await expect(items.first()).toContainText('Cell Biology');
    await main(page).getByLabel('Search by title').fill('zzz');
    await expect(main(page).getByText('No courses match these filters')).toBeVisible();
  });

  test('students: named where known, filtered by course, detail opens, and the limits are stated', async ({ page }) => {
    await mockApi(page, 'TUTOR', FULL);
    // The API filters; this stands in for it so the page's own behaviour (what it asks for and shows) is what is tested.
    await page.route('**/api/v1/tutors/me/students/roster*', (route) => {
      const courseId = new URL(route.request().url()).searchParams.get('courseId');
      const items = courseId === 'c2' ? ROSTER_ITEMS.slice(0, 1).map((i) => ({ ...i, courses: i.courses.filter((c) => c.courseId === 'c2') })) : ROSTER_ITEMS;
      return route.fulfill({ status: 200, json: { data: rosterPage(items), meta: {}, error: null } });
    });
    await page.goto('/tutor/students');
    await expect(page.getByRole('status').filter({ hasText: /^Loading/ })).toHaveCount(0, { timeout: 20000 });
    await expect(main(page).getByRole('row')).toHaveCount(3);
    await expect(main(page).getByRole('row').nth(2)).not.toContainText('Not enough data'); // no overall score is shown any more
    await main(page).getByLabel('Course', { exact: true }).selectOption('c2');
    await expect(main(page).getByRole('row')).toHaveCount(2); // header + the one student in Cell Biology
    await expect(main(page).getByRole('row').nth(1)).toContainText('Ravi Kumar');
    await expect(main(page).getByRole('row').nth(1)).toContainText('1 of 4 lessons');
    await expect(main(page)).toContainText('no contact details');
    await main(page).getByRole('link', { name: 'View student' }).click();
    await expect(main(page).getByRole('heading', { name: 'Ravi Kumar' })).toBeVisible();
    await expect(page).toHaveURL(/\/tutor\/students\/s1000000-aaaa/);
    await expect(main(page)).toContainText('Course progress');
    await expect(main(page)).toContainText('40%');
  });

  test('a student outside the tutor’s scope is refused with the API’s message', async ({ page }) => {
    await open(page, '/tutor/students/other', { '/analytics/tutors/me/students/other': { status: 403, message: 'Student is outside your assigned academic scope.' } });
    await expect(main(page)).toContainText('outside your assigned academic scope');
  });

  test('class figures come from the class records', async ({ page }) => {
    await open(page, '/tutor/classes');
    for (const [label, value] of [['Today’s classes', '0'], ['Upcoming classes', '3'], ['Completed classes', '4'], ['Cancelled classes', '1']]) {
      await expect(card(page, label)).toContainText(value);
    }
  });

  test('class figures that cannot be loaded show a dash and the error, never a zero', async ({ page }) => {
    await open(page, '/tutor/classes', { '/tutors/me/classes/summary': { status: 403, message: 'Classes unavailable.' } });
    for (const label of ['Today’s classes', 'Upcoming classes', 'Completed classes', 'Cancelled classes']) {
      await expect(card(page, label)).toContainText('—');
      await expect(card(page, label)).not.toContainText(/\b0\b/);
    }
    await expect(main(page)).toContainText('Unable to load class history. Please try again.');
  });

  test('assignments: the evaluation dashboard counts submissions and links to the queue', async ({ page }) => {
    await open(page, '/tutor/assignments');
    await expect(card(page, 'Pending evaluations')).toContainText('2'); // SUBMITTED + LATE_SUBMITTED
    await expect(card(page, 'Evaluated submissions')).toContainText('1');
    await expect(card(page, 'Revision requested')).toContainText('0');
    await expect(main(page).getByRole('row').filter({ hasText: 'Quadratics' })).toContainText('Algebra Basics');
    await expect(main(page).getByRole('row').filter({ hasText: 'Draft task' })).toHaveCount(0);
    await main(page).getByRole('link', { name: /Pending evaluations/ }).click();
    await expect(page).toHaveURL(/\/tutor\/assignments\/pending/);
    await expect(main(page).getByRole('link', { name: /^Review / })).toHaveCount(2);
  });

  test('profile shows real fields and offers no verification or role controls', async ({ page }) => {
    await open(page, '/tutor/profile');
    await expect(main(page).getByRole('heading', { name: 'Dr Meera Nair' })).toBeVisible();
    await expect(main(page)).toContainText('meera@example.test');
    await expect(main(page)).toContainText('10 years');
    await expect(main(page)).toContainText('Ten years teaching.');
    await expect(main(page)).toContainText('Mathematics, Biology');
    await expect(main(page).getByRole('textbox')).toHaveCount(0);
    await expect(main(page).getByRole('combobox')).toHaveCount(0);
  });

  test('profile fails visibly when the API does', async ({ page }) => {
    await mockApi(page, 'TUTOR', { ...FULL, '/tutors/me/profile': { status: 403, message: 'Not allowed.' } });
    await page.goto('/tutor/profile');
    await expect(main(page)).toContainText('Not allowed.', { timeout: 20000 });
  });

  test('sidebar: Earnings is disabled, notifications bell shows the unread count', async ({ page }) => {
    await open(page, '/tutor/dashboard');
    const nav = page.getByRole('navigation', { name: 'Tutor navigation' });
    await expect(nav.getByRole('link', { name: /Earnings/ })).toHaveCount(0);
    await expect(nav.locator('[aria-disabled="true"]')).toContainText('Earnings');
    await expect(page.getByRole('link', { name: 'Notifications, 2 unread' })).toHaveAttribute('href', '/tutor/notifications');
  });

  test('role protection and session expiry', async ({ page, browser }) => {
    for (const role of ['STUDENT', 'PARENT', 'SUPER_ADMIN']) {
      const ctx = await browser.newContext();
      const p = await ctx.newPage();
      await mockApi(p, role);
      await p.goto('/tutor/dashboard');
      await expect(p).not.toHaveURL(/\/tutor\//);
      await ctx.close();
    }
    await mockApi(page, null);
    await page.goto('/tutor/students');
    await expect(page).toHaveURL(/\/login\?next=/);
  });

  for (const path of ['/tutor/dashboard', '/tutor/profile', '/tutor/courses', '/tutor/students', '/tutor/students/s1000000-aaaa', '/tutor/classes', '/tutor/assignments', '/tutor/notifications']) {
    for (const width of [360, 768, 1280]) {
      test(`no horizontal overflow at ${width}px on ${path}`, async ({ page }) => {
        await page.setViewportSize({ width, height: 800 });
        await open(page, path, { '/tutors/me/availability/calendar': { data: { availableSlots: [], pendingLeave: [] } } });
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
      });
    }
  }
});


test.describe('tutor courses', () => {
  type Hit = { method: string; path: string; body: any };
  const course = (id: string, name: string, over: Record<string, unknown> = {}) => ({ id, courseName: name, shortDescription: `About ${name}`, subjectName: 'Mathematics', educationLevelName: 'Level 7', difficultyLevel: 'BEGINNER', status: 'PUBLISHED', courseCode: 'C1', ...over });
  const version = (n: number, status: string) => ({ id: `v${n}`, courseId: 'c1', versionNumber: n, changeSummary: null, status, publishedAt: status === 'PUBLISHED' ? '2026-05-01T00:00:00Z' : null, createdAt: '2026-04-01T00:00:00Z' });
  const resource = (id: string, title: string, over: Record<string, unknown> = {}) => ({ id, resourceType: 'PDF', title, description: null, storageKey: 'k', externalUrl: null, mimeType: 'application/pdf', fileSizeBytes: 2048, scanStatus: 'CLEAN', accessLevel: 'ENROLLED', status: 'DRAFT', createdAt: '2026-04-02T00:00:00Z', ...over });
  const lesson = (id: string, moduleId: string, title: string, seq: number, resources: unknown[] = []) => ({ id, moduleId, title, description: null, lessonType: 'TEXT', sequenceNumber: seq, durationMinutes: 10, isPreview: false, isMandatory: true, learningObjectives: ['Know it'], status: 'DRAFT', resources });
  const link = (lessonId: string, r: ReturnType<typeof resource>) => ({ id: `k-${lessonId}-${r.id}`, lessonId, resourceId: r.id, displayOrder: 1, isDownloadable: false, resource: r });
  const PDF = resource('r1', 'Worksheet');
  const SECRET = resource('r2', 'Answer key', { accessLevel: 'TUTOR_ONLY' });
  const RAW = resource('r3', 'Unscanned notes', { scanStatus: 'PENDING' });
  const tree = (versionId: string, status: string) => ({
    version: { ...version(1, status), id: versionId },
    modules: [
      { id: 'm1', courseVersionId: versionId, title: 'Algebra', description: 'Start here', sequenceNumber: 1, estimatedDurationMinutes: 30, status, lessons: [lesson('l1', 'm1', 'Variables', 1, [link('l1', PDF), link('l1', SECRET), link('l1', RAW)]), lesson('l2', 'm1', 'Equations', 2)] },
      { id: 'm2', courseVersionId: versionId, title: 'Geometry', description: null, sequenceNumber: 2, estimatedDurationMinutes: 0, status, lessons: [] },
    ],
  });
  const PROFILE = (ids: string[]) => ({
    profile: { id: 'tp1', professionalDisplayName: 'Dr Nair', verificationStatus: 'VERIFIED', profileCompletionPercentage: 50 }, categories: [], qualifications: [], experiences: [], languages: [],
    expertise: ids.map((courseId, i) => ({ id: `x${i}`, subjectId: 's', courseId, educationLevelId: null })),
  });
  const learner = (id: string) => ({ studentId: id, hasSufficientData: true, overallPerformanceScore: 60, overallCategory: 'ON_TRACK', courseCompletionPercentage: 25, totalCoursesEnrolled: 1 });

  async function start(page: Page, versions: unknown[] = [version(1, 'PUBLISHED')], over: Record<string, (h: Hit) => Reply | undefined> = {}, role = 'TUTOR') {
    const hits: Hit[] = [];
    await page.addInitScript(() => localStorage.setItem('edu.session', '1'));
    await page.route('**/api/v1/**', async (route) => {
      const req = route.request();
      const path = new URL(req.url()).pathname.replace('/api/v1', '');
      const query = new URL(req.url()).search;
      const hit: Hit = { method: req.method(), path, body: req.postData() ? JSON.parse(req.postData()!) : undefined };
      hits.push(hit);
      let reply = over[`${hit.method} ${path}`]?.(hit);
      if (!reply) {
        const draftTree = versions.some((v: any) => v.status === 'DRAFT') ? tree('v2', 'DRAFT') : tree('v1', 'PUBLISHED');
        if (path === '/identity/refresh') reply = { data: auth(role) };
        else if (path === '/tutors/me/profile') reply = { data: PROFILE(['c1']) };
        else if (path === '/tutors/me/courses') reply = { data: [{ courseId: 'c1', title: 'Algebra Basics', status: 'PUBLISHED', updatedAt: '2026-06-02T10:00:00Z', enrolledCount: 2 }] };
        else if (path === '/tutors/me/students') reply = { data: [] };
        else if (path === '/courses/c1') reply = { data: course('c1', 'Algebra Basics', { moduleCount: 2, lessonCount: 2 }) };
        else if (path === '/courses/c9') reply = { data: course('c9', 'Not mine') };
        else if (path === '/courses/c1/versions') reply = { data: versions };
        else if (path === '/courses/c1/content') reply = { data: query.includes('versionId=v2') ? tree('v2', 'DRAFT') : tree('v1', 'PUBLISHED') };
        else if (path === '/analytics/tutors/me/course-learners') reply = { data: { courses: [{ courseId: 'c1', learnerCount: 2, studentIds: ['aaaa1111-x', 'bbbb2222-y'] }] } };
        else if (path === '/analytics/tutors/me/courses/c1') reply = { data: { courseId: 'c1', learnerCount: 2, learners: [learner('aaaa1111-x'), learner('bbbb2222-y')] } };
        else if (path === '/analytics/tutors/me/students') reply = { data: [learner('aaaa1111-x'), learner('bbbb2222-y')] };
        else if (path === '/resources') reply = { data: [PDF, SECRET, RAW] };
        else if (path === '/assignments') reply = { data: [{ id: 'a1', title: 'Homework 1', status: 'PUBLISHED', dueAt: null }, { id: 'a2', title: 'Hidden draft', status: 'DRAFT', dueAt: null }] };
        else if (path === '/students/me/notifications') reply = { data: { unreadCount: 0, notifications: [] } };
        else if (hit.method !== 'GET') reply = { data: { id: 'new1' } };
        else reply = { status: 404, message: 'Not mocked' };
        void draftTree;
      }
      const status = reply.status ?? 200;
      await route.fulfill({ status, json: status < 400 ? { data: reply.data, meta: {}, error: null } : { data: null, error: { code: 'X', message: reply.message ?? 'Failed' } } });
    });
    return hits;
  }
  const settle = async (page: Page, path: string) => {
    await page.goto(path);
    await expect(page.getByRole('status').filter({ hasText: /^Loading/ })).toHaveCount(0, { timeout: 20000 });
  };
  const main = (page: Page) => page.getByRole('main');
  const DRAFT = [version(1, 'PUBLISHED'), version(2, 'DRAFT')];

  test('a course that is not linked to the tutor is refused and no content call is made', async ({ page }) => {
    const hits = await start(page);
    for (const tab of ['', '/curriculum', '/materials', '/students', '/preview']) {
      await settle(page, `/tutor/courses/c9${tab}`);
      await expect(main(page)).toContainText('This course is not available to you');
    }
    expect(hits.filter((h) => h.method !== 'GET' && !h.path.startsWith('/identity/'))).toEqual([]);
    expect(hits.some((h) => h.path.includes('/courses/c9/') || h.path.startsWith('/analytics/tutors/me/courses/c9'))).toBe(false);
  });

  test('course details: counts from the API, and a failed source shows a dash not zero', async ({ page }) => {
    await start(page, [version(1, 'PUBLISHED')], { 'GET /analytics/tutors/me/courses/c1': () => ({ status: 403, message: 'Students unavailable.' }) });
    await settle(page, '/tutor/courses/c1');
    const stat = (label: string) => main(page).getByText(label, { exact: true }).locator('xpath=ancestor::div[contains(@class,"rounded-2xl")][1]');
    await expect(stat('Modules')).toContainText('2');
    await expect(stat('Lessons')).toContainText('2');
    await expect(stat('Teaching materials')).toContainText('3'); // distinct materials attached, including tutor-only and unscanned
    await expect(stat('Enrolled students')).toContainText('—');
    await expect(stat('Enrolled students')).not.toContainText(/\b0\b/);
    await expect(main(page)).toContainText('stores no thumbnail, category or assigned-tutor name');
  });

  test('curriculum: a published-only course is read-only and offers a draft copy that clones it', async ({ page }) => {
    const hits = await start(page);
    await settle(page, '/tutor/courses/c1/curriculum');
    await expect(main(page)).toContainText('Published version 1 is read-only');
    await expect(main(page).getByRole('button', { name: /Add module|Delete|Edit module/ })).toHaveCount(0);
    await main(page).getByRole('button', { name: 'Create draft to edit' }).click();
    await expect.poll(() => hits.find((h) => h.method === 'POST' && h.path === '/courses/c1/versions')?.body).toMatchObject({ cloneFromVersionId: 'v1' });
  });

  test('curriculum: an empty course and an in-review version', async ({ page }) => {
    await start(page, [], {});
    await settle(page, '/tutor/courses/c1/curriculum');
    await expect(main(page)).toContainText('no content version yet');
    await expect(main(page).getByRole('button', { name: 'Start a draft' })).toBeVisible();
    const p2 = await page.context().newPage();
    await start(p2, [version(1, 'PUBLISHED'), version(2, 'IN_REVIEW')]);
    await settle(p2, '/tutor/courses/c1/curriculum');
    await expect(p2.getByRole('main')).toContainText('in review');
    await expect(p2.getByRole('main').getByRole('button', { name: /Add module|Delete/ })).toHaveCount(0);
  });

  test('curriculum: validation blocks the request; success appears only after the API confirms; a conflict shows its message', async ({ page }) => {
    const hits = await start(page, DRAFT, { 'POST /courses/c1/modules': (h) => (h.body.title === 'Conflict' ? { status: 409, message: 'Version is immutable.' } : undefined) });
    await settle(page, '/tutor/courses/c1/curriculum');
    await main(page).getByRole('button', { name: 'Add module' }).click();
    const form = main(page).getByRole('form', { name: 'Module' });
    await form.getByRole('button', { name: 'Add module' }).click();
    await expect(form.getByText('Enter a module title.')).toBeVisible();
    expect(hits.filter((h) => h.method === 'POST' && h.path.startsWith('/courses/'))).toHaveLength(0);
    await form.getByLabel('Module title').fill('Conflict');
    await form.getByRole('button', { name: 'Add module' }).click();
    await expect(form.getByRole('alert').filter({ hasText: 'Version is immutable.' })).toBeVisible();
    await expect(main(page).getByRole('form', { name: 'Module' })).toBeVisible(); // still open: nothing was saved
    await form.getByLabel('Module title').fill('Probability');
    await form.getByLabel('Estimated minutes').fill('20');
    await form.getByRole('button', { name: 'Add module' }).click();
    await expect.poll(() => hits.filter((h) => h.method === 'POST' && h.path === '/courses/c1/modules').pop()?.body).toEqual({ title: 'Probability', estimatedDurationMinutes: 20 });
  });

  test('curriculum: edit sends only the changed fields; move sends a position; lesson reorder is off', async ({ page }) => {
    const hits = await start(page, DRAFT);
    await settle(page, '/tutor/courses/c1/curriculum');
    await main(page).getByRole('button', { name: 'Edit module Algebra' }).click();
    await main(page).getByRole('form', { name: 'Module' }).getByLabel('Module title').fill('Algebra I');
    await main(page).getByRole('form', { name: 'Module' }).getByRole('button', { name: 'Save module' }).click();
    await expect(main(page).getByText('Module saved.')).toBeVisible();
    expect(hits.find((h) => h.method === 'PATCH' && h.path === '/modules/m1')!.body).toEqual({ title: 'Algebra I' });
    await main(page).getByRole('button', { name: 'Move module Geometry up' }).click();
    await expect(main(page).getByText('Module order updated.')).toBeVisible();
    expect(hits.find((h) => h.path === '/modules/m2/reorder')!.body).toEqual({ sequenceNumber: 1 });
    await expect(main(page).getByRole('button', { name: 'Move module Algebra up' })).toBeDisabled(); // first item
    await expect(main(page).getByRole('button', { name: /Lesson order for Variables/ })).toBeDisabled();
  });

  test('curriculum: deleting asks first; cancel sends nothing; a refused delete is reported and the item stays', async ({ page }) => {
    const hits = await start(page, DRAFT, { 'DELETE /lessons/l2': () => ({ status: 409, message: 'Students have progress on this lesson.' }) });
    await settle(page, '/tutor/courses/c1/curriculum');
    await main(page).getByRole('button', { name: 'Delete module Geometry' }).click();
    await expect(page.getByRole('alertdialog')).toContainText('together with all of its lessons');
    await page.getByRole('alertdialog').getByRole('button', { name: 'Cancel' }).click();
    expect(hits.filter((h) => h.method === 'DELETE')).toHaveLength(0);
    await main(page).getByRole('button', { name: 'Delete lesson Equations' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
    await expect(page.getByRole('alertdialog').getByRole('alert')).toContainText('Students have progress on this lesson.');
    await page.getByRole('alertdialog').getByRole('button', { name: 'Cancel' }).click();
    await expect(main(page)).toContainText('Equations');
  });

  test('materials: metadata, access level, upload explained, edit sends only changes, attach and detach', async ({ page }) => {
    const hits = await start(page, DRAFT);
    await settle(page, '/tutor/courses/c1/materials');
    await expect(main(page)).toContainText('Uploading files is not available yet');
    await expect(main(page).locator('input[type="file"]')).toHaveCount(0);
    const row = main(page).getByRole('listitem').filter({ hasText: 'Worksheet' });
    await expect(row).toContainText('2 KB');
    await expect(row).toContainText('Algebra › Variables');
    await expect(main(page).getByRole('listitem').filter({ hasText: 'Unscanned notes' })).toContainText('Awaiting scan');
    await expect(main(page).getByRole('listitem').filter({ hasText: 'Answer key' })).toContainText('Tutors only');
    await row.getByRole('button', { name: /Edit details of Worksheet/ }).click();
    await row.getByLabel('Title').fill('Worksheet 2');
    await row.getByRole('button', { name: 'Save material' }).click();
    await expect(main(page).getByText('Material saved.')).toBeVisible();
    expect(hits.find((h) => h.method === 'PATCH' && h.path === '/resources/r1')!.body).toEqual({ title: 'Worksheet 2' });
    await main(page).getByLabel('Search by title').fill('zzz');
    await expect(main(page).getByText('No materials match these filters')).toBeVisible();
  });

  test('materials: read-only without a draft, and an empty library is explained', async ({ page }) => {
    await start(page, [version(1, 'PUBLISHED')], { 'GET /resources': () => ({ data: [] }) });
    await settle(page, '/tutor/courses/c1/materials');
    await expect(main(page)).toContainText('You have no teaching materials');
    const p2 = await page.context().newPage();
    await start(p2, [version(1, 'PUBLISHED')]);
    await settle(p2, '/tutor/courses/c1/materials');
    await expect(p2.getByRole('main')).toContainText('needs a draft version');
    await expect(p2.getByRole('main').getByRole('button', { name: 'Add to lesson' })).toHaveCount(0);
  });

  test('students tab: authorised list, search, empty state and failure', async ({ page }) => {
    await start(page);
    await settle(page, '/tutor/courses/c1/students');
    await expect(main(page).getByRole('row')).toHaveCount(3);
    await main(page).getByLabel('Search by name or student ID').fill('bbbb');
    await expect(main(page).getByRole('row')).toHaveCount(2);
    const p2 = await page.context().newPage();
    await start(p2, undefined, { 'GET /analytics/tutors/me/courses/c1': () => ({ data: { courseId: 'c1', learnerCount: 0, learners: [] } }) });
    await settle(p2, '/tutor/courses/c1/students');
    await expect(p2.getByRole('main')).toContainText('No students are enrolled in this course yet');
    const p3 = await page.context().newPage();
    await start(p3, undefined, { 'GET /analytics/tutors/me/courses/c1': () => ({ status: 403, message: 'Not your course.' }) });
    await settle(p3, '/tutor/courses/c1/students');
    await expect(p3.getByRole('main')).toContainText('Not your course.');
  });

  test('preview shows the published version only, hides restricted and unscanned materials, and writes nothing', async ({ page }) => {
    const hits = await start(page, DRAFT);
    await settle(page, '/tutor/courses/c1/preview');
    await expect(main(page).getByRole('note')).toContainText('published version 1');
    await expect(main(page)).toContainText('Module 1: Algebra');
    await expect(main(page)).toContainText('Worksheet');
    await expect(main(page)).not.toContainText(/Answer key|Unscanned notes|Hidden draft/);
    await expect(main(page)).toContainText('Homework 1');
    expect(hits.filter((h) => h.method !== 'GET' && !h.path.startsWith('/identity/'))).toEqual([]);
    const p2 = await page.context().newPage();
    await start(p2, [version(2, 'DRAFT')]);
    await settle(p2, '/tutor/courses/c1/preview');
    await expect(p2.getByRole('main')).toContainText('Nothing to preview yet');
  });

  test('other roles and anonymous visitors are turned away from course pages', async ({ page, browser }) => {
    for (const role of ['STUDENT', 'PARENT', 'SUPER_ADMIN']) {
      const ctx = await browser.newContext();
      const p = await ctx.newPage();
      await start(p, undefined, {}, role);
      await p.goto('/tutor/courses/c1/curriculum');
      await expect(p).not.toHaveURL(/\/tutor\//);
      await ctx.close();
    }
    await page.route('**/api/v1/**', (route) => route.fulfill({ status: 401, json: { data: null, error: { code: 'X', message: 'Session expired' } } }));
    await page.goto('/tutor/courses/c1');
    await expect(page).toHaveURL(/\/login/);
  });

  for (const tab of ['', '/curriculum', '/materials', '/students', '/preview']) {
    for (const width of [360, 768, 1280]) {
      test(`no horizontal overflow at ${width}px on course${tab || ' details'}`, async ({ page }) => {
        await page.setViewportSize({ width, height: 800 });
        await start(page, DRAFT);
        await settle(page, `/tutor/courses/c1${tab}`);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
      });
    }
  }
});

test.describe('parent assignments', () => {
  const path = '/parents/me/children/assignments';

  test('says when no child is linked', async ({ page }) => {
    await mockApi(page, 'PARENT');
    await page.goto('/parent/assignments');
    await expect(page.getByText('No child linked yet')).toBeVisible();
  });

  test('shows a failure and offers to try again, never zeros', async ({ page }) => {
    await mockApi(page, 'PARENT', { [path]: { status: 500 } });
    await page.goto('/parent/assignments');
    await expect(page.getByRole('main').getByRole('alert')).toContainText('Could not load this');
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
    await expect(page.getByText('Total assignments')).toHaveCount(0);
  });

  test('shows loading while the answer is on its way', async ({ page }) => {
    await mockApi(page, 'PARENT', { [path]: { data: { children: [], courses: [], items: [] }, delay: 1500 } });
    await page.goto('/parent/assignments');
    await expect(page.getByRole('main').getByRole('status')).toBeVisible();
    await expect(page.getByText('No child linked yet')).toBeVisible();
  });
});

test.describe('parent live classes', () => {
  const list = '/parents/me/children/classes';
  const summary = `${list}/summary`;
  const counts = { today: 0, upcoming: 0, completed: 0, cancelled: 0, total: 0 };
  const child = { studentId: 's1', studentName: 'Asha', shared: true, counts, next: null };
  const none = { children: [child], courses: [], recentCompleted: [], recentCancelled: [] };

  test('explains when no child is linked, and is no longer marked as coming soon', async ({ page }) => {
    await mockApi(page, 'PARENT');
    await page.goto('/parent/live-classes');
    await expect(page.getByText('No child linked yet')).toBeVisible();
    await expect(page.getByText(/coming soon|not available yet/i)).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Live Classes', exact: true }).filter({ visible: true })).toHaveAttribute('aria-current', 'page');
  });

  test('says there are no classes only after the platform has said so', async ({ page }) => {
    await mockApi(page, 'PARENT', { [summary]: { data: none, delay: 1500 } });
    await page.goto('/parent/live-classes');
    await expect(page.getByRole('main').getByRole('status')).toBeVisible();
    await expect(page.getByText('No classes scheduled yet')).toHaveCount(0);
    await expect(page.getByText('No classes scheduled yet')).toBeVisible();
    await expect(page.getByRole('main').getByRole('button', { name: /join/i })).toHaveCount(0);
  });

  test('says the service is unavailable, with no zeros and no empty schedule', async ({ page }) => {
    await mockApi(page, 'PARENT', { [summary]: { status: 503 } });
    await page.goto('/parent/live-classes');
    await expect(page.getByText('Class schedules are not available right now')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
    await expect(page.getByText('Upcoming classes')).toHaveCount(0);
    await expect(page.getByText(/No classes/)).toHaveCount(0);
  });

  test('shows a failure and offers to try again', async ({ page }) => {
    await mockApi(page, 'PARENT', { [summary]: { status: 500 } });
    await page.goto('/parent/live-classes');
    await expect(page.getByRole('main').getByRole('alert')).toContainText('Could not load this');
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
    await expect(page.getByText(/No classes/)).toHaveCount(0);
  });

  test('keeps a failed list apart from an empty one', async ({ page }) => {
    await mockApi(page, 'PARENT', { [summary]: { data: none }, [list]: { status: 500 } });
    await page.goto('/parent/live-classes');
    await expect(page.getByRole('main').getByRole('alert')).toContainText('Could not load this');
    await expect(page.getByText(/No classes/)).toHaveCount(0);
  });

  test('does not show figures for a child whose classes are not shared', async ({ page }) => {
    await mockApi(page, 'PARENT', { [summary]: { data: { ...none, children: [{ ...child, shared: false, counts: null }] } } });
    await page.goto('/parent/live-classes');
    await expect(page.getByText('Class schedules are not shared with you')).toBeVisible();
    await expect(page.getByText('Upcoming classes')).toHaveCount(0);
  });
});


// EDU-STUDENT-ASK-TUTOR-001: students ask their tutor by text or dictation; tutors answer from their dashboard.
test.describe('ask my tutor', () => {
  const OPTIONS = {
    subjects: [
      { subjectId: 'sub1', subjectName: 'Mathematics', courses: [{ courseId: 'c1', courseTitle: 'Algebra Basics', tutors: [{ tutorId: 'tp1', name: 'Meera Nair', headline: null }, { tutorId: 'tp2', name: 'Arun Das', headline: null }] }] },
      { subjectId: 'sub2', subjectName: 'Science', courses: [{ courseId: 'c2', courseTitle: 'Cell Biology', tutors: [{ tutorId: 'tp3', name: 'Lata Rao', headline: null }] }] },
    ],
    attachments: { enabled: true, maxBytes: 10485760, mimeTypes: ['application/pdf'], maxFiles: 3 },
  };
  const CHAPTERS = { chapters: [{ id: 'm1', title: 'Linear equations', topics: [{ id: 'l1', title: 'Solving for x' }] }] };
  const item = (id: string, status: string, over: Record<string, unknown> = {}) => ({
    id, status, question: `Question ${id}`, preview: `Question ${id}`, inputMethod: 'TEXT', inputLanguage: null,
    subject: { id: 'sub1', name: 'Mathematics' }, course: { id: 'c1', title: 'Algebra Basics' }, chapter: { id: 'm1', title: 'Linear equations' }, topic: null,
    tutor: { id: 'tp1', name: 'Meera Nair' }, student: { id: 's1', name: 'Ravi Kumar' },
    createdAt: '2026-06-01T10:00:00Z', lastMessageAt: '2026-06-02T10:00:00Z', replyCount: status === 'NEW' ? 0 : 1, hasUnread: status === 'RESPONDED', ...over,
  });
  const page1 = (items: unknown[]) => ({ items, total: items.length, page: 1, pageSize: 10 });
  const detail = (q: ReturnType<typeof item>) => ({
    question: q,
    messages: [
      { id: 'a', from: 'STUDENT', senderName: 'Ravi Kumar', text: 'How do I solve 2x+3=9?', sentAt: '2026-06-01T10:00:00Z', attachments: [] },
      ...(q.status === 'NEW' ? [] : [{ id: 'b', from: 'TUTOR', senderName: 'Meera Nair', text: 'Subtract 3 first.', sentAt: '2026-06-02T10:00:00Z', attachments: [] }]),
    ],
  });
  const created = { question: item('q9', 'NEW'), deduplicated: false };

  // The fake browser speech service. `window.__say(text)` plays a finished phrase; `window.__fail(code)` raises an error.
  const fakeSpeech = (page: Page) => page.addInitScript(() => {
    const w = window as unknown as Record<string, unknown>;
    w.__micOpen = 0;
    w.SpeechRecognition = class {
      lang = ''; onresult: ((e: unknown) => void) | null = null; onerror: ((e: unknown) => void) | null = null; onend: (() => void) | null = null;
      start() { (w.__micOpen as number)++; w.__rec = this; w.__lang = this.lang; }
      stop() { (w.__micOpen as number)--; }
      abort() { (w.__micOpen as number)--; }
    };
    w.__say = (t: string) => { const r = w.__rec as { onresult: (e: unknown) => void }; r.onresult({ resultIndex: 0, results: { length: 1, 0: { isFinal: true, 0: { transcript: t } } } }); };
    w.__fail = (c: string) => { const r = w.__rec as { onerror: (e: unknown) => void }; r.onerror({ error: c }); };
  });

  const open = async (page: Page, role: 'STUDENT' | 'TUTOR', path: string, over: Record<string, Reply> = {}) => {
    await mockApi(page, role, {
      '/students/me/ask-tutor/options': { data: OPTIONS },
      '/students/me/ask-tutor/chapters': { data: CHAPTERS },
      '/students/me/ask-tutor/questions': { data: page1([item('q1', 'RESPONDED'), item('q2', 'NEW')]) },
      '/students/me/ask-tutor/questions/q1': { data: detail(item('q1', 'RESPONDED')) },
      '/tutors/me/student-queries': { data: { ...page1([item('q2', 'NEW'), item('q3', 'IN_PROGRESS')]), counts: { NEW: 1, IN_PROGRESS: 1, RESPONDED: 0, RESOLVED: 0 }, facets: { subjects: [{ id: 'sub1', name: 'Mathematics' }], students: [{ id: 's1', name: 'Ravi Kumar' }] } } },
      '/tutors/me/student-queries/q2': { data: detail(item('q2', 'NEW')) },
      ...over,
    });
    await page.goto(path);
    await expect(page.getByRole('status').filter({ hasText: /^Loading/ })).toHaveCount(0, { timeout: 20000 });
  };
  const watch = (page: Page) => {
    const seen: { method: string; path: string; body: Record<string, unknown> | null }[] = [];
    page.on('request', (r) => {
      const u = new URL(r.url());
      if (u.pathname.includes('/api/v1/')) seen.push({ method: r.method(), path: u.pathname.replace('/api/v1', ''), body: r.method() === 'POST' ? (r.postDataJSON() as Record<string, unknown>) : null });
    });
    return seen;
  };
  const dialog = (page: Page) => page.getByRole('dialog', { name: 'Ask My Tutor' });
  const pick = async (page: Page) => {
    const d = dialog(page);
    await d.getByLabel('Subject').selectOption({ label: 'Mathematics' });
    await d.getByLabel('Tutor').selectOption({ label: 'Meera Nair' });
  };

  test('nothing about tutors is fetched until the dialog is opened; subjects and tutors are the authorized ones', async ({ page }) => {
    const seen = watch(page);
    await open(page, 'STUDENT', '/student/questions');
    expect(seen.filter((s) => s.path.includes('/ask-tutor/options'))).toHaveLength(0);
    await page.getByRole('main').getByRole('button', { name: 'Ask My Tutor' }).click();
    await expect(dialog(page)).toBeVisible();
    await expect(dialog(page).getByLabel('Subject')).toContainText('Science');
    await dialog(page).getByLabel('Subject').selectOption({ label: 'Mathematics' });
    await expect(dialog(page).getByLabel('Tutor')).toContainText('Arun Das');
    await expect(dialog(page).getByLabel('Tutor')).not.toContainText('Lata Rao'); // she teaches another subject
    await dialog(page).getByLabel('Tutor').selectOption({ label: 'Meera Nair' });
    await expect(dialog(page).getByLabel(/Chapter/)).toContainText('Linear equations');
    expect(seen.filter((s) => s.path.includes('/ask-tutor/chapters'))).toHaveLength(1);
  });

  test('a typed question is sent once with its context, even when the button is pressed twice', async ({ page }) => {
    await open(page, 'STUDENT', '/student/questions');
    const seen = watch(page);
    await mockApiLate(page, { 'POST /students/me/ask-tutor/questions': { data: created, delay: 600 } });
    await page.getByRole('main').getByRole('button', { name: 'Ask My Tutor' }).click();
    await pick(page);
    await dialog(page).getByLabel(/Chapter/).selectOption({ label: 'Linear equations' });
    await dialog(page).getByLabel('Your question').fill('How do I solve 2x+3=9?');
    const send = dialog(page).getByRole('button', { name: 'Send to tutor' });
    await send.dblclick();
    await expect(dialog(page)).toContainText('Your question was sent.');
    const posts = seen.filter((s) => s.method === 'POST' && s.path === '/students/me/ask-tutor/questions');
    expect(posts).toHaveLength(1);
    expect(posts[0].body).toMatchObject({ tutorId: 'tp1', courseId: 'c1', moduleId: 'm1', question: 'How do I solve 2x+3=9?', inputMethod: 'TEXT' });
    expect(typeof posts[0].body?.requestId).toBe('string');
    await expect(dialog(page).getByRole('link', { name: 'View my question' })).toHaveAttribute('href', '/student/questions/q9');
  });

  test('a failed send keeps the typed text and can be retried', async ({ page }) => {
    await open(page, 'STUDENT', '/student/questions');
    await mockApiLate(page, { 'POST /students/me/ask-tutor/questions': { status: 422, message: 'Too many questions today.' } });
    await page.getByRole('main').getByRole('button', { name: 'Ask My Tutor' }).click();
    await pick(page);
    await dialog(page).getByLabel('Your question').fill('Please explain slope');
    await dialog(page).getByRole('button', { name: 'Send to tutor' }).click();
    await expect(dialog(page).getByRole('alert')).toContainText('Too many questions today.');
    await expect(dialog(page).getByLabel('Your question')).toHaveValue('Please explain slope');
    await mockApiLate(page, { 'POST /students/me/ask-tutor/questions': { data: created } });
    await dialog(page).getByRole('button', { name: 'Send to tutor' }).click();
    await expect(dialog(page)).toContainText('Your question was sent.');
  });

  test('voice: dictated text is editable, must be confirmed, and the microphone is released', async ({ page }) => {
    await fakeSpeech(page);
    await open(page, 'STUDENT', '/student/questions');
    const seen = watch(page);
    await mockApiLate(page, { 'POST /students/me/ask-tutor/questions': { data: created } });
    await page.getByRole('main').getByRole('button', { name: 'Ask My Tutor' }).click();
    await pick(page);
    await dialog(page).getByRole('button', { name: 'Voice' }).click();
    await expect(dialog(page)).toContainText('We never receive or store the audio');
    await dialog(page).getByRole('button', { name: 'I understand, continue' }).click();
    await dialog(page).getByLabel('Language you will speak').selectOption('hi-IN');
    await dialog(page).getByRole('button', { name: 'Start recording' }).click();
    await expect(dialog(page)).toContainText('Listening');
    expect(await page.evaluate(() => (window as unknown as { __lang: string }).__lang)).toBe('hi-IN');
    await page.evaluate(() => (window as unknown as { __say: (t: string) => void }).__say('मुझे ढलान समझाइए'));
    await expect(dialog(page).getByLabel(/Your question/)).toHaveValue('मुझे ढलान समझाइए');
    await dialog(page).getByRole('button', { name: 'Stop' }).click();
    expect(await page.evaluate(() => (window as unknown as { __micOpen: number }).__micOpen)).toBe(0);
    const sendBtn = dialog(page).getByRole('button', { name: 'Send to tutor' });
    await expect(sendBtn).toBeDisabled(); // not yet confirmed
    await dialog(page).getByLabel(/Your question/).fill('मुझे ढलान (slope) समझाइए');
    await expect(dialog(page).getByLabel(/I have read this text/)).not.toBeChecked(); // editing withdraws the confirmation
    await dialog(page).getByLabel(/I have read this text/).check();
    await sendBtn.click();
    await expect(dialog(page)).toContainText('Your question was sent.');
    const post = seen.find((s) => s.method === 'POST' && s.path === '/students/me/ask-tutor/questions');
    expect(post?.body).toMatchObject({ inputMethod: 'VOICE', inputLanguage: 'hi-IN', question: 'मुझे ढलान (slope) समझाइए' });
  });

  test('voice: a blocked microphone gives a plain message, keeps the text, and offers typing', async ({ page }) => {
    await fakeSpeech(page);
    await open(page, 'STUDENT', '/student/questions');
    await page.getByRole('main').getByRole('button', { name: 'Ask My Tutor' }).click();
    await dialog(page).getByLabel('Your question').fill('typed first');
    await dialog(page).getByRole('button', { name: 'Voice' }).click();
    await dialog(page).getByRole('button', { name: 'I understand, continue' }).click();
    await dialog(page).getByRole('button', { name: 'Start recording' }).click();
    await page.evaluate(() => (window as unknown as { __fail: (c: string) => void }).__fail('not-allowed'));
    await expect(dialog(page).getByRole('alert')).toContainText('The microphone is blocked');
    await expect(dialog(page).getByRole('alert')).not.toContainText('not-allowed');
    await expect(dialog(page).getByLabel(/Your question/)).toHaveValue('typed first');
    await dialog(page).getByRole('button', { name: 'Type' }).click();
    await expect(dialog(page).getByLabel('Your question')).toHaveValue('typed first');
  });

  test('voice: a browser without speech recognition is told to type', async ({ page }) => {
    await page.addInitScript(() => { const w = window as unknown as Record<string, unknown>; delete w.SpeechRecognition; delete w.webkitSpeechRecognition; Object.defineProperty(window, 'webkitSpeechRecognition', { value: undefined, configurable: true }); });
    await open(page, 'STUDENT', '/student/questions');
    await page.getByRole('main').getByRole('button', { name: 'Ask My Tutor' }).click();
    await dialog(page).getByRole('button', { name: 'Voice' }).click();
    await expect(dialog(page)).toContainText('Voice input is not available in this browser');
    await expect(dialog(page).getByRole('button', { name: 'Start recording' })).toHaveCount(0);
  });

  test('a student with no assigned tutor is told so', async ({ page }) => {
    await open(page, 'STUDENT', '/student/questions', { '/students/me/ask-tutor/options': { data: { subjects: [], attachments: OPTIONS.attachments } } });
    await page.getByRole('main').getByRole('button', { name: 'Ask My Tutor' }).click();
    await expect(dialog(page)).toContainText('No tutor is available to ask yet');
  });

  test('my questions: status tabs, unread dot, history and the tutor’s reply', async ({ page }) => {
    const seen = watch(page);
    await open(page, 'STUDENT', '/student/questions');
    const list = page.getByRole('main').getByRole('list');
    await expect(list.getByRole('listitem')).toHaveCount(2);
    await expect(list.getByRole('img', { name: 'Unread' })).toHaveCount(1);
    await page.getByRole('main').getByRole('tab', { name: 'New' }).click();
    await expect.poll(() => seen.some((s) => s.path.includes('/ask-tutor/questions') && s.path !== '' )).toBe(true);
    await page.goto('/student/questions/q1');
    await expect(page.getByRole('list', { name: 'Conversation' })).toContainText('Subtract 3 first.');
    await expect(page.getByRole('link', { name: /My Questions/ }).first()).toBeVisible();
  });

  test('the dialog opens from the page and Escape closes it', async ({ page }) => {
    await open(page, 'STUDENT', '/student/questions');
    await page.getByRole('main').getByRole('button', { name: 'Ask My Tutor' }).click();
    await expect(dialog(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toHaveCount(0);
  });

  test('tutor inbox: counts, filters, reply and resolve', async ({ page }) => {
    const seen = watch(page);
    await open(page, 'TUTOR', '/tutor/queries');
    await expect(page.getByRole('tab', { name: 'New (1)' })).toBeVisible();
    await page.getByLabel('Subject').selectOption('sub1');
    await expect.poll(() => seen.some((s) => s.path === '/tutors/me/student-queries')).toBe(true);
    await page.goto('/tutor/queries/q2');
    await expect(page.getByRole('list', { name: 'Conversation' })).toContainText('How do I solve 2x+3=9?');
    await mockApiLate(page, { 'POST /tutors/me/student-queries/q2/messages': { data: { messageId: 'm5' } }, 'POST /tutors/me/student-queries/q2/resolve': { data: {} } });
    await page.getByLabel('Your reply').fill('Subtract 3 from both sides.');
    await page.getByRole('button', { name: 'Send reply' }).click();
    await expect.poll(() => seen.find((s) => s.path.endsWith('/q2/messages'))?.body).toMatchObject({ message: 'Subtract 3 from both sides.' });
    await page.getByRole('button', { name: 'Mark as resolved' }).click();
    await expect.poll(() => seen.some((s) => s.path.endsWith('/q2/resolve'))).toBe(true);
  });

  test('no horizontal scrolling and a usable keyboard flow at phone, tablet and desktop widths', async ({ page }) => {
    await open(page, 'STUDENT', '/student/questions');
    for (const width of [360, 768, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    }
    await page.setViewportSize({ width: 360, height: 800 });
    await page.getByRole('main').getByRole('button', { name: 'Ask My Tutor' }).click();
    await expect(dialog(page).getByLabel('Subject')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await dialog(page).getByLabel('Subject').selectOption({ label: 'Mathematics' });
    await expect(dialog(page).getByLabel('Tutor')).toBeEnabled();
    await dialog(page).getByLabel('Subject').focus();
    await page.keyboard.press('Tab');
    await expect(dialog(page).getByLabel('Tutor')).toBeFocused();
  });

  test('evidence screenshots', async ({ page }) => {
    test.skip(!process.env.E2E_EVIDENCE, 'set E2E_EVIDENCE=1 to write the screenshots');
    const dir = '../../docs/evidence/EDU-STUDENT-ASK-TUTOR-001';
    await fakeSpeech(page);
    await page.setViewportSize({ width: 1280, height: 900 });
    await open(page, 'STUDENT', '/student/questions');
    await page.screenshot({ path: `${dir}/01-my-questions.png`, fullPage: true });
    await page.getByRole('main').getByRole('button', { name: 'Ask My Tutor' }).click();
    await pick(page);
    await dialog(page).getByLabel('Your question').fill('How do I solve 2x+3=9?');
    await dialog(page).screenshot({ path: `${dir}/02-ask-text.png` });
    await dialog(page).getByRole('button', { name: 'Voice' }).click();
    await dialog(page).screenshot({ path: `${dir}/03-voice-notice.png` });
    await dialog(page).getByRole('button', { name: 'I understand, continue' }).click();
    await dialog(page).getByRole('button', { name: 'Start recording' }).click();
    await page.evaluate(() => (window as unknown as { __say: (t: string) => void }).__say('Why do we subtract three first'));
    await dialog(page).screenshot({ path: `${dir}/04-voice-transcript.png` });
    await page.keyboard.press('Escape');
    await page.goto('/student/questions/q1');
    await expect(page.getByRole('list', { name: 'Conversation' })).toBeVisible();
    await page.screenshot({ path: `${dir}/05-conversation.png`, fullPage: true });
    await page.goto('/tutor/queries');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: `${dir}/06-mobile.png`, fullPage: true });
  });
});

/** Replaces some replies after the page is open (the later route wins). */
async function mockApiLate(page: Page, over: Record<string, Reply>) {
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '');
    const reply = over[`${route.request().method()} ${path}`];
    if (!reply) return route.fallback();
    if (reply.delay) await new Promise((r) => setTimeout(r, reply.delay));
    const status = reply.status ?? 200;
    return route.fulfill({ status, json: status < 400 ? { data: reply.data, meta: {}, error: null } : { data: null, error: { code: 'X', message: reply.message ?? 'Failed' } } });
  });
}
