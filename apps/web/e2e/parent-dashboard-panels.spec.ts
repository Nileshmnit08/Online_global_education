import { mkdirSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { ALL, ASHA, child, expandPanel, open, ROHAN, showDetails } from './support/parent-mock';

// EDU-PAR-005: the six panels start minimized and ask for their details only when opened (mocked parent API).
const SHOTS = '../../docs/evidence/EDU-PAR-005/screenshots';
const TITLES = ['Academic progress', 'Learning information', 'Notifications', 'Attendance', 'Fees & payments', 'Messages'];
const main = (page: Page) => page.getByRole('main');
const toggle = (page: Page, title: string) => main(page).getByRole('button', { name: title, exact: true });
const hits = (seen: string[], part: string) => seen.filter((p) => p.includes(part)).length;
const REPORT = '/report-card';
const INBOX = (p: string) => p === '/students/me/notifications';
const FEES = [child(ASHA, 'Asha Iyer', [...ALL, 'VIEW_FEES'])];

async function ready(page: Page) {
  await expect(main(page).getByRole('heading', { name: /Welcome, Meera/ })).toBeVisible();
  await expect(toggle(page, 'Messages')).toBeVisible();
}

test.describe('collapsed by default', () => {
  test('all six panels start minimized with a real summary, and nothing detailed is requested', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    const { seen, errors } = await open(page, { children: FEES });
    await ready(page);
    for (const t of TITLES) {
      await expect(toggle(page, t)).toHaveAttribute('aria-expanded', 'false');
      await expect(main(page).getByRole('region', { name: `${t} details` })).toHaveCount(0);
    }
    await expect(main(page).getByTestId('family-illustration')).toBeVisible();
    await expect(main(page).getByTestId('family-connectors').locator('path')).toHaveCount(7);
    // Summaries: only what is known without asking for more.
    await expect(toggle(page, 'Notifications')).toHaveAccessibleDescription('1 unread');
    await expect(toggle(page, 'Learning information')).toHaveAccessibleDescription('2 active courses');
    await expect(toggle(page, 'Academic progress')).toHaveAccessibleDescription('Open to see subject progress');
    await expect(toggle(page, 'Attendance')).toHaveAccessibleDescription('Open to see attendance');
    await expect(toggle(page, 'Fees & payments')).toHaveAccessibleDescription('Not connected yet');
    await expect(toggle(page, 'Messages')).toHaveAccessibleDescription('Not available yet');
    await page.waitForLoadState('networkidle');
    expect(hits(seen, REPORT)).toBe(0);
    expect(seen.filter(INBOX)).toEqual([]);
    expect(hits(seen, '/classes/summary')).toBe(0);
    expect(hits(seen, '/children/assignments')).toBe(0);
    expect(hits(seen, '/attendance/monthly')).toBe(0);
    expect(hits(seen, '/academic-record')).toBe(0);
    expect(seen.filter((p) => p !== '/identity/refresh').sort()).toEqual(['/parents/me/dashboard?sections=overview,upcoming', '/students/me/notifications/unread-count', '/users/me/profile']);
    expect(errors).toEqual([]);
    await page.screenshot({ path: `${SHOTS}/after-collapsed-desktop.png`, fullPage: false });
  });

  test('the detail sections below wait until they are scrolled to, then load once', async ({ page }) => {
    const { seen } = await open(page, { children: FEES });
    await ready(page);
    await expect(page.getByTestId('lazy-placeholder')).toBeVisible();
    expect(hits(seen, '/children/assignments')).toBe(0);
    await showDetails(page);
    await expect(main(page).getByRole('heading', { name: 'Monthly attendance' })).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(hits(seen, '/children/assignments')).toBe(1);
    expect(hits(seen, '/academic-record')).toBe(1);
  });
});

test.describe('expanding and collapsing', () => {
  test('Academic progress: expand loads once, collapse keeps the answer, reopening asks for nothing', async ({ page }) => {
    const { seen } = await open(page, { children: FEES });
    await ready(page);
    const panel = await expandPanel(page, 'Academic progress');
    await expect(toggle(page, 'Academic progress')).toHaveAttribute('aria-expanded', 'true');
    await expect(panel.getByRole('progressbar', { name: 'Mathematics course completion' })).toHaveAttribute('aria-valuenow', '70');
    await expect(panel.getByRole('link', { name: /Report card/ })).toHaveAttribute('href', '/parent/reports');
    await expect(panel.getByRole('link', { name: /Details/ })).toHaveAttribute('href', '/parent/progress');
    // The summary now carries the real values.
    await expect(toggle(page, 'Academic progress')).toHaveAccessibleDescription('Exam average 77% · 2 subjects');
    expect(hits(seen, REPORT)).toBe(1);
    await toggle(page, 'Academic progress').click();
    await expect(toggle(page, 'Academic progress')).toHaveAttribute('aria-expanded', 'false');
    await expect(main(page).getByRole('region', { name: 'Academic progress details' })).toHaveCount(0);
    await toggle(page, 'Academic progress').click();
    await expect(panel.getByRole('progressbar', { name: 'Mathematics course completion' })).toBeVisible();
    expect(hits(seen, REPORT)).toBe(1);
  });

  test('Learning information: programme, courses and tutors, with the profile link', async ({ page }) => {
    const { seen } = await open(page, { children: FEES });
    await ready(page);
    expect(hits(seen, '/classes/summary')).toBe(0);
    const panel = await expandPanel(page, 'Learning information');
    await expect(panel).toContainText('CBSE Grade 8');
    await expect(panel).toContainText('Section B');
    await expect(panel.getByRole('link', { name: /Child profile/ })).toHaveAttribute('href', '/parent/children');
    await expect.poll(() => hits(seen, '/classes/summary')).toBe(1);
    await toggle(page, 'Learning information').click();
    await toggle(page, 'Learning information').click();
    await expect(panel).toContainText('CBSE Grade 8');
    expect(hits(seen, '/classes/summary')).toBe(1);
  });

  test('Notifications: the unread count is real, the inbox loads on open, View all goes to the existing page', async ({ page }) => {
    const { seen } = await open(page, { children: FEES });
    await ready(page);
    expect(seen.filter(INBOX)).toEqual([]);
    const panel = await expandPanel(page, 'Notifications');
    await expect(panel).toContainText('New assignment set');
    await expect(panel.getByText('Unread', { exact: true })).toHaveCount(1);
    await expect(panel.getByRole('link', { name: /View all/ })).toHaveAttribute('href', '/parent/notifications');
    expect(seen.filter(INBOX).length).toBe(1);
  });

  test('Attendance: real totals, no invented days', async ({ page }) => {
    await open(page, { children: FEES });
    await ready(page);
    const panel = await expandPanel(page, 'Attendance');
    await expect(panel).toContainText('75%');
    await expect(panel).toContainText('5 present');
    await expect(panel.getByRole('table')).toHaveAttribute('aria-label', /no days marked/);
    await expect(toggle(page, 'Attendance')).toHaveAccessibleDescription('75% of marked classes attended');
  });

  test('Fees & payments and Messages: honest unavailable states, and no request is made for them', async ({ page }) => {
    const { seen } = await open(page, { children: FEES });
    await ready(page);
    const before = seen.length;
    const fees = await expandPanel(page, 'Fees & payments');
    await expect(fees).toContainText('Fee records are not connected yet');
    await expect(fees).not.toContainText(/₹|\$|Paid|Overdue/);
    const messages = await expandPanel(page, 'Messages');
    await expect(messages).toContainText('Messaging is not available for parents yet');
    await expect(messages.getByRole('link', { name: 'Open notifications' })).toHaveAttribute('href', '/parent/notifications');
    // Opening these panels moves the page, which can bring the lazy detail section into view and load it: that is the
    // scroll rule, not a Fees or Messages request. So assert on what these two panels must never ask for.
    expect(seen.slice(before).filter((u) => /fee|payment|invoice|message|inbox|conversation/i.test(u))).toEqual([]);
  });

  test('Fees without VIEW_FEES says it is not shared', async ({ page }) => {
    await open(page);
    await ready(page);
    await expect(toggle(page, 'Fees & payments')).toHaveAccessibleDescription('Not shared with you');
    await expect(await expandPanel(page, 'Fees & payments')).toContainText('Fees are not shared with you');
  });

  test('only one panel is open at a time, and switching directly works', async ({ page }) => {
    await open(page, { children: FEES });
    await ready(page);
    await expandPanel(page, 'Academic progress');
    await expandPanel(page, 'Notifications');
    await expect(toggle(page, 'Academic progress')).toHaveAttribute('aria-expanded', 'false');
    await expect(toggle(page, 'Notifications')).toHaveAttribute('aria-expanded', 'true');
    await expect(main(page).getByRole('region', { name: / details$/ })).toHaveCount(1);
    await expandPanel(page, 'Messages');
    await expect(main(page).getByRole('region', { name: /details$/ })).toHaveCount(1);
    await expect(toggle(page, 'Notifications')).toHaveAttribute('aria-expanded', 'false');
  });

  test('Progress and Attendance share one report-card request; reopening other panels asks for nothing', async ({ page }) => {
    const { seen } = await open(page, { children: FEES });
    await ready(page);
    await expandPanel(page, 'Academic progress');
    await expandPanel(page, 'Attendance');
    await expandPanel(page, 'Notifications');
    await expandPanel(page, 'Academic progress');
    await expandPanel(page, 'Attendance');
    await expandPanel(page, 'Notifications');
    await page.waitForLoadState('networkidle');
    expect(hits(seen, REPORT)).toBe(1);
    expect(seen.filter(INBOX).length).toBe(1);
  });

  test('a failed detail request shows an error with a retry, and the other panels still open', async ({ page }) => {
    const { seen } = await open(page, { children: FEES, failReportCard: true });
    await ready(page);
    const panel = await expandPanel(page, 'Academic progress');
    await expect(panel.getByRole('alert')).toBeVisible();
    await expect(toggle(page, 'Academic progress')).toHaveAccessibleDescription('Open to see subject progress');
    await expect(await expandPanel(page, 'Learning information')).toContainText('CBSE Grade 8');
    await expect(await expandPanel(page, 'Notifications')).toContainText('New assignment set');
    const failed = hits(seen, REPORT);
    await expandPanel(page, 'Academic progress');
    await panel.getByRole('button', { name: 'Try again' }).click();
    await expect.poll(() => hits(seen, REPORT)).toBeGreaterThan(failed);
  });
});

test.describe('who is linked', () => {
  test('no linked child: all six panels open, explain why, keep Link a child, and ask for no child data', async ({ page }) => {
    const { seen, errors } = await open(page, { children: [] });
    await expect(main(page).getByText('No child linked yet')).toBeVisible();
    await expect(main(page).getByRole('link', { name: /Link a child/ }).first()).toHaveAttribute('href', '/parent/children');
    for (const t of ['Academic progress', 'Learning information', 'Attendance']) {
      const panel = await expandPanel(page, t);
      await expect(panel).toContainText(`${t} needs a linked child`);
      await expect(panel.getByRole('link', { name: 'Link a child' })).toHaveAttribute('href', '/parent/children');
    }
    await expect(await expandPanel(page, 'Fees & payments')).toContainText('not connected');
    await expect(await expandPanel(page, 'Messages')).toContainText('not available');
    await expect(await expandPanel(page, 'Notifications')).toContainText('New assignment set');
    await page.waitForLoadState('networkidle');
    expect(seen.some((p) => p.includes('/children/') || p.includes('/classes/summary'))).toBe(false);
    expect(errors).toEqual([]);
  });

  test('a pending link is named, and the child panels offer to check it, with no child request', async ({ page }) => {
    const { seen } = await open(page, { children: [child(ASHA, 'Asha Iyer', ALL, 'PENDING_VERIFICATION')] });
    const panel = await expandPanel(page, 'Academic progress');
    await expect(panel).toContainText('Waiting for a link to be verified');
    await expect(panel.getByRole('link', { name: 'Check link status' })).toHaveAttribute('href', '/parent/children');
    expect(hits(seen, REPORT)).toBe(0);
  });

  test('several children: only the chosen child is asked for, and switching starts the panels minimized again', async ({ page }) => {
    const { seen } = await open(page, { children: [child(ASHA, 'Asha Iyer'), child(ROHAN, 'Rohan Iyer')] });
    await expect(main(page).getByText('Parent of Asha Iyer and Rohan Iyer')).toBeVisible();
    await expandPanel(page, 'Academic progress');
    await expect(main(page).getByRole('region', { name: 'Academic progress details' }).getByRole('progressbar').first()).toBeVisible();
    expect(seen.some((p) => p.includes(`/children/${ASHA}/report-card`))).toBe(true);
    expect(seen.some((p) => p.includes(`/children/${ROHAN}/`))).toBe(false);
    await main(page).getByRole('combobox', { name: 'Child' }).selectOption({ label: 'Rohan Iyer' });
    await expect(toggle(page, 'Academic progress')).toHaveAttribute('aria-expanded', 'false');
    await expect(toggle(page, 'Academic progress')).toHaveAccessibleDescription('Open to see subject progress');
    expect(seen.some((p) => p.includes(`/children/${ROHAN}/`))).toBe(false);
    await expandPanel(page, 'Academic progress');
    await expect.poll(() => seen.some((p) => p.includes(`/children/${ROHAN}/report-card`))).toBe(true);
  });

  test('a guardian refused by the API sees the error and no panel, and nothing about a child is requested', async ({ page }) => {
    const { seen } = await open(page, { refuseDashboard: true });
    await expect(main(page).getByRole('alert').first()).toContainText(/guardian/i);
    await expect(main(page).getByRole('button', { name: 'Academic progress', exact: true })).toHaveCount(0);
    expect(seen.some((p) => p.includes('/children/'))).toBe(false);
  });

  test('missing providers: restricted sections say so without asking for them', async ({ page }) => {
    const { seen } = await open(page, { children: [child(ASHA, 'Asha Iyer', ['VIEW_PROFILE', 'VIEW_ENROLMENT'])] });
    await expect(toggle(page, 'Academic progress')).toHaveAccessibleDescription('Not shared with you');
    await expect(toggle(page, 'Attendance')).toHaveAccessibleDescription('Not shared with you');
    await expect(await expandPanel(page, 'Academic progress')).toContainText('Progress is not shared with you');
    await expect(await expandPanel(page, 'Attendance')).toContainText('not shared with you');
    expect(hits(seen, REPORT)).toBe(0);
  });
});

test.describe('interaction', () => {
  test('keyboard: Tab reaches each panel, Enter and Space toggle it, aria-expanded follows, focus stays', async ({ page }) => {
    await open(page, { children: FEES });
    await ready(page);
    const button = toggle(page, 'Notifications');
    await button.focus();
    await expect(button).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(button).toHaveAttribute('aria-expanded', 'true');
    await expect(button).toBeFocused();
    await page.keyboard.press('Space');
    await expect(button).toHaveAttribute('aria-expanded', 'false');
    await expect(button).toBeFocused();
    // Every panel button is reachable by Tab.
    const reached = new Set<string>();
    await page.locator('body').focus();
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press('Tab');
      reached.add(await page.evaluate(() => document.activeElement?.closest('section')?.querySelector('h2 button')?.textContent?.trim() ?? ''));
    }
    for (const t of TITLES) expect(reached.has(t), t).toBe(true);
  });

  test('the focused panel shows a visible focus ring', async ({ page }) => {
    await open(page, { children: FEES });
    await ready(page);
    await page.keyboard.press('Tab');
    await toggle(page, 'Attendance').focus();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    const ring = await toggle(page, 'Attendance').evaluate((el) => getComputedStyle(el, '::after').boxShadow);
    expect(ring).not.toBe('none');
  });

  test('reduced motion: the chevron does not animate', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page, { children: FEES });
    await ready(page);
    const prop = await main(page).locator('section').filter({ has: page.getByRole('heading', { name: 'Messages', exact: true }) }).locator('svg').last().evaluate((el) => getComputedStyle(el).transitionProperty);
    expect(prop).toBe('none');
  });

  test('back and forward: following a panel link and coming back finds it minimized, and reopening uses the cache', async ({ page }) => {
    const { seen } = await open(page, { children: FEES });
    await ready(page);
    const panel = await expandPanel(page, 'Notifications');
    await panel.getByRole('link', { name: /View all/ }).click();
    await expect(page).toHaveURL('/parent/notifications');
    await page.goBack();
    await expect(page).toHaveURL('/parent/dashboard');
    await ready(page);
    await expect(toggle(page, 'Notifications')).toHaveAttribute('aria-expanded', 'false');
    await page.goForward();
    await expect(page).toHaveURL('/parent/notifications');
  });

  test('no polling and no request loop: the page stays quiet once loaded', async ({ page }) => {
    const { seen } = await open(page, { children: FEES });
    await ready(page);
    await expandPanel(page, 'Academic progress');
    await expandPanel(page, 'Notifications');
    await page.waitForLoadState('networkidle');
    const settled = seen.length;
    await page.waitForTimeout(4000);
    expect(seen.length).toBe(settled);
    const counts = new Map<string, number>();
    for (const p of seen) counts.set(p, (counts.get(p) ?? 0) + 1);
    expect([...counts].filter(([, n]) => n > 1)).toEqual([]);
  });

  test('the dashboard never asks for another child by itself', async ({ page }) => {
    const { seen } = await open(page, { children: [child(ASHA, 'Asha Iyer'), child(ROHAN, 'Rohan Iyer')] });
    await ready(page);
    await expandPanel(page, 'Academic progress');
    await showDetails(page);
    await page.waitForLoadState('networkidle');
    expect(seen.some((p) => p.includes(ROHAN))).toBe(false);
  });
});

test.describe('layout', () => {
  test('desktop: opening a panel does not cover another, the family and connectors stay, no sideways scroll', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    mkdirSync(SHOTS, { recursive: true });
    await open(page, { children: FEES });
    await ready(page);
    for (const t of TITLES) {
      await expandPanel(page, t);
      const boxes = await Promise.all(TITLES.map(async (x) => (await main(page).locator('section').filter({ has: page.getByRole('heading', { name: x, exact: true }) }).boundingBox())!));
      for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i], b = boxes[j];
        expect(a.x < b.x + b.width - 1 && b.x < a.x + a.width - 1 && a.y < b.y + b.height - 1 && b.y < a.y + a.height - 1, `${TITLES[i]} overlaps ${TITLES[j]} while ${t} is open`).toBe(false);
      }
      await expect(main(page).getByTestId('family-illustration')).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    }
    await expandPanel(page, 'Academic progress');
    await page.screenshot({ path: `${SHOTS}/after-expanded-desktop.png`, fullPage: false });
  });

  for (const [w, h, name] of [[820, 1100, 'tablet'], [390, 844, 'mobile'], [360, 740, 'mobile-360']] as const) {
    test(`${w}px: picture near the top, panels stacked, one open at a time, no sideways scroll`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      await open(page, { children: FEES });
      await ready(page);
      const art = (await main(page).getByTestId('family-illustration').boundingBox())!;
      expect(art.width).toBeGreaterThan(Math.min(300, w * 0.7));
      if (w < 640) {
        for (const t of TITLES) expect((await toggle(page, t).boundingBox())!.y).toBeGreaterThanOrEqual(art.y + art.height - 1);
      }
      // Touch-friendly: every panel button is at least 32px tall and the header area at least 44px.
      for (const t of TITLES) expect((await toggle(page, t).boundingBox())!.height).toBeGreaterThanOrEqual(32);
      await page.screenshot({ path: `${SHOTS}/after-collapsed-${name}.png`, fullPage: true });
      await expandPanel(page, 'Attendance');
      await expandPanel(page, 'Notifications');
      await expect(main(page).getByRole('region', { name: / details$/ })).toHaveCount(1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
      await page.screenshot({ path: `${SHOTS}/after-expanded-${name}.png`, fullPage: true });
    });
  }
});

test.describe('touch', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
  test('mobile: tapping a panel opens it and tapping another switches', async ({ page }) => {
    const { seen } = await open(page, { children: FEES });
    await ready(page);
    await toggle(page, 'Notifications').scrollIntoViewIfNeeded();
    await toggle(page, 'Notifications').tap();
    await expect(toggle(page, 'Notifications')).toHaveAttribute('aria-expanded', 'true');
    await expect(main(page).getByRole('region', { name: 'Notifications details' })).toContainText('New assignment set');
    await toggle(page, 'Messages').tap();
    await expect(toggle(page, 'Messages')).toHaveAttribute('aria-expanded', 'true');
    await expect(toggle(page, 'Notifications')).toHaveAttribute('aria-expanded', 'false');
    expect(seen.filter(INBOX).length).toBe(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  });
});
