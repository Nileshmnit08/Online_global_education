import { expect, test, type Page } from '@playwright/test';

// EDU-WEB-013. The API is mocked with a small in-memory server, so these tests cover the web app's behaviour: what
// is shown, what is withheld and what is sent. The fixture reviews are test data for this file only. The platform
// records no attendance and reviews carry no course, so those figures are checked for honesty.
test.use({ timezoneId: 'UTC' });

type Hit = { method: string; path: string; body?: string };
type Opts = { reviews?: unknown[]; failClasses?: boolean; failReviews?: boolean; failReputation?: boolean; reviewsStatus?: number; respondStatus?: number; noRep?: boolean };

const ME = 'u1';
const rev = (id: string, rating: number, publishedAt: string, over: Record<string, unknown> = {}) => ({
  id, tutorId: 'tp', overallRating: rating, reviewTitle: null, reviewText: null, reviewLanguage: 'en', anonymousPublicDisplay: false, publishedAt, dimensions: [], response: null, ...over,
});
// ratings sum to 46 over 12 reviews = 3.83; five-star: rv01 rv04 rv07 rv09 rv11 = 5 (42%); written feedback: rv03 rv05 rv12 = 3
const dim = (code: string, v: number) => ({ dimensionCode: code, ratingValue: v });
const REVIEWS = [
  rev('rv01', 5, '2026-01-10T10:00:00Z'), rev('rv02', 4, '2026-01-20T10:00:00Z'),
  rev('rv03', 3, '2026-02-15T10:00:00Z', { reviewText: 'Explained well but ran over time.', dimensions: [dim('CLARITY', 4), dim('PUNCTUALITY', 2)] }),
  rev('rv04', 5, '2026-03-05T10:00:00Z'), rev('rv05', 1, '2026-03-06T10:00:00Z', { reviewTitle: 'Too fast', reviewText: 'Could not follow.' }),
  rev('rv06', 4, '2026-04-02T10:00:00Z'), rev('rv07', 5, '2026-04-20T10:00:00Z'), rev('rv08', 2, '2026-05-03T10:00:00Z'),
  rev('rv09', 5, '2026-05-10T10:00:00Z'), rev('rv10', 4, '2026-05-20T10:00:00Z'), rev('rv11', 5, '2026-06-01T10:00:00Z'),
  rev('rv12', 3, '2026-06-05T10:00:00Z', { reviewText: 'Fine.', response: { responseText: 'Thank you.', responseStatus: 'PUBLISHED', publishedAt: '2026-06-06T10:00:00Z', updatedAt: '2026-06-06T10:00:00Z' } }),
];
const reputation = (list: any[]) => {
  const dist: Record<string, number> = { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0 };
  list.forEach((r) => { dist[String(r.overallRating)] += 1; });
  const avg = list.length ? Math.round((list.reduce((s, r) => s + r.overallRating, 0) / list.length) * 100) / 100 : null;
  return { id: 'rp', tutorId: 'tp', averageRating: avg, totalPublishedReviews: list.length, ratingDistribution: dist, dimensionSummary: {}, calculatedAt: '2026-06-09T00:00:00Z' };
};
const course = (id: string, name: string) => ({ id, courseName: name, shortDescription: null, subjectName: 'Maths', educationLevelName: 'L7', difficultyLevel: 'BEGINNER', status: 'PUBLISHED' });
const asg = (id: string, courseId: string) => ({ id, courseId, title: id, status: 'PUBLISHED', dueAt: null, maximumMarks: 10 });
const sub = (id: string, assignmentId: string, status: string, submittedAt: string | null, evaluatedAt: string | null) => ({
  id, assignmentId, studentId: `student-${id}`, attemptNumber: 1, submissionStatus: status, submittedAt, isLate: false, revisionRequests: [],
  evaluations: evaluatedAt ? [{ id: `e${id}`, evaluationStatus: 'PUBLISHED', marksObtained: 8, maximumMarks: 10, publishedAt: evaluatedAt, evaluatedAt }] : [],
});
const SUBS: Record<string, unknown[]> = {
  a1: [sub('p1', 'a1', 'EVALUATED', '2026-06-01T00:00:00Z', '2026-06-01T10:00:00Z'), sub('p2', 'a1', 'SUBMITTED', '2026-06-07T12:00:00Z', null)],
  a2: [],
};

async function start(page: Page, opts: Opts = {}) {
  const hits: Hit[] = [];
  let list: any[] = [...(opts.reviews ?? REVIEWS)];
  await page.clock.setFixedTime(new Date('2026-06-10T12:00:00Z'));
  await page.addInitScript(() => localStorage.setItem('edu.session', '1'));
  await page.route('**/api/v1/**', async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname.replace('/api/v1', '');
    hits.push({ method: req.method(), path, body: req.postData() ?? undefined });
    const send = (status: number, data?: unknown, message?: string) => route.fulfill({ status, json: status < 400 ? { data, meta: {}, error: null } : { data: null, error: { code: 'X', message: message ?? 'Failed' } } });
    let m: RegExpMatchArray | null;
    if (path === '/identity/refresh') return send(200, { accessToken: 't', expiresInSeconds: 900, user: { id: ME, email: 'x@example.test', mobileNumber: null, accountStatus: 'ACTIVE', roles: ['TUTOR'] } });
    if (path === '/students/me/notifications') return send(200, { unreadCount: 0, notifications: [] });
    if (path === '/tutors/me/reviews') return opts.reviewsStatus ? send(opts.reviewsStatus, undefined, opts.reviewsStatus === 404 ? 'Tutor profile not found' : 'Forbidden') : opts.failReviews ? send(500, undefined, 'boom') : send(200, { reviews: list });
    if (path === '/tutors/me/reputation') return opts.failReputation ? send(500, undefined, 'boom') : send(200, reputation(list));
    if ((m = path.match(/^\/tutors\/me\/reviews\/([^/]+)\/response$/)) && (req.method() === 'POST' || req.method() === 'PUT')) {
      if (opts.respondStatus) return send(opts.respondStatus, undefined, opts.respondStatus === 400 ? 'Can only respond to published reviews' : opts.respondStatus === 403 ? 'Cannot respond to another tutor’s review' : 'boom');
      const text = JSON.parse(req.postData() ?? '{}').responseText as string;
      list = list.map((r) => (r.id === m![1] ? { ...r, response: { responseText: text, responseStatus: 'PUBLISHED', publishedAt: '2026-06-10T12:00:00Z', updatedAt: '2026-06-10T12:00:00Z' } } : r));
      return send(req.method() === 'POST' ? 201 : 200, { id: 'resp' });
    }
    if (path === '/tutors/me/courses') return send(200, ['c1', 'c2'].map((courseId) => ({ courseId, title: courseId, status: 'PUBLISHED', updatedAt: '2026-06-02T10:00:00Z', enrolledCount: 1 })));
    if (path === '/tutors/me/students') return send(200, []);
    if (path === '/tutors/me/classes/summary') return opts.failClasses ? send(403, undefined, 'boom') : send(200, { today: 0, upcoming: 1, completed: 7, cancelled: 0, review: 0, scheduled: 1, total: 8, next: null, recentCompleted: [] });
    if (path === '/tutors/me/profile') return send(200, { profile: { id: 'tp', professionalDisplayName: 'T', headline: null, professionalBio: null, experienceYears: 1, verificationStatus: 'VERIFIED', profileStatus: 'PUBLISHED', currentDesignation: null, organisationName: null, city: null, timezone: null, profilePhotoReference: null, profileCompletionPercentage: 80 }, categories: [], qualifications: [], experiences: [], languages: [], documents: [], completion: { percentage: 80, missingItems: [] }, expertise: [{ id: 'x1', subjectId: 's', courseId: 'c1', educationLevelId: null, expertiseDescription: null, experienceYears: 1 }, { id: 'x2', subjectId: 's', courseId: 'c2', educationLevelId: null, expertiseDescription: null, experienceYears: 1 }] });
    if ((m = path.match(/^\/courses\/(c\d)$/))) return send(200, course(m[1], m[1] === 'c1' ? 'Algebra Basics' : 'Cell Biology'));
    if (path === '/analytics/tutors/me/course-learners') return send(200, { courses: [{ courseId: 'c1', learnerCount: 3, studentIds: [] }, { courseId: 'c2', learnerCount: 1, studentIds: [] }] });
    if ((m = path.match(/^\/analytics\/tutors\/me\/courses\/(c\d)$/))) return send(200, { courseId: m[1], learnerCount: m[1] === 'c1' ? 3 : 1, learners: [] });
    if (path === '/assignments') return send(200, [asg('a1', 'c1'), asg('a2', 'c2')]);
    if (path === '/tutors/me/assignments/submissions') return send(200, Object.values(SUBS).flat());
    if ((m = path.match(/^\/assignments\/(a\d)\/submissions$/))) return send(200, SUBS[m[1]]);
    return send(404, undefined, 'Not mocked');
  });
  return { hits };
}
const settle = async (page: Page, path: string) => {
  await page.goto(path);
  await expect(page.getByRole('status').filter({ hasText: /^Loading/ })).toHaveCount(0, { timeout: 20000 });
};
const main = (page: Page) => page.getByRole('main');
const stat = (page: Page, label: string) => main(page).getByText(label, { exact: true }).first().locator('xpath=ancestor::div[contains(@class,"rounded-2xl")][1]');
const writes = (hits: Hit[]) => hits.filter((h) => h.method !== 'GET' && !h.path.startsWith('/identity/'));
const noOverflow = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
const cards = (page: Page) => main(page).getByRole('listitem').filter({ hasText: /Student: name not shown/ });

test.describe('performance overview', () => {
  test('cards come from published reviews and class records; attendance is a dash, never zero', async ({ page }) => {
    const { hits } = await start(page);
    await settle(page, '/tutor/performance');
    await expect(stat(page, 'Overall rating')).toContainText('3.83 / 5');
    await expect(stat(page, 'Overall rating')).toContainText('12 published reviews');
    await expect(stat(page, 'Total reviews')).toContainText('12');
    await expect(stat(page, 'Five-star reviews')).toContainText('5');
    await expect(stat(page, 'Five-star reviews')).toContainText('42%');
    await expect(stat(page, 'Student feedback')).toContainText('3');
    await expect(stat(page, 'Average class attendance')).toContainText('—');
    await expect(stat(page, 'Average class attendance')).toContainText(/Not available/);
    await expect(stat(page, 'Completed classes')).toContainText('7');
    expect(writes(hits)).toEqual([]);
  });

  test('a failed class summary shows a dash for completed classes, not zero', async ({ page }) => {
    await start(page, { failClasses: true });
    await settle(page, '/tutor/performance');
    await expect(stat(page, 'Completed classes')).toContainText('—');
    await expect(stat(page, 'Completed classes')).not.toContainText(/\b0\b/);
  });

  test('the distribution has a chart label, a table alternative, and counts that add up', async ({ page }) => {
    await start(page);
    await settle(page, '/tutor/performance');
    const chart = main(page).locator('[role=img][aria-label^="Rating distribution"]').first();
    await expect(chart).toHaveAttribute('aria-label', /12 published reviews, average 3\.83 out of 5\. 5 stars: 5, 4 stars: 3/);
    await main(page).locator('summary').filter({ hasText: /table/i }).first().click();
    const table = main(page).getByRole('table').first();
    await expect(table.getByRole('row').filter({ hasText: /^5/ })).toContainText('5');
    await expect(table).toContainText('41.67%');
  });

  test('evaluation quality uses the tutor’s own submissions and states its basis', async ({ page }) => {
    await start(page);
    await settle(page, '/tutor/performance');
    const eq = main(page).getByRole('heading', { name: 'Evaluation quality' }).locator('xpath=ancestor::section[1]');
    await expect(eq).toContainText('50%');
    await expect(eq).toContainText('1 of 2');
    await expect(eq).toContainText('10 h');
    await expect(eq).toContainText('Oldest waiting 3 days');
    await expect(main(page)).toContainText('Themes are not generated');
  });

  test('insights are rule based, show their basis and evidence, and make no judgement of the tutor', async ({ page }) => {
    await start(page);
    await settle(page, '/tutor/performance');
    const box = main(page).getByRole('heading', { name: 'Improvement insights' }).locator('xpath=ancestor::section[1]');
    await expect(box).toContainText('11 published reviews have no response from you.');
    await expect(box).toContainText('2 published reviews are rated 1 or 2 stars');
    await expect(box).toContainText('is higher than'); // last 90 days 4.00 vs previous 90 days 3.60
    await expect(box).toContainText('Last 90 days: 4 from 7 reviews');
    await expect(box.getByRole('link', { name: /1 star, 2026-03-06: Too fast/ })).toHaveAttribute('href', '/tutor/reviews/rv05');
    await expect(box).not.toContainText(/poor|bad tutor|sentiment/i);
  });

  test('with no reviews, ratings are absent rather than zero', async ({ page }) => {
    await start(page, { reviews: [] });
    await settle(page, '/tutor/performance');
    await expect(stat(page, 'Overall rating')).toContainText('—');
    await expect(stat(page, 'Overall rating')).toContainText('No published ratings yet');
    await expect(stat(page, 'Five-star reviews')).toContainText('—');
    await expect(main(page)).not.toContainText('0 / 5');
  });

  test('a failed reputation summary falls back to the list and says so', async ({ page }) => {
    await start(page, { failReputation: true });
    await settle(page, '/tutor/reviews');
    await expect(main(page).getByRole('alert')).toContainText('summary could not be loaded');
    await expect(main(page)).toContainText('3.83');
  });
});

test.describe('reviews list', () => {
  test('shows published reviews with no student identity, 10 at a time', async ({ page }) => {
    const { hits } = await start(page);
    await settle(page, '/tutor/reviews');
    await expect(cards(page)).toHaveCount(10);
    await expect(main(page)).toContainText('Showing 10 of 12 matching reviews');
    await expect(cards(page).first()).toContainText('Student: name not shown to tutors');
    await expect(cards(page).first()).toContainText('Course: not recorded');
    await main(page).getByRole('button', { name: 'Load more reviews' }).click();
    await expect(cards(page)).toHaveCount(12);
    await expect(main(page).getByRole('button', { name: 'Load more reviews' })).toHaveCount(0);
    await expect(page.locator('body')).not.toContainText(/student-p\d/);
    expect(writes(hits)).toEqual([]);
  });

  test('filters by rating, response and date range, and sorts', async ({ page }) => {
    await start(page);
    await settle(page, '/tutor/reviews');
    await main(page).getByLabel('Rating', { exact: true }).selectOption('5');
    await expect(cards(page)).toHaveCount(5);
    await main(page).getByLabel('Rating', { exact: true }).selectOption('');
    await main(page).getByLabel('Your response').selectOption('RESPONDED');
    await expect(cards(page)).toHaveCount(1);
    await expect(cards(page).first()).toContainText('You responded');
    await main(page).getByLabel('Your response').selectOption('');
    await main(page).getByLabel('Published from').fill('2026-05-01');
    await main(page).getByLabel('Published to').fill('2026-05-31');
    await expect(cards(page)).toHaveCount(3);
    await main(page).getByLabel('Sort by').selectOption('LOWEST');
    await expect(cards(page).first()).toContainText('(2 stars');
    await main(page).getByLabel('Published to').fill('2026-04-01');
    await expect(main(page)).toContainText('The end date must be on or after the start date.');
    await expect(main(page).getByText('No reviews match these filters')).toBeVisible();
  });

  test('says why there is no course or status filter', async ({ page }) => {
    await start(page);
    await settle(page, '/tutor/reviews');
    await expect(main(page).getByLabel('Course', { exact: true })).toHaveCount(0);
    await expect(main(page)).toContainText('Course and moderation status are not filters');
  });

  test('empty state', async ({ page }) => {
    await start(page, { reviews: [] });
    await settle(page, '/tutor/reviews');
    await expect(main(page)).toContainText('No published reviews yet');
  });
});

test('API failure shows a retry; no profile and forbidden are explained', async ({ browser }) => {
  for (const [opts, text] of [[{ failReviews: true }, 'Try again'], [{ reviewsStatus: 404 }, 'No teaching profile yet'], [{ reviewsStatus: 403 }, 'not allowed']] as const) {
    const ctx = await browser.newContext({ timezoneId: 'UTC' });
    const page = await ctx.newPage();
    await start(page, opts);
    await settle(page, '/tutor/reviews');
    await expect(main(page)).toContainText(text);
    await ctx.close();
  }
});

test.describe('review details and response', () => {
  test('shows one published review without student identity or invented course', async ({ page }) => {
    await start(page);
    await settle(page, '/tutor/reviews/rv03');
    await expect(main(page)).toContainText('Explained well but ran over time.');
    await expect(main(page)).toContainText('Name not shown to tutors');
    await expect(main(page)).toContainText('Not recorded on reviews');
    await expect(main(page)).toContainText('Clarity: 4/5');
    await expect(main(page)).toContainText('Punctuality: 2/5');
    await expect(main(page)).toContainText('You cannot change a student’s review');
    await expect(main(page).getByRole('textbox')).toHaveCount(1); // only the response box, no way to edit the review
  });

  test('an unknown or unpublished review is just "not found"', async ({ page }) => {
    await start(page);
    await settle(page, '/tutor/reviews/pending-or-other');
    await expect(main(page)).toContainText('Review not found');
    await expect(main(page).getByRole('textbox')).toHaveCount(0);
  });

  test('a blank response is refused before anything is sent; a long one is refused too', async ({ page }) => {
    const { hits } = await start(page);
    await settle(page, '/tutor/reviews/rv01');
    await main(page).getByRole('button', { name: 'Publish response' }).click();
    await expect(main(page)).toContainText('Write a response before sending it.');
    await main(page).getByLabel('Your response').fill('x'.repeat(2001));
    await main(page).getByRole('button', { name: 'Publish response' }).click();
    await expect(main(page)).toContainText('Use at most 2000 characters.');
    expect(writes(hits)).toEqual([]);
  });

  test('a new response is POSTed and shown as saved only after the API confirms; editing then PUTs', async ({ page }) => {
    const { hits } = await start(page);
    await settle(page, '/tutor/reviews/rv01');
    await main(page).getByLabel('Your response').fill('  Thank you for the kind words.  ');
    await main(page).getByRole('button', { name: 'Publish response' }).click();
    await expect(main(page).getByRole('status').filter({ hasText: 'Response published.' })).toBeVisible();
    expect(writes(hits)).toHaveLength(1);
    expect(writes(hits)[0]).toMatchObject({ method: 'POST', path: '/tutors/me/reviews/rv01/response' });
    expect(JSON.parse(writes(hits)[0].body!)).toEqual({ responseText: 'Thank you for the kind words.' });
    await expect(main(page).getByText('Your response', { exact: true })).toBeVisible();
    await main(page).getByLabel('Edit your response').fill('Updated reply.');
    await main(page).getByRole('button', { name: 'Update response' }).click();
    await expect(main(page).getByRole('status').filter({ hasText: 'Response updated.' })).toBeVisible();
    expect(writes(hits)[1]).toMatchObject({ method: 'PUT', path: '/tutors/me/reviews/rv01/response' });
    await expect(main(page)).toContainText('The platform keeps no earlier version');
  });

  for (const [status, text] of [[400, 'Can only respond to published reviews'], [403, 'another tutor’s review'], [500, /could not|went wrong|try again/i]] as const) {
    test(`a ${status} from the API is shown and is never reported as saved`, async ({ page }) => {
      await start(page, { respondStatus: status });
      await settle(page, '/tutor/reviews/rv01');
      await main(page).getByLabel('Your response').fill('Thanks.');
      await main(page).getByRole('button', { name: 'Publish response' }).click();
      await expect(main(page).getByRole('alert')).toContainText(text);
      await expect(main(page).getByText('Response published.')).toHaveCount(0);
    });
  }

  test('a hidden response cannot be edited here', async ({ page }) => {
    await start(page, { reviews: [rev('rvh', 4, '2026-06-01T00:00:00Z', { response: { responseText: 'x', responseStatus: 'HIDDEN', publishedAt: null } })] });
    await settle(page, '/tutor/reviews/rvh');
    await expect(main(page)).toContainText('Your response is not editable');
    await expect(main(page).getByRole('textbox')).toHaveCount(0);
  });
});

test.describe('courses and trends', () => {
  test('course performance lists only own courses; unavailable cells are dashes', async ({ page }) => {
    const { hits } = await start(page);
    await settle(page, '/tutor/performance/courses');
    const rows = main(page).getByRole('row').filter({ has: page.getByRole('cell') });
    await expect(rows).toHaveCount(2);
    const algebra = rows.filter({ hasText: 'Algebra Basics' });
    const cells = algebra.getByRole('cell');
    await expect(cells.nth(1)).toHaveText('3'); // students
    await expect(cells.nth(2)).toHaveText('—'); // rating: reviews are not linked to courses
    await expect(cells.nth(4)).toHaveText('—'); // classes
    await expect(cells.nth(6)).toHaveText('1'); // assignments
    await expect(cells.nth(7)).toHaveText('2'); // submissions
    await expect(cells.nth(8)).toHaveText('1'); // evaluated
    await expect(cells.nth(9)).toHaveText('1'); // waiting
    await expect(rows.filter({ hasText: 'Cell Biology' }).getByRole('cell').nth(7)).toHaveText('0');
    await expect(main(page)).toContainText('no one else’s are compared');
    expect(writes(hits)).toEqual([]);
  });

  test('trends chart months with a gap for the empty month, and gives a table alternative', async ({ page }) => {
    await start(page);
    await settle(page, '/tutor/performance/trends');
    await expect(main(page).locator('figcaption', { hasText: 'Average rating by month' })).toBeVisible();
    await expect(main(page).locator('figcaption', { hasText: 'Review volume by month' })).toBeVisible();
    await expect(main(page).getByText('Attendance trend is not available')).toBeVisible();
    await expect(main(page)).toContainText('academic-year');
    await main(page).locator('summary').filter({ hasText: /table/i }).first().click();
    const feb = main(page).getByRole('row').filter({ hasText: 'Feb 2026' }).first();
    await expect(feb).toContainText('1'); // one review in February: rv03
  });

  test('a single month of reviews is not drawn as a trend', async ({ page }) => {
    await start(page, { reviews: [rev('a', 5, '2026-06-01T10:00:00Z'), rev('b', 4, '2026-06-02T10:00:00Z')] });
    await settle(page, '/tutor/performance/trends');
    await expect(main(page)).toContainText('Not enough data for a trend');
    await expect(main(page).locator('figcaption', { hasText: 'Average rating by month' })).toHaveCount(0);
  });

  test('the date range narrows the trend and rejects an inverted range', async ({ page }) => {
    await start(page);
    await settle(page, '/tutor/performance/trends');
    await main(page).getByLabel('Published from').fill('2026-06-01');
    await expect(main(page)).toContainText('Not enough data for a trend');
    await main(page).getByLabel('Published to').fill('2026-05-01');
    await expect(main(page)).toContainText('The end date must be on or after the start date.');
  });
});

test.describe('responsive and navigation', () => {
  for (const path of ['/tutor/reviews', '/tutor/reviews/rv03', '/tutor/performance', '/tutor/performance/courses', '/tutor/performance/trends']) {
    test(`no horizontal overflow on mobile: ${path}`, async ({ page }) => {
      await page.setViewportSize({ width: 375, height: 800 });
      await start(page);
      await settle(page, path);
      await noOverflow(page);
    });
  }
  test('section tabs link the five routes and mark the current one', async ({ page }) => {
    await start(page);
    await settle(page, '/tutor/performance/courses');
    const nav = main(page).getByRole('navigation', { name: 'Reviews and performance sections' });
    await expect(nav.getByRole('link')).toHaveCount(4);
    await expect(nav.getByRole('link', { name: 'Courses' })).toHaveAttribute('aria-current', 'page');
    await nav.getByRole('link', { name: 'Trends' }).click();
    await expect(page).toHaveURL(/\/tutor\/performance\/trends$/);
  });
});




