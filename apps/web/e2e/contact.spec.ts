import { expect, test, type Page } from '@playwright/test';

// The contact page sends nothing itself: it builds WhatsApp click-to-chat links. These tests check those links
// and the page; wa.me is intercepted, so no request leaves the machine and nothing is delivered anywhere.
const NUMBER = '919352276227';
const shots = '../../docs/frontend/screenshots';

async function open(page: Page, path = '/contact') {
  const problems: string[] = [];
  // A visitor who is not logged in gets a 401 from the session check on every public page; the browser
  // reports that response itself. Any other console error fails the test.
  page.on('console', (m) => m.type() === 'error' && !/status of 401/.test(m.text()) && problems.push(m.text()));
  page.on('pageerror', (e) => problems.push(e.message));
  await page.route('**/api/v1/**', (route) =>
    route.request().url().includes('/identity/refresh')
      ? route.fulfill({ status: 401, json: { data: null, error: { code: 'UNAUTHORIZED', message: 'No session' } } })
      : route.fulfill({ json: { data: { items: [] }, meta: {}, error: null } }),
  );
  await page.context().route('https://wa.me/**', (route) => route.fulfill({ contentType: 'text/html', body: '<title>WhatsApp stand-in</title>' }));
  // Records what the form asks the browser to open, instead of opening it.
  await page.addInitScript(() => {
    (window as unknown as { opened: unknown[] }).opened = [];
    window.open = (...args: unknown[]) => {
      (window as unknown as { opened: unknown[] }).opened.push(args);
      return null;
    };
  });
  await page.goto(path);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  return problems;
}
const opened = (page: Page) => page.evaluate(() => (window as unknown as { opened: [string, string, string][] }).opened);
const textOf = (url: string) => new URL(url).searchParams.get('text');
const form = (page: Page) => page.getByRole('form', { name: 'Enquiry form' });
const send = (page: Page) => form(page).getByRole('button', { name: 'Send Enquiry via WhatsApp' });

async function fill(page: Page, v: Partial<Record<'name' | 'email' | 'mobile' | 'category' | 'subject' | 'message', string>>) {
  const f = form(page);
  if (v.name !== undefined) await f.getByLabel('Full name *').fill(v.name);
  if (v.email !== undefined) await f.getByLabel('Email address (optional)').fill(v.email);
  if (v.mobile !== undefined) await f.getByLabel('WhatsApp / mobile number (optional)').fill(v.mobile);
  if (v.category !== undefined) await f.getByLabel('Enquiry category *').selectOption(v.category);
  if (v.subject !== undefined) await f.getByLabel('Subject *').fill(v.subject);
  if (v.message !== undefined) await f.getByLabel('Message *').fill(v.message);
}

test.describe('contact page', () => {
  test('replaces the placeholder with the contact page, with one H1, the agreed title and every section', async ({ page }) => {
    const problems = await open(page);
    await expect(page).toHaveTitle('Contact Global Online Education | Course & Learning Support');
    await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', 'Contact Global Online Education for course enquiries, admissions, tutoring opportunities and learning support.');
    await expect(page.getByText(/not published yet|still to be provided/)).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('We’re Here to Help You Learn and Grow.');
    for (const name of ['How we can help', 'WhatsApp Support', 'Course Enquiries', 'Tutor & Teaching Enquiries', 'Send an enquiry', 'Frequently asked questions', 'Let’s Find the Right Learning Path for You.']) {
      await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
    }
    await expect(page.getByRole('main').getByText('+91 93522 76227').first()).toBeVisible();
    // The header and footer are the site's own, with Contact marked as the current page.
    await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Contact' })).toHaveAttribute('aria-current', 'page');
    await expect(page.getByRole('navigation', { name: 'Legal' }).getByRole('link', { name: 'Privacy Policy' })).toBeVisible();
    await page.screenshot({ path: `${shots}/edu-web-038-contact-desktop.png`, fullPage: true });
    expect(problems).toEqual([]);
  });

  test('every WhatsApp button goes to the official number, in a new tab, with a fitting message', async ({ page }) => {
    await open(page);
    const links = page.locator('a[href*="wa.me"]');
    expect(await links.count()).toBeGreaterThanOrEqual(6);
    for (const link of await links.all()) {
      const href = (await link.getAttribute('href'))!;
      expect(new URL(href).origin + new URL(href).pathname).toBe(`https://wa.me/${NUMBER}`);
      await expect(link).toHaveAttribute('target', '_blank');
      await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    }
    const hrefOf = async (name: string) => (await page.getByRole('link', { name }).first().getAttribute('href'))!;
    expect(textOf(await hrefOf('Send an Enquiry about courses'))).toContain('know more about your courses');
    expect(textOf(await hrefOf('Contact Support about teaching'))).toContain('interested in teaching');
    expect(textOf(await hrefOf('Start WhatsApp Chat with our support team'))).toContain('I would like some help');
    // The hero's second button moves to the form on this page instead.
    await page.getByRole('link', { name: 'Send an Enquiry', exact: true }).click();
    await expect(page).toHaveURL(/#enquiry$/);
  });

  test('clicking a WhatsApp button opens wa.me in a new tab, on a desktop and on a phone', async ({ page, browser }) => {
    await open(page);
    const [popup] = await Promise.all([page.waitForEvent('popup'), page.getByRole('link', { name: 'Chat with us on WhatsApp (opens in a new tab)', exact: true }).click()]);
    expect(popup.url()).toBe(`https://wa.me/${NUMBER}`);
    await popup.close();

    const phone = await browser.newContext({ baseURL: 'http://localhost:3001', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36' });
    const mobile = await phone.newPage();
    await open(mobile);
    const [tab] = await Promise.all([mobile.waitForEvent('popup'), mobile.getByRole('link', { name: 'Send an Enquiry about courses (opens WhatsApp in a new tab)' }).tap()]);
    expect(new URL(tab.url()).pathname).toBe(`/${NUMBER}`);
    expect(textOf(tab.url())).toContain('know more about your courses');
    await mobile.screenshot({ path: `${shots}/edu-web-038-contact-mobile.png`, fullPage: true });
    await phone.close();
  });

  test('refuses an incomplete enquiry, explains each problem and keeps what was typed', async ({ page }) => {
    await open(page);
    await send(page).click();
    const f = form(page);
    for (const message of ['Enter your full name', 'Choose what your enquiry is about', 'Enter a subject', 'Enter your message']) await expect(f.getByText(message)).toBeVisible();
    await expect(f.getByLabel('Full name *')).toHaveAttribute('aria-invalid', 'true');
    await expect(f.getByLabel('Full name *')).toBeFocused();
    expect(await opened(page)).toEqual([]);

    await fill(page, { name: 'Asha Rao', email: 'asha@', mobile: 'call me', category: 'Tutor Enquiry', subject: 'Teaching', message: 'Hello' });
    await send(page).click();
    await expect(f.getByText('Enter a valid email address, or leave it empty')).toBeVisible();
    await expect(f.getByText(/Enter a valid mobile number/)).toBeVisible();
    expect(await opened(page)).toEqual([]);
    await expect(f.getByLabel('Full name *')).toHaveValue('Asha Rao');
    await expect(f.getByLabel('Enquiry category *')).toHaveValue('Tutor Enquiry');
    await expect(f.getByLabel('Message *')).toHaveValue('Hello');
    await expect(page.getByText('Your message is ready in WhatsApp')).toHaveCount(0);
  });

  test('a valid enquiry opens WhatsApp with every detail filled in, and says it is not sent until Send is pressed', async ({ page }) => {
    const problems = await open(page);
    const message = 'Two questions:\n1. Fees & timings?\n2. Is 50% online? #maths "quoted" <b>';
    await fill(page, { name: 'Ravi & Sons', email: 'ravi@example.com', mobile: '+91 98765 43210', category: 'Admission & Enrolment', subject: 'Q&A for Grade 7?', message });
    await send(page).click();

    const calls = await opened(page);
    expect(calls).toHaveLength(1);
    const [url, target, features] = calls[0];
    expect(target).toBe('_blank');
    expect(features).toContain('noopener');
    expect(url.startsWith(`https://wa.me/${NUMBER}?text=`)).toBe(true);
    expect(textOf(url)).toBe([
      'Hello Global Online Education Team,', '', 'I would like to make an enquiry.', '',
      'Name: Ravi & Sons', 'Email: ravi@example.com', 'Mobile: +91 98765 43210', 'Category: Admission & Enrolment', 'Subject: Q&A for Grade 7?', '',
      'Message:', message, '', 'Please guide me further.',
    ].join('\n'));

    const status = page.getByRole('status').filter({ hasText: 'Your message is ready in WhatsApp' });
    await expect(status).toBeVisible();
    await expect(status).toBeFocused();
    await expect(status).toContainText('It has not been sent yet: press Send in WhatsApp to send it.');
    await expect(status).toContainText('+91 93522 76227');
    await expect(page.getByText(/sent successfully|message sent|thank you for your message/i)).toHaveCount(0);
    expect(textOf((await status.getByRole('link', { name: /Open WhatsApp again/ }).getAttribute('href'))!)).toBe(textOf(url));
    // The form keeps the enquiry, so it can be corrected and sent again.
    await expect(form(page).getByLabel('Subject *')).toHaveValue('Q&A for Grade 7?');
    expect(problems).toEqual([]);
  });

  test('leaving the optional details empty works, and they are left out of the message', async ({ page }) => {
    await open(page);
    await fill(page, { name: 'Asha Rao', category: 'General Enquiry', subject: 'Hello', message: 'A question' });
    await send(page).click();
    const text = textOf((await opened(page))[0][0])!;
    expect(text).toContain('Name: Asha Rao\nCategory: General Enquiry');
    expect(text).not.toMatch(/Email:|Mobile:/);
  });

  test('copies the whole message to the clipboard as a fallback', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'http://localhost:3001' });
    await open(page);
    await fill(page, { name: 'Asha Rao', category: 'Technical Support', subject: 'Login', message: 'Line one\nLine two' });
    await send(page).click();
    const expected = textOf((await opened(page))[0][0]);
    await page.getByRole('button', { name: 'Copy message' }).click();
    await expect(page.getByRole('button', { name: 'Message copied' })).toBeVisible();
    await expect(page.getByText('Your message is copied.')).toBeVisible();
    // The Windows clipboard stores line breaks as CRLF, so they come back as \r\n; the text is otherwise the same.
    expect((await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, '\n')).toBe(expected);
  });

  test('when copying is blocked, the message is shown selected to copy by hand', async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.reject(new Error('blocked')) } }));
    await open(page);
    await fill(page, { name: 'Asha Rao', category: 'Technical Support', subject: 'Login', message: 'Line one\nLine two' });
    await send(page).click();
    await page.getByRole('button', { name: 'Copy message' }).click();
    await expect(page.getByText('Copying is not available in this browser.')).toBeVisible();
    const box = page.getByLabel('Your message', { exact: true });
    await expect(box).toHaveValue(textOf((await opened(page))[0][0])!);
  });

  test('the FAQ opens and closes with the mouse and the keyboard', async ({ page }) => {
    await open(page);
    const q = page.getByRole('button', { name: 'How can I become a tutor?' });
    const answer = page.getByRole('region', { name: 'How can I become a tutor?' });
    await expect(q).toHaveAttribute('aria-expanded', 'false');
    await expect(answer).toBeHidden();
    await q.click();
    await expect(q).toHaveAttribute('aria-expanded', 'true');
    await expect(answer).toContainText('reviews and approves tutor profiles');
    await q.click();
    await expect(answer).toBeHidden();

    const other = page.getByRole('button', { name: 'How do I enrol as a student?' });
    await other.focus();
    await page.keyboard.press('Enter');
    await expect(other).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Space');
    await expect(other).toHaveAttribute('aria-expanded', 'false');
    expect(await page.getByRole('main').getByRole('button', { name: /\?$/ }).count()).toBe(6);
  });

  test('the floating WhatsApp button stays in view and opens a chat', async ({ page }) => {
    await open(page);
    const fab = page.getByRole('link', { name: 'Chat with us on WhatsApp (opens in a new tab)' });
    await expect(fab).toBeInViewport();
    await page.mouse.wheel(0, 3000);
    await expect(fab).toBeInViewport();
    await expect(fab).toHaveAttribute('href', `https://wa.me/${NUMBER}`);
  });

  test('every link on the page leads somewhere that exists', async ({ page, request }) => {
    await open(page);
    const hrefs = [...new Set(await page.locator('a[href^="/"]').evaluateAll((as) => as.map((a) => a.getAttribute('href')!.split('#')[0] || '/')))];
    expect(hrefs.length).toBeGreaterThan(5);
    for (const href of hrefs) expect((await request.get(href)).status(), href).toBeLessThan(400);
  });

  for (const width of [360, 768, 1280]) {
    test(`fits ${width}px without sideways scrolling, and the menu still works`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await open(page);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
      // The full navigation shows from 1024px; narrower screens use the menu.
      if (width < 1024) {
        await page.getByRole('button', { name: 'Open menu' }).click();
        await page.getByRole('navigation', { name: 'Mobile' }).getByRole('link', { name: 'Courses' }).click();
        await expect(page).toHaveURL('/courses');
      }
    });
  }
});
