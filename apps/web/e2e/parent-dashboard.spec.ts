import { expect, test, type Page } from '@playwright/test';
import { ALL, ASHA, child, EVIDENCE, expandPanel, MARKS, monthly, NOTES, open, ROHAN, showDetails, summary } from './support/parent-mock';

// EDU-PAR-005: the panels start minimized and the detail sections load on scroll, so these tests open what they read.

// EDU-PAR-002: the parent dashboard, against a mocked API that answers the way the real one does
// (NOT_INTEGRATED sections, RESTRICTED sections, 403 for a report card the link does not share).
// The mock lives in support/parent-mock.ts. Screenshots go to test-results unless a sprint's evidence folder is named.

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

    const progress = await expandPanel(page, 'Academic progress');
    await expect(progress.getByRole('progressbar', { name: 'Mathematics course completion' })).toHaveAttribute('aria-valuenow', '70');
    await expect(progress.getByRole('progressbar', { name: 'Physics course completion' })).toHaveAttribute('aria-valuenow', '40');
    await expect(progress).toContainText('84%');

    const attendance = await expandPanel(page, 'Attendance');
    await expect(attendance).toContainText('75%');
    await expect(attendance).toContainText('5 present');
    await expect(attendance).toContainText('1 absent');

    const learning = await expandPanel(page, 'Learning information');
    await expect(learning).toContainText('CBSE Grade 8');
    await expect(learning).toContainText('Section B');

    await showDetails(page);
    await expect(card(page, 'Upcoming activities')).toContainText('Term 2 begins');
    const updates = await expandPanel(page, 'Notifications');
    await expect(updates).toContainText('New assignment set');
    await expect(updates.getByText('Unread', { exact: true })).toHaveCount(1);

    // Fees and messages: no permission for fees, and parent messaging has no data source; nothing is made up.
    await expect(await expandPanel(page, 'Fees & payments')).toContainText('Fees are not shared with you');
    await expect(await expandPanel(page, 'Messages')).toContainText('not available');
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
    await showDetails(page);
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
    await expect(await expandPanel(page, 'Academic progress')).toContainText('needs a linked child');
    await expect(await expandPanel(page, 'Learning information')).toContainText('needs a linked child');
    await expect(await expandPanel(page, 'Attendance')).toContainText('needs a linked child');
    await expect(await expandPanel(page, 'Fees & payments')).toContainText('not connected');
    await expect(await expandPanel(page, 'Messages')).toContainText('not available');
    // The parent's own notifications are theirs, child or not.
    await expect(await expandPanel(page, 'Notifications')).toContainText('New assignment set');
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
    const fees = await expandPanel(page, 'Fees & payments');
    await expect(fees).toBeVisible();
    await expect(fees).toContainText('not connected');
    await expect(fees).not.toContainText(/₹|\$|Paid|Pending/);
  });

  test('marks not shared: completion is shown, marks are not, and the reason is given', async ({ page }) => {
    await open(page, { children: [child(ASHA, 'Asha Iyer', ALL.filter((p) => p !== 'VIEW_RESULTS'))] });
    const progress = await expandPanel(page, 'Academic progress');
    await expect(progress.getByRole('progressbar', { name: 'Mathematics course completion' })).toBeVisible();
    await expect(progress).not.toContainText('84%');
    await expect(progress).toContainText('Marks are not shared with you');
  });

  test('progress not shared: no report card is asked for, and the cards say why', async ({ page }) => {
    const { seen } = await open(page, { children: [child(ASHA, 'Asha Iyer', ['VIEW_PROFILE', 'VIEW_ENROLMENT'])] });
    await expect(await expandPanel(page, 'Academic progress')).toContainText('Progress is not shared with you');
    await expect(await expandPanel(page, 'Attendance')).toContainText('not shared with you');
    expect(seen.some((p) => p.includes('/report-card'))).toBe(false);
  });

  test('nothing recorded yet: dashes and plain words, never 0%', async ({ page }) => {
    await open(page, { emptyReportCard: true, notifications: [] });
    await expect(await expandPanel(page, 'Academic progress')).toContainText('No subject has lessons');
    await expect(await expandPanel(page, 'Attendance')).toContainText('No classes marked yet');
    await expect(await expandPanel(page, 'Notifications')).toContainText('No notifications yet');
    await expect(main(page)).not.toContainText('0%');
  });

  test('a failed source is named with a retry, and the rest still shows', async ({ page }) => {
    await open(page, { failReportCard: true });
    const progress = await expandPanel(page, 'Academic progress');
    await expect(progress.getByRole('alert')).toBeVisible();
    await expect(progress.getByRole('button', { name: 'Try again' })).toBeVisible();
    await expect(await expandPanel(page, 'Learning information')).toContainText('CBSE Grade 8');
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
    const attendance = await expandPanel(page, 'Attendance');
    const cal = attendance.getByRole('table');
    await expect(cal).toHaveAttribute('aria-label', /calendar, no days marked/);
    await expect(cal.locator('[aria-current="date"]')).toHaveCount(1);
    await expect(attendance.getByRole('link', { name: 'Monthly attendance' })).toHaveAttribute('href', '#attendance-month');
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

// EDU-PAR-003-FIX-01's click-to-navigate and explanation-drawer tests were replaced by the panel tests in
// parent-dashboard-panels.spec.ts (EDU-PAR-005): a click now expands the panel, and its links lead onward.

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
    await showDetails(page);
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
    await showDetails(page);
    await goToMonth(page, 'October 2026');
    const cal = section(page, 'Monthly attendance').getByRole('table');
    await expect(cal.getByLabel('2026-10-16, Holiday: Festival holiday')).toHaveAttribute('data-status', 'HOLIDAY');
    await expect(section(page, 'Monthly attendance')).toContainText('1 holiday');
  });

  test('a month with no marked classes says so, counts no absences and offers the month before', async ({ page }) => {
    await open(page);
    await showDetails(page);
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
    await showDetails(page);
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
    await showDetails(page);
    await expect(main(page).getByTestId('test-data-banner')).toContainText('TEST DATA');
    await expect(section(page, 'Examination results')).toContainText('not officially released institutional results');
    await expect(section(page, 'Examination results').getByTestId('exam-result').first()).toContainText('Test');
    await page.screenshot({ path: `${EVIDENCE}/par004-mocked-test-data.png`, fullPage: true });
  });

  test('announcements come from the parent’s own notifications', async ({ page }) => {
    await open(page, {
      notifications: [...NOTES, { id: 'n3', category: 'INSTITUTION', title: 'Term progress reviews', message: 'Reviews will be arranged in January.', priority: 'MEDIUM', readAt: null, createdAt: '2026-12-10T09:00:00.000Z', deepLinkType: null, deepLinkReference: null }],
    });
    await showDetails(page);
    const ann = section(page, 'Announcements');
    await expect(ann.getByTestId('announcement')).toHaveCount(1);
    await expect(ann).toContainText('Term progress reviews');
    await expect(ann).toContainText('Unread');
  });

  test('what the link does not share is neither asked for nor shown', async ({ page }) => {
    const { seen } = await open(page, { children: [child(ASHA, 'Asha Iyer', ['VIEW_PROFILE', 'VIEW_ENROLMENT', 'VIEW_PROGRESS'])] });
    await showDetails(page);
    await expect(section(page, 'Monthly attendance')).toContainText('Attendance is not shared with you');
    await expect(section(page, 'Examination results')).toContainText('Results are not shared with you');
    await expect(section(page, 'Tutor feedback')).toContainText('not shared with you');
    expect(seen.some((p) => p.includes('/attendance/monthly') || p.includes('/academic-record'))).toBe(false);
  });

  test('nothing published yet: honest empty sections', async ({ page }) => {
    await open(page, { emptyReportCard: true, notifications: [] });
    await showDetails(page);
    await expect(section(page, 'Examination results')).toContainText('No published results yet');
    await expect(section(page, 'Tutor feedback')).toContainText('No released feedback yet');
    await expect(section(page, 'Announcements')).toContainText('No announcements');
    await expect(main(page)).not.toContainText('0%');
  });

  for (const [w, h] of [[390, 900], [360, 800]] as const) {
    test(`${w}px: the new sections fit with no sideways scrolling`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      await open(page, { testData: true });
      await showDetails(page);
      await goToMonth(page, 'November 2026');
      await expect(section(page, 'Examination results').getByTestId('exam-result')).toHaveCount(3);
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    });
  }
});
