import { expect, test, type Page } from '@playwright/test';

// EDU-WEB-040: the redesigned homepage, header and footer. The pages are the real Next.js routes; only the
// backend API is stubbed (no courses, logged out), and every internal link is also requested from the server.
const shots = '../../docs/frontend/screenshots';
const NUMBER = '919352276227';
const TEL = 'tel:+919352276227';

async function open(page: Page, path = '/') {
  const problems: string[] = [];
  // A logged-out visitor's session check returns 401 on every public page; the browser reports that itself.
  page.on('console', (m) => m.type() === 'error' && !/status of 401/.test(m.text()) && problems.push(m.text()));
  page.on('pageerror', (e) => problems.push(e.message));
  await page.route('**/api/v1/**', (route) =>
    route.request().url().includes('/identity/refresh')
      ? route.fulfill({ status: 401, json: { data: null, error: { code: 'UNAUTHORIZED', message: 'No session' } } })
      // The tutor search answers { tutors }, every other list { items }: both empty.
      : route.fulfill({ json: { data: route.request().url().includes('/discovery/tutors') ? { tutors: [] } : { items: [] }, meta: {}, error: null } }),
  );
  await page.goto(path);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  return problems;
}

const noSideways = (page: Page) =>
  expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

test.describe('homepage', () => {
  test('has the agreed title and description, one H1 and every section', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const problems = await open(page);
    await expect(page).toHaveTitle('Global Online Education | Learn, Teach and Grow Without Borders');
    await expect(page.locator('meta[name="description"]')).toHaveAttribute('content',
      'Discover Global Online Education, an international learning platform connecting students, tutors, parents and institutions through modern online education.');
    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', 'Global Online Education | Learn, Teach and Grow Without Borders');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('A Global Online Education Platform');
    for (const name of ['Learning for Everyone', 'Featured courses', 'Why Global Online Education', 'Need Help? Talk to Our Team', 'Your Learning Journey Starts Here.']) {
      await expect(page.getByRole('heading', { level: 2, name, exact: true })).toBeVisible();
    }
    for (const name of ['Students', 'Tutors', 'Parents', 'Institutions', 'Learn Without Boundaries', 'Connect With Approved Tutors', 'Access Structured Learning', 'Build Lasting Knowledge']) {
      await expect(page.getByRole('heading', { level: 3, name, exact: true })).toBeVisible();
    }
    for (const text of ['Global Access', 'Flexible Learning', 'Approved Tutors', 'Structured Progress']) await expect(page.getByText(text, { exact: true })).toBeVisible();
    // The hero picture is described once for screen readers; its decorative parts are hidden.
    await expect(page.getByRole('img', { name: /learners and tutors around the world/ })).toBeVisible();
    // The sections that were replaced are gone, and the brand is never the old word order.
    await expect(page.getByText(/How the platform works|Who it is for/)).toHaveCount(0);
    expect(await page.locator('body').innerText()).not.toContain('Online Global Education');
    await page.mouse.wheel(0, 6000);
    // Back to the top, so the sticky header is drawn where it belongs in a full-page picture.
    await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
    await page.screenshot({ path: `${shots}/edu-web-040-home-desktop.png`, fullPage: true });
    expect(problems).toEqual([]);
  });

  test('every call to action goes to a real page', async ({ page }) => {
    await open(page);
    const main = page.getByRole('main');
    const hero = main.locator('section').first();
    await expect(hero.getByRole('link', { name: 'Get Started' })).toHaveAttribute('href', '/register');
    await expect(hero.getByRole('link', { name: 'Explore Courses' })).toHaveAttribute('href', '/courses');
    for (const [name, href] of [['Explore Learning', '/courses'], ['Become a Tutor', '/register'], ['Parent Support', '/register'], ['Institutional Enquiries', '/contact'], ['View all', '/courses']]) {
      await expect(main.getByRole('link', { name, exact: true })).toHaveAttribute('href', href);
    }
    const final = main.locator('section[aria-labelledby="start"]');
    await expect(final.getByRole('link', { name: 'Explore Courses' })).toHaveAttribute('href', '/courses');
    await expect(final.getByRole('link', { name: 'Get Started' })).toHaveAttribute('href', '/register');
    // Clicking through, not only reading the address.
    await hero.getByRole('link', { name: 'Get Started' }).click();
    await expect(page).toHaveURL('/register');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  });

  test('the helpline and WhatsApp use the official number only, and WhatsApp is not said to send by itself', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page);
    const header = page.getByRole('banner');
    const call = header.getByRole('link', { name: 'Call our helpline on +91 93522 76227' });
    await expect(call).toHaveAttribute('href', TEL);
    await expect(call).toContainText('Need Help?');
    await expect(call).toContainText('+91 93522 76227');
    await expect(page.getByRole('main').getByRole('link', { name: 'Call our helpline on +91 93522 76227' })).toHaveAttribute('href', TEL);
    for (const href of await page.locator('a[href^="tel:"]').evaluateAll((as) => as.map((a) => a.getAttribute('href')))) expect(href).toBe(TEL);
    const wa = page.locator('a[href*="wa.me"]');
    expect(await wa.count()).toBeGreaterThanOrEqual(3);
    for (const a of await wa.all()) {
      const url = new URL((await a.getAttribute('href'))!);
      expect(url.pathname).toBe(`/${NUMBER}`);
      await expect(a).toHaveAttribute('target', '_blank');
      await expect(a).toHaveAttribute('rel', /noopener/);
    }
    const main = page.getByRole('main').getByRole('link', { name: 'Chat on WhatsApp (opens WhatsApp in a new tab)' });
    expect(new URL((await main.getAttribute('href'))!).searchParams.get('text')).toBe(
      'Hello Global Online Education Team. I would like to know more about your learning platform and available courses.');
    await expect(page.getByText('Nothing is sent until you press Send.', { exact: false })).toBeVisible();
    const body = (await page.locator('body').innerText()).toLowerCase();
    for (const claim of ['message sent', 'sent automatically', 'delivered automatically', 'we will reply within', 'business hours', '24/7', '@']) expect(body).not.toContain(claim);
    // Only the one number appears.
    expect(body.match(/\+?\d[\d\s]{8,}\d/g)?.every((n) => n.replace(/\D/g, '') === NUMBER)).toBe(true);
    await expect(page.getByRole('link', { name: 'Chat with us on WhatsApp (opens in a new tab)' })).toBeInViewport();
  });

  test('no social media account is shown until a verified address is configured', async ({ page }) => {
    await open(page);
    await expect(page.locator('a[href*="facebook."], a[href*="instagram."], a[href*="linkedin."], a[href*="youtube."], a[href*="twitter."], a[href*="x.com"]')).toHaveCount(0);
    await expect(page.getByText('Follow us', { exact: true })).toHaveCount(0);
    await expect(page.locator('a[href="#"], a[href=""]')).toHaveCount(0);
  });

  test('the footer has quick links, the learning ecosystem, support, language and legal links', async ({ page }) => {
    await open(page);
    const footer = page.getByRole('contentinfo');
    for (const name of ['Quick links', 'Learning ecosystem', 'Support', 'Language']) await expect(footer.getByRole('heading', { name, exact: true })).toBeVisible();
    const quick = footer.getByRole('navigation', { name: 'Footer' });
    for (const [name, href] of [['Home', '/'], ['Courses', '/courses'], ['Tutors', '/tutors'], ['About', '/about'], ['Contact', '/contact']]) {
      await expect(quick.getByRole('link', { name, exact: true })).toHaveAttribute('href', href);
    }
    const legal = footer.getByRole('navigation', { name: 'Legal' });
    await expect(legal.getByRole('link', { name: 'Terms of Service' })).toHaveAttribute('href', '/terms');
    await expect(legal.getByRole('link', { name: 'Privacy Policy' })).toHaveAttribute('href', '/privacy');
    await expect(footer.getByRole('combobox', { name: 'Choose language' })).toHaveText(/English/);
    // An ecosystem link scrolls to its card on the homepage, below the sticky header.
    await footer.getByRole('link', { name: 'Institutions', exact: true }).click();
    await expect(page).toHaveURL('/#institutions');
    await expect(page.locator('#institutions')).toBeInViewport();
    const [cardTop, headerBottom] = await Promise.all([
      page.locator('#institutions').evaluate((e) => e.getBoundingClientRect().top),
      page.getByRole('banner').evaluate((e) => e.getBoundingClientRect().bottom),
    ]);
    expect(cardTop).toBeGreaterThanOrEqual(headerBottom - 1);
  });

  test('every internal link on the homepage leads to a page that exists', async ({ page, request }) => {
    await open(page);
    const hrefs = [...new Set(await page.locator('a[href^="/"]').evaluateAll((as) => as.map((a) => a.getAttribute('href')!.split('#')[0] || '/')))];
    expect(hrefs.length).toBeGreaterThan(6);
    for (const href of hrefs) expect((await request.get(href)).status(), href).toBeLessThan(400);
    for (const id of ['students', 'tutors', 'parents', 'institutions']) await expect(page.locator(`#${id}`)).toHaveCount(1);
  });

  for (const [label, width] of [['mobile', 375], ['tablet', 768], ['laptop', 1024], ['desktop', 1440]] as const) {
    test(`fits ${width}px (${label}) without sideways scrolling, with a working header`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      const problems = await open(page);
      await noSideways(page);
      const offenders = await page.getByRole('main').locator('h1, h2, h3, p, li, a').evaluateAll((els) =>
        els.filter((e) => {
          const r = e.getBoundingClientRect();
          return r.width > 0 && (r.left < -1 || r.right > document.documentElement.clientWidth + 1);
        }).map((e) => e.textContent?.slice(0, 40)));
      expect(offenders).toEqual([]);
      const header = page.getByRole('banner');
      await expect(header.getByRole('combobox', { name: 'Choose language' })).toBeVisible();
      if (width < 1024) {
        await expect(header.getByRole('navigation', { name: 'Main' })).toBeHidden();
        const menu = header.getByRole('button', { name: 'Open menu' });
        await expect(menu).toHaveAttribute('aria-expanded', 'false');
        await menu.click();
        const nav = header.getByRole('navigation', { name: 'Mobile' });
        await expect(header.getByRole('button', { name: 'Close menu' })).toHaveAttribute('aria-expanded', 'true');
        await expect(nav.getByRole('link', { name: 'Call our helpline on +91 93522 76227' })).toHaveAttribute('href', TEL);
        await expect(nav.getByRole('link', { name: 'Chat on WhatsApp (opens WhatsApp in a new tab)' })).toBeVisible();
        await expect(nav.getByRole('link', { name: 'Log In' })).toBeVisible();
        if (label === 'mobile') await page.screenshot({ path: `${shots}/edu-web-040-menu-mobile.png` });
        await nav.getByRole('link', { name: 'About' }).click();
      } else {
        await expect(header.getByRole('link', { name: 'Call our helpline on +91 93522 76227' }).first()).toBeVisible();
        await expect(header.getByRole('link', { name: 'Register' })).toBeVisible();
        await header.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'About' }).click();
      }
      await expect(page).toHaveURL('/about');
      if (label !== 'desktop') {
        await page.goto('/');
        await page.mouse.wheel(0, 6000);
        // Back to the top, so the sticky header is drawn where it belongs in a full-page picture.
        await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
        await page.screenshot({ path: `${shots}/edu-web-040-home-${label}.png`, fullPage: true });
      }
      expect(problems).toEqual([]);
    });
  }

  test('respects reduced motion: nothing floats', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page);
    const animated = await page.locator('main *').evaluateAll((els) => els.filter((e) => getComputedStyle(e).animationName !== 'none').length);
    expect(animated).toBe(0);
  });
});
