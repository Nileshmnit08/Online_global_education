import { expect, test, type Page } from '@playwright/test';

const shots = '../../docs/frontend/screenshots';
const SECTIONS = [
  'An Idea Born from a Simple Question: Can Learning Be Better?',
  'Learning Is More Than Teaching. It Is Understanding, Retaining and Applying.',
  'A More Versatile Environment for Modern Learners.',
  'One Learning Ecosystem. Multiple Possibilities.',
  'A World Where Quality Education Knows No Borders.',
  'Making Learning More Meaningful, Accessible and Effective.',
  'Built Around the Learner. Guided by Innovation.',
  'Your Learning Journey Deserves a Better Beginning.',
];

async function open(page: Page) {
  const problems: string[] = [];
  // A logged-out visitor's session check returns 401 on every public page; the browser reports that itself.
  page.on('console', (m) => m.type() === 'error' && !/status of 401/.test(m.text()) && problems.push(m.text()));
  page.on('pageerror', (e) => problems.push(e.message));
  await page.route('**/api/v1/**', (route) =>
    route.request().url().includes('/identity/refresh')
      ? route.fulfill({ status: 401, json: { data: null, error: { code: 'UNAUTHORIZED', message: 'No session' } } })
      : route.fulfill({ json: { data: { items: [] }, meta: {}, error: null } }),
  );
  await page.goto('/about');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  return problems;
}

/** Scrolls through the whole page so every section has been revealed. */
async function scrollThrough(page: Page) {
  const height = await page.evaluate(() => document.body.scrollHeight);
  for (let y = 0; y < height; y += 400) await page.mouse.wheel(0, 400);
  await expect(page.locator('[data-reveal="hidden"]')).toHaveCount(0);
  await page.evaluate(() => scrollTo(0, 0));
}

test.describe('about page', () => {
  test('replaces the placeholder with the brand story: title, description, one H1 and every section', async ({ page }) => {
    const problems = await open(page);
    await expect(page).toHaveTitle('About Global Online Education | Redefining How the World Learns');
    await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /^Discover Global Online Education, an innovation-led learning platform/);
    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', 'About Global Online Education | Redefining How the World Learns');
    await expect(page.getByText(/Placeholder|have not been supplied/)).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Education Without Boundaries. Learning Without Limits.');
    for (const name of SECTIONS) await expect(page.getByRole('heading', { level: 2, name })).toBeAttached();
    await scrollThrough(page);
    for (const name of SECTIONS) await expect(page.getByRole('heading', { level: 2, name })).toBeVisible();
    for (const name of ['Students', 'Tutors', 'Parents', 'Schools & Institutions', 'Concept-Based Education', 'Meaningful Academic Progress']) {
      await expect(page.getByRole('heading', { level: 3, name, exact: true })).toBeVisible();
    }
    await expect(page.getByText('Founded by engineers and PhD holders, Global Online Education')).toBeVisible();
    await expect(page.getByText('We believe that the future of education is not simply about delivering information.')).toBeVisible();
    await page.screenshot({ path: `${shots}/edu-web-039-about-desktop.png`, fullPage: true });
    expect(problems).toEqual([]);
  });

  test('makes no unverified organisational claims', async ({ page }) => {
    await open(page);
    const text = (await page.getByRole('main').innerText()).toLowerCase();
    for (const claim of ['founded in', 'established in', 'since 19', 'since 20', 'accredited', 'accreditation', 'award', 'certified by', 'partnered with', 'official partner', 'registration no', 'headquarter', 'guarantee', 'students worldwide have', '% of students', 'university of', 'lorem', 'placeholder', 'coming soon']) {
      expect(text, claim).not.toContain(claim);
    }
    expect(text).not.toMatch(/\b\d{1,3}(,\d{3})+\+?\s+(students|learners|tutors)/);
    expect(text).not.toMatch(/\b\d+k\+?\s+(students|learners)/);
  });

  test('every call to action goes to a page that exists', async ({ page, request }) => {
    await open(page);
    const main = page.getByRole('main');
    const expected: [string, string][] = [
      ['Explore Our Learning Platform', '/courses'], ['Connect With Us', '/contact'],
      ['Explore Learning', '/courses'], ['Become a Tutor', '/register'], ['Parent Learning Support', '/register'], ['Institutional Enquiries', '/contact'],
      ['Explore Courses', '/courses'], ['Contact Our Team', '/contact'],
    ];
    for (const [name, href] of expected) await expect(main.getByRole('link', { name, exact: true })).toHaveAttribute('href', href);
    const hrefs = [...new Set(await page.locator('a[href^="/"]').evaluateAll((as) => as.map((a) => a.getAttribute('href')!)))];
    for (const href of hrefs) expect((await request.get(href)).status(), href).toBeLessThan(400);
    await main.getByRole('link', { name: 'Institutional Enquiries' }).click();
    await expect(page).toHaveURL('/contact');
  });

  test('the illustrations render and are described, with no broken images', async ({ page }) => {
    await open(page);
    await scrollThrough(page);
    const images = page.getByRole('main').getByRole('img');
    expect(await images.count()).toBe(3);
    for (const img of await images.all()) {
      await expect(img).toHaveAttribute('aria-label', /^Illustration: .{20,}/);
      expect((await img.boundingBox())!.width).toBeGreaterThan(100);
    }
    expect(await page.locator('img').evaluateAll((els) => els.filter((e) => !(e as HTMLImageElement).complete || (e as HTMLImageElement).naturalWidth === 0).length)).toBe(0);
  });

  test('the learning journey can be explored with the mouse and the keyboard', async ({ page }) => {
    await open(page);
    const stage = (name: string) => page.getByRole('button', { name: new RegExp(`^Stage \\d ${name}`) });
    const detail = page.locator('#journey-detail');
    await stage('Understand').scrollIntoViewIfNeeded();
    await expect(stage('Understand')).toHaveAttribute('aria-pressed', 'true');
    await expect(detail).toContainText('Understand on the platform today');

    await stage('Apply').click();
    await expect(stage('Apply')).toHaveAttribute('aria-pressed', 'true');
    await expect(stage('Understand')).toHaveAttribute('aria-pressed', 'false');
    await expect(detail).toContainText('assignments and examinations');

    await stage('Grow').focus();
    await page.keyboard.press('Enter');
    await expect(stage('Grow')).toHaveAttribute('aria-pressed', 'true');
    await expect(detail).toContainText('with the child’s permission');
    await page.keyboard.press('Shift+Tab');
    await expect(stage('Apply')).toBeFocused();
    await page.keyboard.press('Space');
    await expect(stage('Apply')).toHaveAttribute('aria-pressed', 'true');
  });

  test('on a phone, the chosen stage explains itself right under the card', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await open(page);
    await expect(page.locator('#journey-detail')).toBeHidden();
    const apply = page.getByRole('listitem').filter({ has: page.getByRole('button', { name: /^Stage 3 Apply/ }) });
    await apply.getByRole('button').click();
    await expect(apply.getByText('On the platform today:')).toBeVisible();
    await expect(apply).toContainText('assignments and examinations');
    await expect(page.getByText('On the platform today:', { exact: true })).toHaveCount(1);
  });

  test('sections fade in on scroll, and appear at once for visitors who prefer reduced motion', async ({ page, browser }) => {
    await open(page);
    const vision = page.locator('[data-reveal]').filter({ has: page.getByRole('heading', { name: 'A World Where Quality Education Knows No Borders.' }) });
    await expect(vision).toHaveAttribute('data-reveal', 'hidden');
    await vision.scrollIntoViewIfNeeded();
    await expect(vision).toHaveAttribute('data-reveal', 'shown');
    await expect(vision).toHaveCSS('opacity', '1');

    const calm = await browser.newContext({ baseURL: 'http://localhost:3001', reducedMotion: 'reduce' });
    const still = await calm.newPage();
    await open(still);
    await expect(still.locator('[data-reveal]')).toHaveCount(0);
    for (const name of SECTIONS) {
      const heading = still.getByRole('heading', { level: 2, name });
      await expect(heading).toHaveCSS('opacity', '1');
    }
    await calm.close();
  });

  test('a keyboard user can reach every link and button, with a visible focus outline', async ({ page }) => {
    await open(page);
    const main = page.getByRole('main');
    const count = await main.locator('a, button').count();
    const seen = new Set<string>();
    await main.getByRole('link', { name: 'Explore Our Learning Platform' }).focus();
    for (let i = 0; i < count + 5 && seen.size < count; i++) {
      const info = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement;
        return { inMain: !!el.closest('main'), text: el.textContent?.trim().slice(0, 40) + (el.getAttribute('href') ?? ''), outline: getComputedStyle(el).outlineStyle };
      });
      if (info.inMain) {
        seen.add(info.text);
        expect(info.outline, info.text).not.toBe('none');
      }
      await page.keyboard.press('Tab');
    }
    expect(seen.size).toBe(count);
  });

  for (const [label, width] of [['mobile', 360], ['tablet', 768], ['desktop', 1280]] as const) {
    test(`reads well at ${width}px (${label}) without sideways scrolling, and the header and footer still work`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await open(page);
      await scrollThrough(page);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
      // No text is too small to read or pushed out of the page.
      const offenders = await page.getByRole('main').locator('h1, h2, h3, p, li, a, button').evaluateAll((els) =>
        els.filter((e) => {
          const r = e.getBoundingClientRect();
          return r.width > 0 && (r.left < -1 || r.right > document.documentElement.clientWidth + 1 || parseFloat(getComputedStyle(e).fontSize) < 12);
        }).map((e) => e.textContent?.slice(0, 40)));
      expect(offenders).toEqual([]);
      if (label === 'mobile') await page.screenshot({ path: `${shots}/edu-web-039-about-mobile.png`, fullPage: true });
      if (label === 'tablet') await page.screenshot({ path: `${shots}/edu-web-039-about-tablet.png`, fullPage: true });
      await expect(page.getByRole('navigation', { name: 'Legal' }).getByRole('link', { name: 'Terms of Service' })).toBeVisible();
      // The full navigation shows from 1024px; narrower screens use the menu.
      if (width < 1024) {
        await page.getByRole('button', { name: 'Open menu' }).click();
        await expect(page.getByRole('navigation', { name: 'Mobile' }).getByRole('link', { name: 'About' })).toHaveAttribute('aria-current', 'page');
        await page.getByRole('navigation', { name: 'Mobile' }).getByRole('link', { name: 'Contact' }).click();
      } else {
        await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'About' })).toHaveAttribute('aria-current', 'page');
        await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Contact' }).click();
      }
      await expect(page).toHaveURL('/contact');
    });
  }
});
