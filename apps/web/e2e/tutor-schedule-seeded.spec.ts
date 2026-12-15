import { expect, test, type Page } from '@playwright/test';

/**
 * EDU-WEB-011 against the real API on a disposable database. Skipped unless E2E_SCHEDULE=1.
 * Run after fresh.ps1 and seed-avail.js (approves tutor@, registers tutor2@ without a profile). WRITES availability,
 * so run it once per fresh database. No classes are seeded here (classes-seeded.spec.ts covers them), so lists are empty.
 */
test.skip(!process.env.E2E_SCHEDULE, 'Set E2E_SCHEDULE=1 and E2E_PASSWORD to run against a seeded disposable backend');
test.describe.configure({ mode: 'serial' });
test.use({ timezoneId: 'Asia/Kolkata', locale: 'en-US' });
const shots = '../../docs/frontend/screenshots';

async function logIn(page: Page, who: string, home: RegExp) {
  for (let attempt = 0; attempt < 5; attempt++) {
    await page.goto('/login');
    await page.getByLabel('Email or Mobile').fill(`${who}@example.test`);
    await page.getByLabel('Password', { exact: true }).fill(process.env.E2E_PASSWORD ?? '');
    await page.getByRole('button', { name: 'Log In' }).click();
    const throttled = page.getByRole('alert').filter({ hasText: /Too Many Requests/ });
    await Promise.race([page.waitForURL(home, { timeout: 15000 }).catch(() => undefined), throttled.waitFor({ timeout: 15000 }).catch(() => undefined)]);
    if (home.test(page.url())) break;
    await page.waitForTimeout(20000);
  }
  await expect(page).toHaveURL(home);
  await page.waitForLoadState('networkidle');
}
const ready = async (page: Page, path: string) => {
  await page.goto(path);
  await page.waitForLoadState('networkidle');
  await expect(page.getByRole('status').filter({ hasText: /^Loading/ })).toHaveCount(0, { timeout: 20000 });
};
const main = (page: Page) => page.getByRole('main');
const noOverflow = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
const both = async (page: Page, name: string) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.screenshot({ path: `${shots}/edu-web-011-${name}-desktop.png`, fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await noOverflow(page);
  await page.screenshot({ path: `${shots}/edu-web-011-${name}-mobile.png`, fullPage: true });
  await page.setViewportSize({ width: 1440, height: 900 });
};

test('class pages show empty lists from the class records, and no class that does not exist', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await logIn(page, 'tutor', /\/tutor\/dashboard/);
  await ready(page, '/tutor/classes');
  await expect(main(page)).toContainText('No upcoming classes');
  await expect(main(page).getByText('Today’s classes', { exact: true })).toBeVisible();
  await both(page, 'classes');
  await ready(page, '/tutor/classes/upcoming');
  await expect(main(page)).toContainText('No upcoming classes');
  await both(page, 'upcoming');
  await ready(page, '/tutor/classes/history');
  await both(page, 'history');
  await ready(page, '/tutor/classes/11111111-2222-3333-4444-555555555555');
  await expect(main(page)).toContainText('Class not found');
  await both(page, 'class-details');
});

test('a tutor with no schedule sees the empty state; a real schedule is created, listed and offered as slots', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await logIn(page, 'tutor', /\/tutor\/dashboard/);
  await ready(page, '/tutor/availability');
  await expect(main(page)).toContainText('No weekly schedule yet');
  await both(page, 'availability-empty');
  await main(page).getByRole('button', { name: 'Add schedule' }).click();
  const form = main(page).getByRole('form', { name: 'Add weekly schedule' });
  await form.getByLabel('Name').fill('Monday mornings');
  await form.locator('#w-day-0').selectOption('1');
  await form.locator('#w-start-0').fill('09:00');
  await form.locator('#w-end-0').fill('12:00');
  await form.getByRole('button', { name: 'Save schedule' }).click();
  await expect(main(page).getByText('Schedule added.')).toBeVisible();
  await expect(main(page).getByText('Monday mornings')).toBeVisible();
  await expect(main(page).getByText('Mon 09:00–12:00')).toBeVisible();
  await page.reload();
  await expect(main(page).getByText('Mon 09:00–12:00')).toBeVisible(); // it was really saved
  await expect(main(page)).toContainText('9:00 AM');
  // The same Monday time again is refused before the API (which would accept it)
  await main(page).getByRole('button', { name: 'Add schedule' }).click();
  const again = main(page).getByRole('form', { name: 'Add weekly schedule' });
  await again.getByLabel('Name').fill('Duplicate');
  await again.locator('#w-day-0').selectOption('1');
  await again.locator('#w-start-0').fill('10:00');
  await again.locator('#w-end-0').fill('11:00');
  await again.getByRole('button', { name: 'Save schedule' }).click();
  await expect(again.getByRole('alert').filter({ hasText: 'overlaps another one' })).toContainText('Monday mornings');
  await again.getByRole('button', { name: 'Cancel' }).click();
  await both(page, 'availability');
});

test('blocked time, leave and preferences are saved by the API and survive a reload', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await logIn(page, 'tutor', /\/tutor\/dashboard/);
  await ready(page, '/tutor/availability');
  await main(page).getByRole('button', { name: 'Add period' }).click();
  const ex = main(page).getByRole('form', { name: 'Add period' });
  const day = new Date(Date.now() + 9 * 86400000).toISOString().slice(0, 10);
  await ex.getByLabel('Start date').fill(day);
  await ex.getByLabel('Start time').fill('10:00');
  await ex.getByLabel('End time').fill('11:00');
  await ex.getByLabel('Reason (optional)').fill('Dentist');
  await ex.getByRole('button', { name: 'Save period' }).click();
  await expect(main(page).getByText('Period added.')).toBeVisible();
  await main(page).getByRole('button', { name: 'Request leave' }).click();
  const lv = main(page).getByRole('form', { name: 'Request leave' });
  const far = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
  await lv.getByLabel('First day').fill(far);
  await lv.getByLabel('Reason').fill('Family event');
  await lv.getByRole('button', { name: 'Send request' }).click();
  await expect(main(page).getByText(/Leave request sent/)).toBeVisible();
  await expect(main(page)).toContainText('Waiting for review');
  const prefs = main(page).getByRole('form', { name: 'Scheduling preferences' });
  await prefs.getByLabel('Buffer between sessions (minutes)').fill('15');
  await prefs.getByRole('button', { name: 'Save preferences' }).click();
  await expect(prefs.getByText('Scheduling preferences saved.')).toBeVisible();
  await page.reload();
  await expect(main(page)).toContainText('Dentist');
  await expect(main(page)).toContainText('Family event');
  await expect(main(page).getByLabel('Buffer between sessions (minutes)')).toHaveValue('15');
  await both(page, 'availability-full');
  // Edit then delete the period, and cancel the pending leave
  await main(page).getByRole('button', { name: /^Delete Blocked time/ }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
  await expect(main(page).getByText('Period deleted.')).toBeVisible();
  await main(page).getByRole('button', { name: /^Cancel leave request/ }).click();
  await expect(main(page).getByText('Leave request cancelled.')).toBeVisible();
});

test('the calendar shows the saved availability in the chosen time zone', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await logIn(page, 'tutor', /\/tutor\/dashboard/);
  await ready(page, '/tutor/classes/calendar');
  await expect(main(page)).toContainText('Booked classes are on the My classes calendar');
  await expect(main(page).getByRole('gridcell').filter({ hasText: '9:00 AM–12:00 PM' }).first()).toBeVisible();
  await both(page, 'calendar-month');
  await main(page).getByRole('button', { name: 'week', exact: true }).click();
  await expect(main(page).getByRole('gridcell').filter({ hasText: '9:00 AM–12:00 PM' })).toHaveCount(0); // the schedule starts today, so this week has no Monday yet
  await main(page).getByRole('button', { name: 'Next week' }).click();
  await expect(main(page).getByRole('gridcell').filter({ hasText: '9:00 AM–12:00 PM' })).toHaveCount(1);
  await both(page, 'calendar-week');
  await main(page).locator('#cal-tz').selectOption('America/New_York');
  await expect(main(page).getByRole('gridcell').filter({ hasText: /10:30 PM/ })).toHaveCount(1);
  await main(page).getByRole('button', { name: 'day', exact: true }).click();
  await both(page, 'calendar-day');
});

test('another tutor never sees this tutor’s availability, and a tutor with no profile is told so', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await logIn(page, 'tutor2', /\/tutor\/dashboard/);
  await ready(page, '/tutor/availability');
  await expect(main(page)).not.toContainText('Monday mornings');
  await expect(main(page)).toContainText(/No teaching profile yet|No weekly schedule yet/);
  await ready(page, '/tutor/classes/calendar');
  await expect(main(page).getByRole('gridcell').filter({ hasText: '9:00 AM' })).toHaveCount(0);
  await both(page, 'other-tutor');
});

test('a student cannot open the tutor schedule pages', async ({ page }) => {
  await logIn(page, 'student', /\/student\/dashboard/);
  for (const path of ['/tutor/availability', '/tutor/classes', '/tutor/classes/calendar']) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/student\/dashboard/);
  }
});
