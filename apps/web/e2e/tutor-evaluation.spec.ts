import { expect, test, type Page } from '@playwright/test';

// EDU-WEB-010. The API is mocked with a small in-memory server, so these tests cover the web app's behaviour:
// what is shown, what is sent, and that success appears only after the API has confirmed it.
type Hit = { method: string; path: string; body: any };
type Opts = {
  role?: string; evaluate?: (body: any, hit: Hit) => { status?: number; message?: string; delay?: number } | undefined;
  resource?: Record<string, { status?: number; message?: string; data?: unknown }>; fail?: Record<string, { status: number; message: string }>;
};

const ME = 'u1';
const course = (id: string, name: string) => ({ id, courseName: name, shortDescription: null, subjectName: 'Maths', educationLevelName: 'L7', difficultyLevel: 'BEGINNER', status: 'PUBLISHED' });
const asg = (id: string, courseId: string, title: string, over: Record<string, unknown> = {}) => ({ id, courseId, title, status: 'PUBLISHED', dueAt: '2026-06-20T10:00:00Z', maximumMarks: 20, allowResubmission: true, maximumAttempts: 2, allowLateSubmission: false, instructions: 'Write 300 words.', ...over });
const file = (id: string, resourceId: string, name: string, cat = 'DOCUMENT', seq = 1) => ({ id, submissionId: 'p1', resourceId, fileCategory: cat, displayName: name, sequenceNumber: seq });
const ev = (id: string, over: Record<string, unknown> = {}) => ({ id, submissionId: 'p3', evaluatorId: ME, marksObtained: 15, maximumMarks: 20, percentage: 75, feedback: 'Well argued.', privateNotes: 'Check sources next time', evaluationStatus: 'PUBLISHED', evaluatedAt: '2026-06-05T10:00:00Z', publishedAt: '2026-06-05T10:00:00Z', ...over });
const sub = (id: string, assignmentId: string, status: string, over: Record<string, unknown> = {}) => ({
  id, assignmentId, studentId: `${id}000000-aaaa-bbbb`, attemptNumber: 1, writtenAnswer: `Answer of ${id}`, submissionComments: null, submissionStatus: status, submittedAt: '2026-06-01T10:00:00Z', isLate: false,
  files: [], evaluations: [], revisionRequests: [], ...over,
});

function seed() {
  return {
    assignments: [asg('a1', 'c1', 'Essay review'), asg('a2', 'c2', 'Cells report', { allowResubmission: false, maximumMarks: 10 })],
    subs: {
      a1: [
        sub('p1', 'a1', 'SUBMITTED', { studentId: 'aaaa1111-x', submittedAt: '2026-06-02T10:00:00Z', submissionComments: 'Please be kind', files: [
          file('f1', 'r1', 'essay.pdf', 'DOCUMENT', 1), file('f2', 'r2', 'notes.docx', 'DOCUMENT', 2), file('f3', 'r3', 'clip.mp4', 'VIDEO', 3), file('f4', 'r4', 'scan.png', 'IMAGE', 4)] }),
        sub('p2', 'a1', 'IN_PROGRESS', { submittedAt: null, writtenAnswer: 'half done' }),
        sub('p3', 'a1', 'EVALUATED', { evaluations: [ev('e1')] }),
        sub('p5', 'a1', 'RETURNED_FOR_REVISION', { revisionRequests: [{ id: 'rv1', submissionId: 'p5', evaluatorId: ME, revisionInstructions: 'Add references.', requestedAt: '2026-06-03T10:00:00Z', resolvedAt: null, status: 'OPEN' }] }),
        sub('p6', 'a1', 'EVALUATED', { evaluations: [ev('e-other', { submissionId: 'p6', evaluatorId: 'someone-else', feedback: 'Other tutor feedback' })] }),
      ],
      a2: [sub('p4', 'a2', 'LATE_SUBMITTED', { isLate: true, submittedAt: '2026-05-30T10:00:00Z' })],
    } as Record<string, any[]>,
  };
}

async function start(page: Page, opts: Opts = {}) {
  const hits: Hit[] = [];
  const state = seed();
  await page.addInitScript(() => localStorage.setItem('edu.session', '1'));
  // The signed file link points here. It is a stand-in, never a real storage host.
  await page.context().route('https://files.example.test/**', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<p>file</p>' }));
  await page.route('**/api/v1/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname.replace('/api/v1', '');
    const hit: Hit = { method: req.method(), path, body: req.postData() ? JSON.parse(req.postData()!) : undefined };
    hits.push(hit);
    const send = async (status: number, data?: unknown, message?: string, delay?: number) => {
      if (delay) await new Promise((r) => setTimeout(r, delay));
      await route.fulfill({ status, json: status < 400 ? { data, meta: {}, error: null } : { data: null, error: { code: 'X', message: message ?? 'Failed' } } });
    };
    const forced = opts.fail?.[`${hit.method} ${path}`];
    if (forced) return send(forced.status, undefined, forced.message);
    const all = Object.values(state.subs).flat();
    let m: RegExpMatchArray | null;
    if (path === '/identity/refresh') return send(200, { accessToken: 't', expiresInSeconds: 900, user: { id: ME, email: 'x@example.test', mobileNumber: null, accountStatus: 'ACTIVE', roles: [opts.role ?? 'TUTOR'] } });
    if (path === '/students/me/notifications') return send(200, { unreadCount: 0, notifications: [] });
    if (path === '/assignments') return send(200, state.assignments);
    if (path === '/tutors/me/assignments/submissions') return send(200, all);
    if ((m = path.match(/^\/courses\/(c\d)$/))) return send(200, course(m[1], m[1] === 'c1' ? 'Algebra Basics' : 'Cell Biology'));
    if ((m = path.match(/^\/assignments\/([^/]+)$/))) { const a = state.assignments.find((x) => x.id === m![1]); const foreign = m[1] === 'other' || m[1].startsWith('11111111'); return a ? send(200, a) : send(foreign ? 403 : 404, undefined, foreign ? 'You are not authorized to manage or grade this assignment.' : 'Assignment not found.'); }
    if ((m = path.match(/^\/assignments\/([^/]+)\/submissions$/))) return state.subs[m[1]] ? send(200, state.subs[m[1]]) : send(403, undefined, 'You are not authorized to manage or grade this assignment.');
    if ((m = path.match(/^\/assignments\/([^/]+)\/submissions\/([^/]+)$/))) {
      const s = state.subs[m[1]]?.find((x) => x.id === m![2]);
      return s ? send(200, s) : send(state.subs[m[1]] ? 404 : 403, undefined, state.subs[m[1]] ? 'Submission not found for this assignment.' : 'You are not authorized to manage or grade this assignment.');
    }
    if ((m = path.match(/^\/resources\/(r\d)$/))) {
      const o = opts.resource?.[m[1]];
      if (o?.status && o.status >= 400) return send(o.status, undefined, o.message);
      return send(200, o?.data ?? { id: m[1], title: m[1], mimeType: 'application/pdf', fileSizeBytes: 20480, scanStatus: 'CLEAN', externalUrl: null, signedDownload: { downloadUrl: `https://files.example.test/download/${m[1]}?sig=SECRET-SIGNATURE`, expiresAt: '2030-01-01T00:00:00Z' } });
    }
    if ((m = path.match(/^\/assignments\/submissions\/([^/]+)\/evaluate$/))) {
      const verdict = opts.evaluate?.(hit.body, hit);
      if (verdict?.status && verdict.status >= 400) return send(verdict.status, undefined, verdict.message, verdict.delay);
      const s = all.find((x) => x.id === m![1]);
      const e = ev('e-new', { submissionId: m[1], marksObtained: hit.body.marksObtained, feedback: hit.body.feedback ?? null, privateNotes: hit.body.privateNotes ?? null, percentage: (hit.body.marksObtained / 20) * 100 });
      if (s) { s.evaluations.push(e); s.submissionStatus = 'EVALUATED'; }
      return send(201, e, undefined, verdict?.delay);
    }
    if ((m = path.match(/^\/assignments\/submissions\/([^/]+)\/return$/))) {
      const s = all.find((x) => x.id === m![1]);
      if (s) { s.submissionStatus = 'RETURNED_FOR_REVISION'; s.revisionRequests.push({ id: 'rv-new', submissionId: s.id, evaluatorId: ME, revisionInstructions: hit.body.revisionInstructions, requestedAt: '2026-06-09T10:00:00Z', resolvedAt: null, status: 'OPEN' }); }
      return send(201, { submission: s, revision: { id: 'rv-new' } });
    }
    return send(404, undefined, 'Not mocked');
  });
  return { hits, state };
}
const settle = async (page: Page, path: string) => {
  await page.goto(path);
  await expect(page.getByRole('status').filter({ hasText: /^Loading/ })).toHaveCount(0, { timeout: 20000 });
};
const main = (page: Page) => page.getByRole('main');
const writes = (hits: Hit[]) => hits.filter((h) => h.method !== 'GET' && !h.path.startsWith('/identity/'));
const card = (page: Page, label: string) => main(page).getByText(label, { exact: true }).locator('xpath=ancestor::div[contains(@class,"rounded-2xl")][1]');

test.describe('tutor evaluation: assignments and queue', () => {
  test('the dashboard counts come from real submission states, and overdue is not invented', async ({ page }) => {
    await start(page);
    await settle(page, '/tutor/assignments');
    await expect(card(page, 'Pending evaluations')).toContainText('2'); // p1 SUBMITTED, p4 LATE_SUBMITTED
    await expect(card(page, 'Evaluated submissions')).toContainText('2'); // p3 and p6
    await expect(card(page, 'Revision requested')).toContainText('1');
    await expect(main(page).getByText('Overdue evaluations', { exact: true })).toHaveCount(0); // no card: no evaluation deadline exists
    await expect(main(page)).toContainText('assignments have no evaluation deadline');
    const row = main(page).getByRole('row').filter({ hasText: 'Essay review' });
    await expect(row).toContainText('Algebra Basics');
    await expect(row).toContainText(/4\s*1/); // 4 handed in, 1 pending (p2 is still being written)
  });

  test('filters use the backend states and search narrows by title', async ({ page }) => {
    await start(page);
    await settle(page, '/tutor/assignments');
    const rows = main(page).getByRole('row');
    await main(page).getByRole('button', { name: 'Pending review' }).click();
    await expect(rows.filter({ hasText: 'Essay review' })).toHaveCount(1);
    await expect(rows.filter({ hasText: 'Cells report' })).toHaveCount(1);
    await main(page).getByRole('button', { name: 'In progress' }).click();
    await expect(rows.filter({ hasText: 'Cells report' })).toHaveCount(0);
    await expect(rows.filter({ hasText: 'Essay review' })).toHaveCount(1);
    await main(page).getByRole('button', { name: 'Revision requested' }).click();
    await expect(rows.filter({ hasText: 'Essay review' })).toHaveCount(1);
    await main(page).getByRole('button', { name: 'Evaluated' }).click();
    await expect(rows.filter({ hasText: 'Cells report' })).toHaveCount(0);
    await main(page).getByRole('button', { name: 'All assignments' }).click();
    await main(page).getByLabel('Search').fill('zzz');
    await expect(main(page).getByText('No assignments match these filters')).toBeVisible();
  });

  test('an empty tutor gets an explained empty state, not zeros dressed as a list', async ({ page }) => {
    const s = await start(page);
    s.state.assignments.length = 0;
    await settle(page, '/tutor/assignments');
    await expect(main(page)).toContainText('You have no published assignments yet');
  });

  test('the queue lists waiting submissions oldest first with links that carry the assignment', async ({ page }) => {
    await start(page);
    await settle(page, '/tutor/assignments/pending');
    const rows = main(page).getByRole('row');
    await expect(main(page)).toContainText('Waiting for your evaluation (2)');
    await expect(rows.nth(1)).toContainText('Cells report'); // submitted 30 May
    await expect(rows.nth(1)).toContainText('(late)');
    await expect(rows.nth(2)).toContainText('Essay review');
    await expect(rows.nth(2).getByRole('link', { name: /^Review Essay review/ })).toHaveAttribute('href', '/tutor/submissions/p1?assignmentId=a1');
    await main(page).getByLabel('Search').fill('cells');
    await expect(rows).toHaveCount(2);
  });

  test('an empty queue says so', async ({ page }) => {
    const s = await start(page);
    s.state.subs.a1 = []; s.state.subs.a2 = [];
    await settle(page, '/tutor/assignments/pending');
    await expect(main(page)).toContainText('No submissions are waiting for evaluation');
  });

  test('an assignment page lists every attempt with its state and published marks', async ({ page }) => {
    await start(page);
    await settle(page, '/tutor/assignments/a1');
    await expect(main(page)).toContainText('Algebra Basics');
    await expect(main(page)).toContainText('Allowed, up to 2 attempts');
    await expect(main(page).getByRole('row').filter({ hasText: 'Evaluated' }).first()).toContainText('15 / 20');
    await expect(main(page).getByRole('row').filter({ hasText: 'Student is working on it' })).toContainText('Not submitted');
  });

  test('another tutor’s assignment is refused with the API’s reason', async ({ page }) => {
    await start(page);
    await settle(page, '/tutor/assignments/other');
    await expect(main(page)).toContainText('You are not authorised to open this assignment');
    await expect(main(page).getByRole('row')).toHaveCount(0);
  });

  test('a failed list shows the error and a retry, not an empty page', async ({ page }) => {
    await start(page, { fail: { 'GET /assignments': { status: 403, message: 'Assignments unavailable.' } } });
    await settle(page, '/tutor/assignments');
    await expect(main(page)).toContainText('Assignments unavailable.');
    await expect(main(page).getByRole('alert').filter({ hasText: 'Assignments unavailable.' }).getByRole('button', { name: 'Try again' })).toBeVisible();
  });
});

test.describe('tutor evaluation: reviewing a submission', () => {
  test('shows the student, assignment, attempt, answer, comment and attachments', async ({ page }) => {
    await start(page);
    await settle(page, '/tutor/submissions/p1?assignmentId=a1');
    await expect(main(page).getByRole('heading', { name: 'Review submission' })).toBeVisible();
    for (const text of ['Essay review', 'Algebra Basics', 'aaaa1111-x', '1 of 2', '20', 'Awaiting evaluation']) await expect(main(page)).toContainText(text);
    await expect(main(page).getByTestId('written-answer')).toHaveText('Answer of p1');
    await expect(main(page)).toContainText('Please be kind');
    await expect(main(page).getByRole('link', { name: 'Start evaluation' })).toHaveAttribute('href', '/tutor/submissions/p1/evaluate?assignmentId=a1');
    await expect(main(page).getByRole('link', { name: 'Request revision' })).toBeVisible();
  });

  test('written text is shown as text, never as markup', async ({ page }) => {
    const s = await start(page);
    s.state.subs.a1[0].writtenAnswer = '<img src=x onerror="window.__pwned=1"><b>bold</b>';
    await settle(page, '/tutor/submissions/p1?assignmentId=a1');
    await expect(main(page).getByTestId('written-answer')).toContainText('<img src=x');
    expect(await page.evaluate(() => (window as unknown as Record<string, unknown>).__pwned)).toBeUndefined();
    await expect(main(page).getByTestId('written-answer').locator('img, b')).toHaveCount(0);
  });

  test('a deep link without the assignment id finds the submission among the tutor’s own', async ({ page }) => {
    await start(page);
    await settle(page, '/tutor/submissions/p1');
    await expect(main(page).getByTestId('written-answer')).toHaveText('Answer of p1');
  });

  test('a submission that is not the tutor’s is unavailable and nothing about it is shown', async ({ page }) => {
    await start(page);
    await settle(page, '/tutor/submissions/zz');
    await expect(main(page)).toContainText('This submission is unavailable');
    await settle(page, '/tutor/submissions/p1?assignmentId=11111111-1111-4111-8111-111111111111'); // someone else’s assignment
    await expect(main(page)).toContainText('You are not authorised to open this submission');
    await expect(main(page)).not.toContainText('Answer of');
  });

  test('previous attempts and the evaluation and revision history are visible', async ({ page }) => {
    const s = await start(page);
    s.state.subs.a1.push(sub('p7', 'a1', 'EVALUATED', { studentId: 'aaaa1111-x', attemptNumber: 2, evaluations: [ev('e7', { submissionId: 'p7' })] }));
    await settle(page, '/tutor/submissions/p1?assignmentId=a1');
    const attempts = main(page).getByRole('row').filter({ hasText: 'Evaluated' });
    await expect(attempts).toContainText('15 / 20');
    await main(page).getByRole('link', { name: 'Open attempt 2' }).click();
    await expect(page).toHaveURL(/p7/);
    await expect(main(page)).toContainText('Published: 15 / 20 (75%)');
    await expect(main(page)).toContainText('Private notes (only you): Check sources next time');
    await settle(page, '/tutor/submissions/p5?assignmentId=a1');
    await expect(main(page)).toContainText('Revision requested (open)');
    await expect(main(page)).toContainText('Add references.');
    await expect(main(page)).toContainText('Wait for the student to resubmit');
    await expect(main(page).getByRole('link', { name: 'Start evaluation' })).toHaveCount(0);
  });

  test('an evaluated submission offers no evaluation', async ({ page }) => {
    await start(page);
    await settle(page, '/tutor/submissions/p3?assignmentId=a1');
    await expect(main(page)).toContainText('already been evaluated');
    await expect(main(page).getByRole('link', { name: 'Start evaluation' })).toHaveCount(0);
  });
});

test.describe('tutor evaluation: attachments', () => {
  test('supported types offer Open and Download, others explain themselves', async ({ page }) => {
    await start(page);
    await settle(page, '/tutor/submissions/p1?assignmentId=a1');
    await expect(main(page).getByRole('button', { name: 'Open essay.pdf' })).toBeVisible();
    await expect(main(page).getByRole('button', { name: 'Open scan.png' })).toBeVisible();
    await expect(main(page).getByRole('button', { name: 'Open notes.docx' })).toHaveCount(0);
    await expect(main(page).getByRole('button', { name: 'Download notes.docx' })).toBeVisible();
    await expect(main(page)).toContainText('Word and PowerPoint files cannot be previewed in the browser');
    await expect(main(page)).toContainText('This file type cannot be previewed');
    await expect(main(page).getByRole('button', { name: 'Open clip.mp4' })).toHaveCount(0);
  });

  test('a link is requested only on a click, opens in a new tab, and is never put on the page', async ({ page }) => {
    const { hits } = await start(page);
    await settle(page, '/tutor/submissions/p1?assignmentId=a1');
    expect(hits.some((h) => h.path.startsWith('/resources/'))).toBe(false);
    const popup = page.waitForEvent('popup');
    await main(page).getByRole('button', { name: 'Open essay.pdf' }).click();
    const tab = await popup;
    await tab.waitForURL(/files\.example\.test\/download\/r1/);
    expect(hits.filter((h) => h.path === '/resources/r1')).toHaveLength(1);
    await expect(main(page)).toContainText('Opened in a new tab');
    const html = await page.content();
    expect(html).not.toContain('SECRET-SIGNATURE');
    expect(html).not.toContain('files.example.test');
  });

  test('download starts from the same secure link', async ({ page }) => {
    await start(page);
    await settle(page, '/tutor/submissions/p1?assignmentId=a1');
    const popup = page.waitForEvent('popup');
    await main(page).getByRole('button', { name: 'Download notes.docx' }).click();
    await popup;
    await expect(main(page)).toContainText('Download started');
  });

  test('a file still being scanned, a missing file and a forbidden file each say why', async ({ page }) => {
    await start(page, { resource: {
      r1: { status: 403, message: 'Resource is not available for download (scanStatus: PENDING).' },
      r4: { status: 404, message: 'Resource r4 not found.' },
      r2: { status: 403, message: 'Not yours.' },
    } });
    await settle(page, '/tutor/submissions/p1?assignmentId=a1');
    await main(page).getByRole('button', { name: 'Open essay.pdf' }).click();
    await expect(main(page)).toContainText('security scan has not finished');
    await main(page).getByRole('button', { name: 'Open scan.png' }).click();
    await expect(main(page)).toContainText('no longer exists');
    await main(page).getByRole('button', { name: 'Download notes.docx' }).click();
    await expect(main(page)).toContainText('You are not allowed to open this file');
  });

  test('a file with no stored copy fails clearly instead of opening nothing', async ({ page }) => {
    await start(page, { resource: { r1: { data: { id: 'r1', title: 'x', mimeType: 'application/pdf', fileSizeBytes: 10, scanStatus: 'CLEAN', externalUrl: null } } } });
    await settle(page, '/tutor/submissions/p1?assignmentId=a1');
    await main(page).getByRole('button', { name: 'Download essay.pdf' }).click();
    await expect(main(page)).toContainText('no stored copy');
  });
});

test.describe('tutor evaluation: grading', () => {
  const form = (page: Page) => main(page).getByRole('form', { name: 'Evaluation form' });
  const fill = async (page: Page, marks: string, feedback = '') => {
    await form(page).getByLabel(/^Marks awarded/).fill(marks);
    if (feedback) await form(page).getByLabel('Feedback for the student').fill(feedback);
  };

  test('the form shows the assignment’s maximum, and marks are checked before anything is sent', async ({ page }) => {
    const { hits } = await start(page);
    await settle(page, '/tutor/submissions/p1/evaluate?assignmentId=a1');
    await expect(main(page)).toContainText('Maximum marks');
    await expect(form(page).getByLabel('Marks awarded (out of 20)')).toBeVisible();
    for (const [value, message] of [['', 'Enter the marks'], ['-1', 'cannot be negative'], ['21', 'more than the maximum of 20'], ['20.01', 'more than the maximum of 20'], ['abc', 'must be a number'], ['1e1', 'must be a number'], ['7.555', 'two decimal']] as const) {
      await form(page).getByLabel(/^Marks awarded/).fill(value);
      await form(page).getByRole('button', { name: 'Review and publish' }).click();
      await expect(form(page).getByRole('alert').filter({ hasText: message })).toBeVisible();
      await expect(page.getByRole('alertdialog')).toHaveCount(0);
    }
    expect(writes(hits)).toEqual([]);
  });

  test('feedback and notes over the limit are refused locally', async ({ page }) => {
    const { hits } = await start(page);
    await settle(page, '/tutor/submissions/p1/evaluate?assignmentId=a1');
    await fill(page, '10');
    await form(page).getByLabel('Feedback for the student').fill('x'.repeat(4001));
    await expect(form(page)).toContainText('Feedback must be at most 4000 characters');
    await form(page).getByRole('button', { name: 'Review and publish' }).click();
    await expect(page.getByRole('alertdialog')).toHaveCount(0);
    expect(writes(hits)).toEqual([]);
  });

  test('headings help structure feedback, and live percentage follows the marks', async ({ page }) => {
    await start(page);
    await settle(page, '/tutor/submissions/p1/evaluate?assignmentId=a1');
    await form(page).getByRole('button', { name: /Add headings/ }).click();
    await expect(form(page).getByLabel('Feedback for the student')).toHaveValue(/Strengths:[\s\S]*Areas to improve:[\s\S]*Suggested next steps:/);
    await fill(page, '15');
    await expect(form(page)).toContainText('75% of the total');
  });

  test('no draft is offered, and the reason is given', async ({ page }) => {
    await start(page);
    await settle(page, '/tutor/submissions/p1/evaluate?assignmentId=a1');
    await expect(main(page).getByRole('button', { name: /draft/i })).toHaveCount(0);
    await expect(main(page)).toContainText('Saving a draft is not offered');
  });

  test('publishing needs a confirmation, can be cancelled, and sends exactly the marks and feedback', async ({ page }) => {
    const { hits } = await start(page);
    await settle(page, '/tutor/submissions/p1/evaluate?assignmentId=a1');
    await fill(page, '15.5', '  Clear argument. ');
    await form(page).getByLabel(/^Private notes/).fill('Follow up on sources');
    await form(page).getByRole('button', { name: 'Review and publish' }).click();
    const dialog = page.getByRole('alertdialog', { name: 'Publish this evaluation?' });
    await expect(dialog).toContainText('15.5 / 20');
    await expect(dialog).toContainText('77.5%');
    await expect(dialog).toContainText('Published evaluations cannot be changed');
    await dialog.getByRole('button', { name: 'Go back' }).click();
    expect(writes(hits)).toEqual([]);
    await form(page).getByRole('button', { name: 'Review and publish' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Publish evaluation' }).click();
    await expect(main(page).getByRole('status').filter({ hasText: 'Evaluation published' })).toBeVisible();
    expect(writes(hits)).toEqual([{ method: 'POST', path: '/assignments/submissions/p1/evaluate', body: { marksObtained: 15.5, publish: true, feedback: 'Clear argument.', privateNotes: 'Follow up on sources' } }]);
    await expect(main(page)).toContainText('15.5 / 20 (77.5%)');
    await main(page).getByRole('link', { name: 'View evaluation' }).click();
    await expect(page).toHaveURL(/\/tutor\/evaluations\/e-new/);
    await expect(main(page)).toContainText('Clear argument.');
  });

  test('success is shown only after the API answers', async ({ page }) => {
    await start(page, { evaluate: () => ({ delay: 1500 }) });
    await settle(page, '/tutor/submissions/p1/evaluate?assignmentId=a1');
    await fill(page, '10');
    await form(page).getByRole('button', { name: 'Review and publish' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Publish evaluation' }).click();
    await expect(page.getByRole('alertdialog').getByRole('button', { name: 'Sending…' })).toBeDisabled();
    await expect(main(page).getByText('Evaluation published')).toHaveCount(0);
    await expect(main(page).getByText('Evaluation published')).toBeVisible({ timeout: 10000 });
  });

  test('a server refusal is shown in place, nothing is claimed, and the work is kept', async ({ page }) => {
    const { hits } = await start(page, { evaluate: () => ({ status: 400, message: 'marksObtained (19) cannot exceed maximumMarks (10).' }) });
    await settle(page, '/tutor/submissions/p1/evaluate?assignmentId=a1');
    await fill(page, '19', 'Keep this text');
    await form(page).getByRole('button', { name: 'Review and publish' }).click();
    // 19 is within the form's limit of 20, so the dialog opens and the server then refuses it
    const dialog = page.getByRole('alertdialog');
    await dialog.getByRole('button', { name: 'Publish evaluation' }).click();
    await expect(dialog.getByRole('alert')).toContainText('cannot exceed maximumMarks');
    await expect(main(page).getByText('Evaluation published')).toHaveCount(0);
    await dialog.getByRole('button', { name: 'Go back' }).click();
    await expect(form(page).getByLabel('Feedback for the student')).toHaveValue('Keep this text');
    expect(writes(hits)).toHaveLength(1);
  });

  test('a service failure shows a generic message and no success', async ({ page }) => {
    await start(page, { evaluate: () => ({ status: 500, message: 'secret stack trace' }) });
    await settle(page, '/tutor/submissions/p1/evaluate?assignmentId=a1');
    await fill(page, '10');
    await form(page).getByRole('button', { name: 'Review and publish' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Publish evaluation' }).click();
    await expect(page.getByRole('alertdialog').getByRole('alert')).toContainText('service is unavailable');
    await expect(page.getByRole('alertdialog')).not.toContainText('secret stack trace');
    await expect(main(page).getByText('Evaluation published')).toHaveCount(0);
  });

  test('a double click sends one request', async ({ page }) => {
    const { hits } = await start(page, { evaluate: () => ({ delay: 800 }) });
    await settle(page, '/tutor/submissions/p1/evaluate?assignmentId=a1');
    await fill(page, '10');
    await form(page).getByRole('button', { name: 'Review and publish' }).click();
    const confirm = page.getByRole('alertdialog').getByRole('button', { name: 'Publish evaluation' });
    await confirm.dblclick();
    await expect(main(page).getByText('Evaluation published')).toBeVisible({ timeout: 10000 });
    expect(writes(hits)).toHaveLength(1);
  });

  test('an evaluated submission cannot be evaluated again: no form is shown', async ({ page }) => {
    await start(page);
    await settle(page, '/tutor/submissions/p3/evaluate?assignmentId=a1');
    await expect(main(page)).toContainText('This submission is already evaluated');
    await expect(main(page).getByRole('form')).toHaveCount(0);
  });

  test('in-progress, returned and draft-blocked submissions explain why they cannot be evaluated', async ({ page }) => {
    const s = await start(page);
    s.state.subs.a1.push(sub('p8', 'a1', 'SUBMITTED', { evaluations: [ev('d8', { submissionId: 'p8', evaluationStatus: 'DRAFT', publishedAt: null })] }));
    await settle(page, '/tutor/submissions/p2/evaluate?assignmentId=a1');
    await expect(main(page)).toContainText('has not submitted this attempt yet');
    await settle(page, '/tutor/submissions/p5/evaluate?assignmentId=a1');
    await expect(main(page)).toContainText('Revision was requested');
    await settle(page, '/tutor/submissions/p8/evaluate?assignmentId=a1');
    await expect(main(page)).toContainText('cannot edit or publish a saved draft');
    await expect(main(page).getByRole('form')).toHaveCount(0);
  });
});

test.describe('tutor evaluation: revision', () => {
  const form = (page: Page) => main(page).getByRole('form', { name: 'Revision request' });

  test('instructions are required, confirmed, and sent as written; the success follows the API', async ({ page }) => {
    const { hits } = await start(page);
    await settle(page, '/tutor/submissions/p1/evaluate?assignmentId=a1&tab=revision');
    await expect(main(page)).toContainText('A revision deadline cannot be set');
    await form(page).getByRole('button', { name: 'Review and send' }).click();
    await expect(form(page).getByRole('alert')).toContainText('Tell the student what to change');
    expect(writes(hits)).toEqual([]);
    await form(page).getByLabel('Instructions for the student').fill('  Add three references.  ');
    await form(page).getByRole('button', { name: 'Review and send' }).click();
    const dialog = page.getByRole('alertdialog', { name: 'Return this submission for revision?' });
    await dialog.getByRole('button', { name: 'Go back' }).click();
    expect(writes(hits)).toEqual([]);
    await form(page).getByRole('button', { name: 'Review and send' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Request revision' }).click();
    await expect(main(page).getByRole('status').filter({ hasText: 'Revision requested' })).toBeVisible();
    expect(writes(hits)).toEqual([{ method: 'POST', path: '/assignments/submissions/p1/return', body: { revisionInstructions: 'Add three references.' } }]);
    await expect(main(page)).toContainText('Their earlier attempt stays on record');
  });

  test('an assignment that does not allow resubmission blocks the request', async ({ page }) => {
    await start(page);
    await settle(page, '/tutor/submissions/p4/evaluate?assignmentId=a2&tab=revision');
    await expect(main(page)).toContainText('Revision cannot be requested');
    await expect(main(page)).toContainText('does not allow resubmission');
    await expect(main(page).getByRole('form', { name: 'Revision request' })).toHaveCount(0);
  });

  test('a student with no attempts left cannot be sent another', async ({ page }) => {
    const s = await start(page);
    s.state.subs.a1.push(sub('p9', 'a1', 'RESUBMITTED', { studentId: 'aaaa1111-x', attemptNumber: 2 }));
    await settle(page, '/tutor/submissions/p9/evaluate?assignmentId=a1&tab=revision');
    await expect(main(page)).toContainText('used all 2 allowed attempts');
  });

  test('a refused request is shown and nothing is claimed', async ({ page }) => {
    await start(page, { fail: { 'POST /assignments/submissions/p1/return': { status: 403, message: 'You are not authorized to manage or grade this assignment.' } } });
    await settle(page, '/tutor/submissions/p1/evaluate?assignmentId=a1&tab=revision');
    await form(page).getByLabel('Instructions for the student').fill('Redo it');
    await form(page).getByRole('button', { name: 'Review and send' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Request revision' }).click();
    await expect(page.getByRole('alertdialog').getByRole('alert')).toContainText('not authorized');
    await expect(main(page).getByText('Revision requested', { exact: true })).toHaveCount(0);
  });
});

test.describe('tutor evaluation: history', () => {
  test('lists only this tutor’s evaluations and never another evaluator’s', async ({ page }) => {
    await start(page);
    await settle(page, '/tutor/evaluations');
    await expect(main(page)).toContainText('Your evaluations (1)');
    await expect(main(page).getByRole('row').filter({ hasText: 'Essay review' })).toContainText('15 / 20');
    await expect(main(page).getByRole('row').filter({ hasText: 'Essay review' })).toContainText('Published');
    await expect(main(page)).not.toContainText('Other tutor feedback');
  });

  test('search, course, status and date filters narrow the list; no match is explained', async ({ page }) => {
    const s = await start(page);
    s.state.subs.a2.push(sub('p10', 'a2', 'EVALUATED', { evaluations: [ev('e10', { submissionId: 'p10', evaluationStatus: 'DRAFT', publishedAt: null, evaluatedAt: '2026-06-09T10:00:00Z', marksObtained: 4, maximumMarks: 10 })] }));
    await settle(page, '/tutor/evaluations');
    const rows = main(page).getByRole('row');
    await expect(rows).toHaveCount(3);
    await main(page).getByLabel('Evaluation status').selectOption('DRAFT');
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(1)).toContainText('Cells report');
    await main(page).getByRole('button', { name: 'Clear filters' }).click();
    await main(page).getByLabel('Course').selectOption('c1');
    await expect(rows).toHaveCount(2);
    await main(page).getByLabel('Course').selectOption('');
    await main(page).getByLabel('From').fill('2026-06-08');
    await expect(rows).toHaveCount(2);
    await main(page).getByLabel('From').fill('');
    await main(page).getByLabel('To').fill('2026-06-06');
    await expect(rows).toHaveCount(2);
    await main(page).getByLabel('Search').fill('nothing like this');
    await expect(main(page).getByText('No evaluations match these filters')).toBeVisible();
  });

  test('the detail shows marks, feedback and private notes; another tutor’s evaluation is unavailable', async ({ page }) => {
    await start(page);
    await settle(page, '/tutor/evaluations/e1');
    await expect(main(page)).toContainText('15 / 20');
    await expect(main(page)).toContainText('75%');
    await expect(main(page)).toContainText('Well argued.');
    await expect(main(page)).toContainText('Private notes (only you)');
    await expect(main(page).getByRole('link', { name: 'Open the submission' })).toHaveAttribute('href', '/tutor/submissions/p3?assignmentId=a1');
    await settle(page, '/tutor/evaluations/e-other');
    await expect(main(page)).toContainText('This evaluation is unavailable');
    await expect(main(page)).not.toContainText('Other tutor feedback');
  });

  test('nothing evaluated yet is an explained empty state', async ({ page }) => {
    const s = await start(page);
    for (const list of Object.values(s.state.subs)) for (const x of list) x.evaluations = [];
    await settle(page, '/tutor/evaluations');
    await expect(main(page)).toContainText('You have not evaluated any submissions yet');
  });
});

test.describe('tutor evaluation: access and layout', () => {
  test('students, parents and administrators cannot reach the tutor pages', async ({ browser }) => {
    for (const role of ['STUDENT', 'PARENT', 'SUPER_ADMIN']) {
      const ctx = await browser.newContext();
      const p = await ctx.newPage();
      await start(p, { role });
      for (const path of ['/tutor/submissions/p1/evaluate?assignmentId=a1', '/tutor/evaluations', '/tutor/assignments/pending']) {
        await p.goto(path);
        await expect(p).not.toHaveURL(/\/tutor\//);
      }
      await ctx.close();
    }
  });

  test('an expired session sends the tutor to sign in and keeps the destination', async ({ page }) => {
    await page.route('**/api/v1/**', (route) => route.fulfill({ status: 401, json: { data: null, error: { code: 'U', message: 'No session' } } }));
    await page.goto('/tutor/submissions/p1/evaluate?assignmentId=a1');
    await expect(page).toHaveURL(/\/login\?next=/);
  });

  test('the sidebar keeps Assignments highlighted on the review and history pages', async ({ page }) => {
    await start(page);
    for (const path of ['/tutor/submissions/p1?assignmentId=a1', '/tutor/evaluations']) {
      await settle(page, path);
      await expect(page.getByRole('navigation', { name: 'Tutor navigation' }).getByRole('link', { name: /Assignments/ })).toHaveAttribute('aria-current', 'page');
    }
  });

  for (const path of ['/tutor/assignments', '/tutor/assignments/pending', '/tutor/assignments/a1', '/tutor/submissions/p1?assignmentId=a1', '/tutor/submissions/p1/evaluate?assignmentId=a1', '/tutor/submissions/p1/evaluate?assignmentId=a1&tab=revision', '/tutor/evaluations', '/tutor/evaluations/e1']) {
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
