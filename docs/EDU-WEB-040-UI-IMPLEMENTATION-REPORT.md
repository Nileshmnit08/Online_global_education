# EDU-WEB-040 — UI Implementation Report

**Sprint:** Homepage redesign, social media, helpline and multilingual portal (Phase 1)
**Scope of this report:** the public header, homepage, footer, helpline, WhatsApp and social links. Languages are covered in `EDU-WEB-040-I18N-IMPLEMENTATION-REPORT.md`; tests are covered in `EDU-WEB-040-TEST-REPORT.md`.
**Status:** implemented locally and verified. **Not committed, pushed or deployed.**

## Decisions applied (from the audit, confirmed by the product owner)

| # | Decision | Applied as |
|---|---|---|
| D1 | The official brand is **Global Online Education** | Used across the homepage, header, footer, contact page, about page, WhatsApp presets and the enquiry greeting. The old order, "Online Global Education", no longer appears in any public page. It remains only in an internal calendar `PRODID` in the student portal (`src/lib/classes.ts`), which visitors never see, and in seeded certificate test data. |
| D2 | Social links are hidden until verified URLs are supplied | `src/config/social.ts` lists Facebook, Instagram, LinkedIn and YouTube, all with `url: null`. Nothing is rendered: no icons, no "Follow us" heading and no `#` links. |
| D3 | "Featured courses" is kept | Live courses from the catalogue (up to 6), with "View all" linking to `/courses`. |
| D4 | "How the platform works" is removed | Replaced by the mockup's "Why Global Online Education" section. |

## Header (`src/app/(public)/layout.tsx`)

- The header is sticky and up to `max-w-7xl` wide. It contains the brand, the main nav (Home, Courses, Tutors, About, Contact), the language picker, the helpline, and Log In / Register, or "My dashboard" when signed in.
- **Breakpoint change:** the full navigation now shows from **1024 px (`lg`)** instead of 768 px, because the header holds more items. Below 1024 px a menu button (`aria-expanded`, `aria-controls`) opens a mobile nav. That nav contains:
  - the links;
  - a helpline box with "Call Helpline" and "Chat on WhatsApp";
  - Log In and Register.
- **Helpline:** a `tel:+919352276227` link.
  - At 1280 px and wider it shows "Need Help?" and the number.
  - Between 1024 and 1279 px it shows a headset icon only. That button keeps the accessible name "Call our helpline on +91 93522 76227" and a tooltip.
- The language picker is visible at every width. It is a native `<select>` whose accessible name is **"Choose language"**.
  - This is not "Language", because the course catalogue's own "Language" filter can be on the same page; two controls with the same name would be ambiguous for screen-reader users. The full regression found this.
  - The footer's visible heading is still "Language". More details are in the i18n report.

## Homepage (`src/app/(public)/page.tsx`)

The page follows the mockup's order:

1. **Hero**
   - Badge "Learn • Teach • Grow • Globally".
   - H1 "A Global Online Education Platform", with a subtitle.
   - **Get Started** → `/register`; **Explore Courses** → `/courses`.
   - Four features: Global Access, Flexible Learning, Approved Tutors, Structured Progress.
   - Illustration: the connected globe from the About page; Learn, Grow, Connect and Achieve chips; and three floating tiles (book, cap and people).
     - The tiles float only when the visitor allows motion.
     - They are hidden below 640 px, where they crowded the chips.
     - The illustration has one accessible description; its decorative parts are `aria-hidden`.
2. **Learning for Everyone:** four cards.
   - Each card's call to action goes to a page that exists: Students → `/courses`, Tutors → `/register`, Parents → `/register`, Institutions → `/contact`.
   - The cards carry ids (`#students`, `#tutors`, `#parents`, `#institutions`) and `scroll-mt-24`, so the footer's "Learning ecosystem" links land below the sticky header.
3. **Featured courses:** the live catalogue, with an empty state when nothing is published.
4. **Why Global Online Education:** four items.
   - Each item states only what the platform does today: approved tutors, structured modules and lessons, and assignments, examinations and progress "where a course includes them".
5. **Need Help? Talk to Our Team**
   - "Call Helpline" (`tel:`) and "Chat on WhatsApp" (`wa.me/919352276227` with a pre-filled message).
   - It carries the note: "WhatsApp opens with a message ready for you to send. Nothing is sent until you press Send."
   - Layout: icon, text and buttons sit in one row from 1024 px. From 640 px the buttons move below the text. (When the row started at 768 px, the text was squeezed into a narrow column; I found this in the tablet screenshot and fixed it.)
6. **Final banner:** "Your Learning Journey Starts Here.", with Explore Courses and Get Started.

**Metadata**
- Title: "Global Online Education | Learn, Teach and Grow Without Borders".
- Description: the text from the brief.
- Open Graph title, description and locale.

**Removed:** the old "Who it is for" and "How the platform works" sections, and the old hero.

## Footer

The footer has five columns, and the last two stack on small screens:

- **Brand:** the brand, the tagline and social links. The social links render nothing until URLs are configured.
- **Quick links:** a nav labelled "Footer" with Home, Courses, Tutors, About and Contact.
- **Learning ecosystem:** Students, Tutors, Parents and Institutions, linking to the homepage cards.
- **Support:** the helpline number (`tel:`) and "Chat on WhatsApp".
- **Language:** a second language picker.
- **Legal bar:** a nav labelled "Legal" with Terms of Service and Privacy Policy. These links moved out of the "Footer" nav, and the existing specs were updated to match.

## WhatsApp and helpline

- A single number is used everywhere: `+91 93522 76227`, with `tel:+919352276227` and `https://wa.me/919352276227`.
- No new numbers, email addresses or business hours were added.
- The floating WhatsApp button now lives in the public layout, so it appears on every public page. It was removed from the contact page so it doesn't appear twice.
- No text claims that a message is sent or delivered automatically; the homepage and contact page both say the visitor sends it. A test checks the page text for such claims.

## Social media (`src/config/social.ts`, `src/components/social.tsx`)

- **Configuration:** one entry per platform, all with `url: null`.
- **`publishedSocialLinks()`** shows a platform only when:
  - its URL uses `https`;
  - the host is the platform's own domain;
  - the URL has a path.
  This rejects `#`, `http:`, `javascript:` and look-alike domains, and is unit-tested.
- **Icons:** inline Simple Icons SVG paths (CC0), with no new dependency.
- **To publish an account:** set its `url`. The footer then shows the icon with the label "Global Online Education on LinkedIn (opens in a new tab)", `target="_blank"` and `rel="noopener noreferrer me"`.
- The Instagram icon path should be checked visually once a URL is configured, because none renders today.

## Accessibility and responsiveness

- **Structure:** one H1 per page, and sections labelled by their headings.
- **Touch targets:** at least 44 px for every control in the header, menu and footer.
- **Focus:** a visible focus outline, and the language picker can be reached and used with Tab and the arrow keys.
- **Motion:** with `prefers-reduced-motion`, nothing on the homepage animates (tested).
- **Overflow:** no sideways scrolling at 375, 768, 1024 and 1440 px, in English and in German (the longest language).
- **Right-to-left:** the layout is ready for RTL languages; it uses logical properties (`ps-`, `start-`, `text-start`) and arrows get `rtl:rotate-180`.

## Other files touched for the UI

- `src/app/globals.css`:
  - adds the `float` animation;
  - adds the Devanagari fonts `Nirmala UI` and `Noto Sans Devanagari` to the font stack.
- `src/components/catalogue.tsx`: course titles in `CourseGrid` now link to `/courses/{id}`, so the homepage's featured cards are clickable.
- Contact and About pages: brand updated, floating button moved to the layout, and the texts moved into the dictionaries.

## Known limitations

- The featured-courses grid was verified with an empty catalogue in the browser tests (the API is stubbed). With real courses it uses the same component as `/courses`.
- Social links cannot be shown until verified URLs are provided.
- The mockup's photographs and people illustrations were not available, so the hero uses the project's own globe illustration and icons.

## Screenshots (`docs/frontend/screenshots/`)

In the full-page screenshots, the sticky header and the floating WhatsApp button can appear part-way down the page, over the content. This is how a full-page screenshot draws fixed and sticky elements; in the browser they stay at the top and bottom of the screen.

| Screenshot | Shows |
|---|---|
| `edu-web-040-home-desktop.png` | Homepage at 1440 px |
| `edu-web-040-home-laptop.png` | Homepage at 1024 px |
| `edu-web-040-home-tablet.png` | Homepage at 768 px |
| `edu-web-040-home-mobile.png` | Homepage at 375 px |
| `edu-web-040-menu-mobile.png` | Mobile menu with the helpline |
| `edu-web-040-home-hi-desktop.png` | Homepage in Hindi |
| `edu-web-040-home-de-mobile.png` | Homepage in German at 375 px |
| `edu-web-040-menu-de-mobile.png` | German mobile menu |
