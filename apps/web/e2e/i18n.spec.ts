import { expect, test, type Page } from '@playwright/test';

// EDU-WEB-040, Phase 1 languages: the public site and the login, registration and password pages.
// The pages are the real Next.js routes rendered by the server; only the backend API is stubbed (logged out).
const shots = '../../docs/frontend/screenshots';
const COOKIE = 'goe-locale';

async function open(page: Page, path = '/') {
  const problems: string[] = [];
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

const headerSelect = (page: Page, name = 'Choose language') => page.getByRole('banner').getByRole('combobox', { name });
async function pickLanguage(scope: ReturnType<Page['getByRole']>, code: string, searchText: string, triggerName?: string) {
  const trigger = triggerName ? scope.getByRole('combobox', { name: triggerName }) : scope.getByRole('combobox');
  await trigger.click();
  await scope.getByRole('searchbox').fill(searchText);
  await scope.locator(`[role="option"][data-locale="${code}"]`).first().click();
}
const cookieOf = async (page: Page) => (await page.context().cookies()).find((c) => c.name === COOKIE)?.value;
/** Any dictionary key or placeholder left in the visible text would look like "home.title" or "{count}". */
const rawKeys = (page: Page) =>
  page.locator('body').innerText().then((text) => text.match(/\b(?:common|nav|home|about|contact|auth|catalogue|tutors|validation|support|footer|meta|language)\.[a-z][\w.]+|\{\w+\}/g) ?? []);

test.describe('language selection', () => {
  test('offers every language by its own name, labelled for screen readers', async ({ page }) => {
    await open(page);
    const select = headerSelect(page);
    await expect(select).toHaveText(/English/);
    await select.click();
    await expect(page.getByRole('banner').locator('[role="option"][data-locale="hi"]')).toBeVisible();
    expect(await cookieOf(page)).toBeUndefined();
  });

  test('switching to Hindi changes the page, <html lang>, and is remembered after a refresh and on other pages', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const problems = await open(page);
    await pickLanguage(page.getByRole('banner'), 'hi', 'Hindi', 'Choose language');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('एक वैश्विक ऑनलाइन शिक्षा प्लेटफ़ॉर्म');
    await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
    await expect(page).toHaveTitle('Global Online Education | बिना सीमाओं के सीखें, पढ़ाएँ और आगे बढ़ें');
    await expect(page.getByRole('banner').getByRole('link', { name: 'रजिस्टर करें' })).toHaveAttribute('href', '/register');
    await expect(page.getByRole('banner').getByText('मदद चाहिए?')).toBeVisible();
    expect(await cookieOf(page)).toBe('hi');
    await expect(headerSelect(page, 'भाषा चुनें')).toHaveText(/हिन्दी/);
    // The same address: the language is not in the URL.
    await expect(page).toHaveURL('/');
    expect(await rawKeys(page)).toEqual([]);
    await page.mouse.wheel(0, 6000);
    // Back to the top, so the sticky header is drawn where it belongs in a full-page picture.
    await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
    await page.screenshot({ path: `${shots}/edu-web-040-home-hi-desktop.png`, fullPage: true });

    await page.reload();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('एक वैश्विक ऑनलाइन शिक्षा प्लेटफ़ॉर्म');
    await expect(page.locator('html')).toHaveAttribute('lang', 'hi');

    await page.getByRole('navigation', { name: 'मुख्य' }).getByRole('link', { name: 'हमारे बारे में' }).click();
    await expect(page).toHaveURL('/about');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('बिना सीमाओं की शिक्षा।');
    await page.getByRole('navigation', { name: 'मुख्य' }).getByRole('link', { name: 'संपर्क' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('हम आपको सीखने और आगे बढ़ने में मदद के लिए यहाँ हैं।');
    await page.getByRole('navigation', { name: 'मुख्य' }).getByRole('link', { name: 'कोर्स' }).click();
    await expect(page).toHaveURL('/courses');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('कोर्स');
    await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
    expect(await rawKeys(page)).toEqual([]);

    // And back to English.
    await pickLanguage(page.getByRole('banner'), 'en', 'English', 'भाषा चुनें');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Courses');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    expect(await cookieOf(page)).toBe('en');
    expect(problems).toEqual([]);
  });

  test('Hindi is drawn with real Devanagari glyphs, not boxes', async ({ page }) => {
    await open(page);
    await pickLanguage(page.getByRole('banner'), 'hi', 'Hindi', 'Choose language');
    const h1 = page.getByRole('heading', { level: 1 });
    await expect(h1).toHaveText('एक वैश्विक ऑनलाइन शिक्षा प्लेटफ़ॉर्म');
    // A font that has Devanagari is available and in the stack, so the text is measured as real glyphs.
    expect(await page.evaluate(() => document.fonts.check('16px "Nirmala UI"') || document.fonts.check('16px "Noto Sans Devanagari"'))).toBe(true);
    expect(await h1.evaluate((e) => getComputedStyle(e).fontFamily)).toMatch(/Nirmala UI|Noto Sans Devanagari/);
    const box = await h1.boundingBox();
    expect(box!.width).toBeGreaterThan(200);
  });

  test('Spanish, French and German each translate the page', async ({ page }) => {
    await open(page);
    for (const [code, search, h1, cta] of [
      ['es', 'Spanish', 'Una plataforma global de educación en línea', 'Explorar cursos'],
      ['fr', 'French', 'Une plateforme mondiale d’éducation en ligne', 'Découvrir les cours'],
      ['de', 'German', 'Eine globale Plattform für Online-Bildung', 'Kurse entdecken'],
    ] as const) {
      await pickLanguage(page.getByRole('banner'), code, search);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(h1);
      await expect(page.locator('html')).toHaveAttribute('lang', code);
      await expect(page.getByRole('main').getByRole('link', { name: cta }).first()).toHaveAttribute('href', '/courses');
      expect(await rawKeys(page)).toEqual([]);
    }
  });

  test('the language can be chosen with the keyboard alone', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page);
    // The picker is reached with Tab from the top of the page.
    let reached = false;
    for (let i = 0; i < 15 && !reached; i++) {
      await page.keyboard.press('Tab');
      reached = await page.evaluate(() => document.activeElement?.getAttribute('role') === 'combobox');
    }
    expect(reached).toBe(true);
    await expect(headerSelect(page)).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('banner').getByRole('searchbox')).toBeFocused();
    await page.keyboard.type('Hindi');
    await page.keyboard.press('Enter');
    await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('एक वैश्विक ऑनलाइन शिक्षा प्लेटफ़ॉर्म');
    await expect(headerSelect(page, 'भाषा चुनें')).toBeFocused();
  });

  test('the footer picker and the mobile header picker both work', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await open(page);
    await expect(headerSelect(page)).toBeVisible();
    await pickLanguage(page.getByRole('contentinfo'), 'fr', 'French', 'Choose language');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Une plateforme mondiale d’éducation en ligne');
    await expect(headerSelect(page, 'Choisir la langue')).toHaveText(/Français/i);
    await pickLanguage(page.getByRole('banner'), 'de', 'German', 'Choisir la langue');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Eine globale Plattform für Online-Bildung');
    await page.getByRole('button', { name: 'Menü öffnen' }).click();
    await expect(page.getByRole('navigation', { name: 'Mobil' }).getByRole('link', { name: 'Rufen Sie unsere Hotline unter +91 93522 76227 an' })).toHaveAttribute('href', 'tel:+919352276227');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `${shots}/edu-web-040-menu-de-mobile.png` });
  });
});

test.describe('first visit: the browser’s language', () => {
  test.describe('Hindi browser', () => {
    test.use({ locale: 'hi-IN' });

    test('is shown Hindi, and a manual choice of English then wins', async ({ page }) => {
      await open(page);
      await expect(page.locator('html')).toHaveAttribute('lang', /^hi(-IN)?$/);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('एक वैश्विक ऑनलाइन शिक्षा प्लेटफ़ॉर्म');
      // Detection is not stored: only a choice is.
      expect(await cookieOf(page)).toBeUndefined();
      await pickLanguage(page.getByRole('banner'), 'en', 'English', 'भाषा चुनें');
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('A Global Online Education Platform');
      await page.reload();
      await expect(page.locator('html')).toHaveAttribute('lang', 'en');
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('A Global Online Education Platform');
    });
  });

  test.describe('German (Austria) browser', () => {
    test.use({ locale: 'de-AT' });
    test('is matched to German', async ({ page }) => {
      await open(page, '/contact');
      await expect(page.locator('html')).toHaveAttribute('lang', /^de(-AT)?$/);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Wir helfen Ihnen beim Lernen und Wachsen.');
    });
  });

  test.describe('Japanese browser', () => {
    test.use({ locale: 'ja-JP' });
    test('uses Japanese interface where translated and falls back to English', async ({ page }) => {
      await open(page);
      await expect(page.locator('html')).toHaveAttribute('lang', 'ja');
      await expect(page.getByRole('banner').getByRole('link', { name: 'コース' })).toBeVisible();
      expect(await rawKeys(page)).toEqual([]);
    });
  });

  test('an unknown language in the cookie falls back to English', async ({ page, context, baseURL }) => {
    await context.addCookies([{ name: COOKIE, value: 'xx', url: baseURL! }]);
    await open(page);
    await expect(page.locator('html')).toHaveAttribute('lang', /^en(-US)?$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('A Global Online Education Platform');
  });
});

test.describe('forms in the visitor’s language', () => {
  test.use({ locale: 'hi-IN' });

  test('login shows its labels and validation messages in Hindi', async ({ page }) => {
    await open(page, '/login');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('फिर से स्वागत है');
    await page.getByRole('button', { name: 'लॉग इन', exact: true }).click();
    await expect(page.getByText('अपना ईमेल या मोबाइल नंबर दर्ज करें')).toBeVisible();
    await expect(page.getByText('अपना पासवर्ड दर्ज करें')).toBeVisible();
    await expect(page.getByLabel('ईमेल या मोबाइल')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByRole('button', { name: 'पासवर्ड दिखाएँ' })).toBeVisible();
    expect(await rawKeys(page)).toEqual([]);
  });

  test('registration shows its validation messages in Hindi', async ({ page }) => {
    await open(page, '/register');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('अपना खाता बनाएँ');
    await page.getByLabel('ईमेल', { exact: true }).fill('not-an-email');
    await page.getByLabel('पासवर्ड', { exact: true }).fill('short');
    await page.getByRole('button', { name: /के रूप में रजिस्टर करें/ }).click();
    await expect(page.getByText('अपना पूरा नाम दर्ज करें')).toBeVisible();
    await expect(page.getByText('मान्य ईमेल पता दर्ज करें')).toBeVisible();
    await expect(page.getByText('कम से कम 8 अक्षरों का उपयोग करें')).toBeVisible();
    await expect(page.getByText('आगे बढ़ने के लिए शर्तें और गोपनीयता नीति स्वीकार करें')).toBeVisible();
    expect(await rawKeys(page)).toEqual([]);
  });

  test('the contact form validates in Hindi and writes the WhatsApp message in Hindi', async ({ page }) => {
    // Records what the form asks the browser to open, instead of opening it: nothing leaves the machine.
    await page.context().route('https://wa.me/**', (route) => route.fulfill({ contentType: 'text/html', body: '<title>WhatsApp stand-in</title>' }));
    await page.addInitScript(() => {
      (window as unknown as { opened: unknown[] }).opened = [];
      window.open = (...args: unknown[]) => {
        (window as unknown as { opened: unknown[] }).opened.push(args);
        return null;
      };
    });
    await open(page, '/contact');
    const form = page.getByRole('form', { name: 'पूछताछ फ़ॉर्म' });
    await form.getByRole('button', { name: 'WhatsApp से पूछताछ भेजें' }).click();
    await expect(form.getByText('चुनें कि आपकी पूछताछ किस बारे में है')).toBeVisible();
    await form.getByLabel('पूरा नाम *').fill('Asha Rao');
    await form.getByLabel('पूछताछ की श्रेणी *').selectOption({ label: 'कोर्स संबंधी पूछताछ' });
    await form.getByLabel('विषय *').fill('गणित');
    await form.getByLabel('संदेश *').fill('कौन-सा कोर्स सही है?');
    await form.getByRole('button', { name: 'WhatsApp से पूछताछ भेजें' }).click();
    const [[href]] = await page.evaluate(() => (window as unknown as { opened: [string][] }).opened);
    const url = new URL(href);
    expect(url.origin + url.pathname).toBe('https://wa.me/919352276227');
    const text = url.searchParams.get('text') ?? '';
    expect(text).toContain('नमस्ते Global Online Education टीम,');
    expect(text).toContain('श्रेणी: कोर्स संबंधी पूछताछ');
    await expect(page.getByRole('heading', { name: 'आपका संदेश WhatsApp में तैयार है' })).toBeVisible();
  });

  test('the forgot-password page is in Hindi', async ({ page }) => {
    await open(page, '/forgot-password');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('पासवर्ड भूल गए');
    await expect(page.getByLabel('ईमेल पता या मोबाइल नंबर')).toBeVisible();
  });

  test('legal pages stay in English as the authoritative text, and say so', async ({ page }) => {
    await open(page, '/terms');
    await expect(page.getByText('यह पृष्ठ केवल अंग्रेज़ी में उपलब्ध है। अंग्रेज़ी पाठ ही आधिकारिक संस्करण है।')).toBeVisible();
  });
});

test.describe('long German text', () => {
  test.use({ locale: 'de-DE' });

  for (const width of [375, 768, 1024, 1440]) {
    test(`fits ${width}px on every Phase 1 page`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      const problems = await open(page);
      for (const path of ['/', '/about', '/contact', '/courses', '/tutors', '/login', '/register', '/forgot-password', '/terms']) {
        await page.goto(path);
        await expect(page.locator('html')).toHaveAttribute('lang', /^de(-DE)?$/);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), { message: path }).toBeLessThanOrEqual(0);
        const offenders = await page.locator('header, main, footer').locator('h1, h2, h3, p, li, a, button, label').evaluateAll((els) =>
          els.filter((e) => {
            const r = e.getBoundingClientRect();
            return r.width > 0 && (r.left < -1 || r.right > document.documentElement.clientWidth + 1);
          }).map((e) => e.textContent?.slice(0, 40)));
        expect(offenders, path).toEqual([]);
        expect(await rawKeys(page), path).toEqual([]);
      }
      if (width === 375) {
        await page.goto('/');
        await page.mouse.wheel(0, 6000);
        // Back to the top, so the sticky header is drawn where it belongs in a full-page picture.
        await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
        await page.screenshot({ path: `${shots}/edu-web-040-home-de-mobile.png`, fullPage: true });
      }
      expect(problems).toEqual([]);
    });
  }
});

test.describe('RTL and fallback switching (EDU-I18N-002)', () => {
  test('switches to Arabic with RTL layout and restores LTR on English', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await open(page);
    await pickLanguage(page.getByRole('banner'), 'ar', 'Arabic', 'Choose language');
    await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.getByRole('banner').getByRole('link', { name: 'الدورات' })).toBeVisible();
    expect(await rawKeys(page)).toEqual([]);

    await pickLanguage(page.getByRole('banner'), 'en', 'English', 'اختر اللغة');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
    await expect(page.getByRole('banner').getByRole('link', { name: 'Courses' })).toBeVisible();
  });

  test('falls back cleanly to English for catalogue-listed languages without a UI dictionary', async ({ page }) => {
    await open(page);
    await pickLanguage(page.getByRole('banner'), 'sw', 'Swahili', 'Choose language');
    await expect(page.locator('html')).toHaveAttribute('lang', 'sw');
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
    await expect(page.getByRole('banner').getByRole('link', { name: 'Courses' })).toBeVisible();
    expect(await rawKeys(page)).toEqual([]);
  });
});

test.describe('portal-wide live language switching (EDU-I18N-002)', () => {
  for (const [portal, role, path, enTitle, hiTitle, arTitle] of [
    ['student', 'STUDENT', '/student/live-classes', 'Live Classes', 'लाइव कक्षाएँ', 'الفصول المباشرة'],
    ['tutor', 'TUTOR', '/tutor/live-classes', 'Live Classes', 'लाइव कक्षाएँ', 'الفصول المباشرة'],
    ['parent', 'PARENT', '/parent/dashboard', 'Parent Dashboard', 'अभिभावक डैशबोर्ड', 'لوحة تحكم ولي الأمر'],
    ['admin', 'SUPER_ADMIN', '/admin/live-classes', 'Live Classes', 'लाइव कक्षाएँ', 'الفصول المباشرة'],
  ] as const) {
    test(`${portal} portal switches immediately across English, Hindi, Arabic RTL, and back`, async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 900 });
      await page.addInitScript(() => localStorage.setItem('edu.session', '1'));
      await page.route('**/api/v1/**', (route) => {
        const url = route.request().url();
        if (url.includes('/identity/refresh')) {
          return route.fulfill({
            json: {
              data: {
                accessToken: 'test-token',
                user: { id: 'u1', email: `${portal}@example.com`, roles: [role], fullName: 'Test User' },
              },
              meta: {},
              error: null,
            },
          });
        }
        if (url.includes('/users/me/profile')) {
          return route.fulfill({ json: { data: { profile: { preferredLanguage: null } }, meta: {}, error: null } });
        }
        return route.fulfill({ json: { data: { items: [], unreadCount: 0, children: [] }, meta: {}, error: null } });
      });

      await page.goto(path);
      const header = page.getByRole('banner');
      await expect(header.getByRole('heading', { level: 1 })).toHaveText(enTitle);

      await pickLanguage(header, 'hi', 'Hindi', 'Choose language');
      await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
      await expect(header.getByRole('heading', { level: 1 })).toHaveText(hiTitle);

      await pickLanguage(header, 'ar', 'Arabic', 'भाषा चुनें');
      await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
      await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
      await expect(header.getByRole('heading', { level: 1 })).toHaveText(arTitle);

      await pickLanguage(header, 'en', 'English', 'اختر اللغة');
      await expect(page.locator('html')).toHaveAttribute('lang', 'en');
      await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
      await expect(header.getByRole('heading', { level: 1 })).toHaveText(enTitle);
    });
  }
});
