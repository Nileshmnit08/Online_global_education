# EDU-WEB-040: Homepage, social media, helpline and multilingual portal (audit and plan)

**Status:** this is the read-only audit only. As the brief requires, nothing was changed for EDU-WEB-040; implementation waits for the decisions in section 6.

## 1. Existing architecture

| Area | Finding |
|---|---|
| App | `apps/web`: Next.js 16 App Router, React 19, Tailwind 4, lucide-react 1.90, react-hook-form and zod 4, TanStack Query. 123 pages: public 16, student 41, tutor 43, parent 2, admin 17. 115 component files. |
| Homepage `/` | `src/app/(public)/page.tsx`. It has a hero ("A Global Online Education Platform", Get Started → `/register`, Explore Courses → `/courses`, three floating icon tiles), "Who it is for" (3 cards), "Featured courses" (live catalogue, 6 courses) and "How the platform works" (3 steps). The reference image's hero copy matches the current hero copy exactly. |
| Public header and footer | `src/app/(public)/layout.tsx`, one shared client layout. It has: <ul><li>Brand;</li><li>links: Home, Courses, Tutors, About, Contact (`aria-current` on the active one);</li><li>Log In and Register, or "My dashboard" when signed in;</li><li>a mobile menu;</li><li>footer: Courses, Tutors, About, Contact, Terms of Service, Privacy Policy.</li></ul> |
| Portal shell | `src/components/portal-shell.tsx`. Sidebar, mobile drawer, notifications and account menu for the student, tutor, parent and admin portals. All labels are hard-coded in English. |
| Brand | `Brand` in `components/ui.tsx` is a lucide GraduationCap icon plus the text "Global Online Education". There is no logo file: `apps/web/public` is empty. |
| Design tokens | `--color-navy-900/800/700`, a system font stack, and portal accents (student blue, tutor violet, parent green, admin amber). Buttons come from `buttonClass` (primary blue-600, outline). |
| WhatsApp | Added in EDU-WEB-038, not yet committed. `lib/whatsapp.ts` holds the number constant, the `wa.me` URL builder and preset messages. `components/contact.tsx` holds `WhatsAppLink` and `FloatingWhatsApp`, which currently appears on `/contact` only. |
| Social media | **No social media URLs exist anywhere in the repository**: code, configuration, docs and env examples were all searched. |
| Social icons | **lucide-react 1.x no longer ships brand logos**: Facebook, Instagram, LinkedIn and YouTube are absent. `Languages`, `Phone` and `Headset` are available. |
| i18n | **None.** There is no i18n library (no next-intl, i18next, react-intl or lingui), no dictionaries, and `<html lang="en">` is hard-coded in `app/layout.tsx`. Every string is an English literal in components. In `src/lib`, about 240 user-facing messages (validation and errors) are English literals. |
| Language preference | There is a `preferred_language varchar(16)` column on the student, tutor and parent profiles; students and tutors default to `'en'`. Users can already edit it as free text through the existing profile API (`lib/account.ts`), so it can be read and written **without any backend change**. |
| SEO | The root template is `%s · Global Online Education`. There is no structured data, no `metadataBase` and no `hreflang`. The homepage uses the default title. |
| Analytics | None. |

## 2. UI findings against the reference image

1. **The hero matches the current homepage**, with a richer right-hand side and a row of four feature points underneath. The reference's photograph of a student cannot be used: no licensed image exists. As the brief allows, I'll recreate it as a CSS and SVG composition: a globe, the floating "Learn / Connect / Grow / Achieve" cards, and the book, cap and community icons.
2. **Header (right side):** language selector, "Need Help? +91 93522 76227", Log In, Register. At 1024–1279 px this is too crowded alongside five nav links, so below `xl` the helpline shows as an icon button, and on mobile it moves into the menu.
3. **"Learning for Everyone":** four audience cards. The reference uses photographs; these become illustrated cards in the portal accent colours, as on the About page (EDU-WEB-039).
4. **"Why Global Online Education":** four benefits. Only what exists can be claimed. "Connect with expert tutors" and "qualified educators" are not verified, so the wording will be "approved tutors", which is verified because tutors are approved before teaching.
5. **Final call to action** banner, then a **five-column footer**: brand, Quick Links, Learning Ecosystem, Support (helpline and WhatsApp), Follow Us, and Language. Terms and Privacy are kept.
6. **"Featured courses" and "How the platform works" are not in the reference.** I propose keeping Featured courses (live data, between the audience cards and Why) and dropping the How-it-works steps, since the audience cards cover them.
7. **Floating WhatsApp button:** moved from the contact page into the public layout, so it appears on every public page once (not twice on `/contact`).

## 3. Social media plan

- Create `src/config/social.ts`, one central list: `{ platform, label, url: string | null }` for Facebook, Instagram, LinkedIn and YouTube. Every `url` starts as **`null`**, because none is verified.
- The UI renders a platform **only when its URL is set**. With all four null, the "Follow Us" column and the header icons are not rendered at all. There are no `#` links and no greyed-out fake icons.
- Icons are the official brand marks, drawn as inline SVG (the paths published by Simple Icons, CC0). This is needed because lucide no longer includes them. Links open in a new tab with `rel="noopener noreferrer"` and have labels such as "Global Online Education on LinkedIn (opens in a new tab)".
- **Your approved profile URLs are needed** to make any of them visible.

## 4. Helpline and WhatsApp plan

- Use the existing `lib/whatsapp.ts`, adding `TEL = 'tel:+919352276227'`, so the number stays defined in one place.
- **Header:** "Need Help? +91 93522 76227", which is a `tel:` link.
- **Home page:** a "Need Help? Talk to Our Team" block with "Call Helpline" (`tel:`) and "Chat on WhatsApp", using the brief's pre-filled message.
- **Footer:** the number as a call link, plus "Chat on WhatsApp".
- **Every public page:** the floating WhatsApp button.
- No hours, email or other numbers will be added. The wording says WhatsApp *opens with a message ready*; it never says a message was sent.

## 5. Localization plan

### Architecture (recommended: built in-house, no new dependency)
- **Dictionaries:** `src/i18n/` with `config.ts` (locales `en`, `hi`, `es`, `fr`, `de`, default `en`; `dir` per locale, ready for RTL), `messages/en.ts` (the source of keys), and `messages/{hi,es,fr,de}.ts`. TypeScript checks the other languages' keys against English (`DeepPartial<typeof en>`), so a missing key falls back to English, never to a raw key name.
- **Text features:** `I18nProvider` and `useT()` for client components; `getT()` for server components, reading the cookie. `{name}` interpolation; plurals via `Intl.PluralRules`; dates and numbers via `Intl` with the active locale.
- **Choosing the language:** manual choice → `oge-locale` cookie (one year). If there is no cookie, `Accept-Language` / `navigator.languages` decides, so a manual choice always wins. When signed in, the choice is also saved to the profile's existing `preferredLanguage` through the existing API, and read back on login.
- **Page language:** `<html lang dir>` is set from the locale on the server, so there is no flash and no hydration mismatch.
- **Validation:** schemas return message *keys*, which forms translate. This is how "localized validation" is done without duplicating schemas.
- **Fonts:** add `'Nirmala UI', 'Noto Sans Devanagari'` to the font stack, so Hindi renders with the Devanagari fonts shipped by Windows, Android and iOS. Nothing is downloaded.
- **URLs:** no `/hi/...` prefixes; the locale comes from the cookie. *Trade-off:* there are no separate URLs per language for search engines. URL locales would mean moving all 123 routes under `[locale]`; that can be done later if SEO per language matters.

**Why not next-intl?** It would be a new dependency and is designed around `[locale]` route segments, which would restructure every route. The app is mostly client components using one provider tree, and a roughly 100-line typed provider covers the requirements. If you prefer a library, next-intl is the one I'd pick; that's decision **D3**.

### Coverage by route (proposed phasing)

| Phase | Routes and areas | Size | Proposed |
|---|---|---|---|
| **1 (this sprint)** | Infrastructure; public header, footer, mobile menu and language selector; homepage; `/about`; `/contact` (including enquiry validation and hand-off text); `/courses` and `/tutors` interface labels (not course or tutor content); `/login`, `/register`, `/forgot-password`, `/reset-password`, `/verify-email`, including their validation and error messages; certificate verification page labels | about 25 components and 400–500 strings | ✅ |
| 2 | Student portal (41 pages) and the portal shell | about 45 components | next sprint |
| 3 | Tutor portal (43 pages) | about 40 components | later |
| 4 | Parent (2) and admin (17) portals | about 20 components | later |
| — | `/terms`, `/privacy`: shown in English, with a translated notice saying the English text is authoritative (no unreviewed legal translation) | — | Phase 1 |
| — | Courses, lessons, tutor bios, messages and other user content: **never machine-translated**; shown as written | — | — |
| — | API error messages from the server (English text): shown as received. Where the frontend knows an error code it can map it to a translated message, but full server-side localization would need API changes, which aren't authorized | — | documented gap |

After Phase 1 the selector works everywhere. Pages not yet translated keep their English text, and the reports and selector won't claim otherwise. The language choice persists across navigation and login on every route.

### Translation quality
I'll write the Hindi, Spanish, French and German text myself. It will be careful, but it is **not a professional or native-speaker review**. I recommend a native-speaker review of each language before public launch, and the I18N report will say so.

## 6. Decisions needed before implementation

| # | Decision | My recommendation |
|---|---|---|
| D1 | **Brand name.** This brief, the logo and the site say **"Global Online Education"**. EDU-WEB-038 (Contact) and 039 (About) were written to their briefs as **"Online Global Education"**. Which is correct? | Use "Global Online Education" everywhere, and update the Contact and About pages and the WhatsApp preset messages to match. |
| D2 | **Social media URLs.** None exists. Do you have the verified Facebook, Instagram, LinkedIn and YouTube URLs? | Supply them now; otherwise the social links stay hidden (configured, not rendered) until supplied. |
| D3 | **Localization library.** Typed in-house provider (no dependency, no route changes) or next-intl? | In-house. |
| D4 | **Scope of this sprint.** Phase 1 (public site and authentication) now, with portals in later sprints? | Yes: Phase 1 now. |
| D5 | **Saving the language choice to the user's profile** for signed-in users, using the existing `preferredLanguage` field and profile API (no backend change). | Yes. |
| D6 | **Homepage sections.** Keep "Featured courses" (live) and drop "How the platform works"? | Yes. |
