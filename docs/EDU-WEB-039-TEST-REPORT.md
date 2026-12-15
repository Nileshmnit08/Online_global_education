# EDU-WEB-039: About page, test report

**Environment.**
- Machine: local Windows 11.
- App: production build of `apps/web` (`npm run build`), served on port 3001.
- Browser: Playwright on Microsoft Edge.
- API: mocked. The visitor is logged out (the session refresh returns 401).

## Results

| Check | Result |
|---|---|
| `npx tsc --noEmit` | Clean |
| `npm run build` | Succeeded (`/about` builds as a static page) |
| `e2e/about.spec.ts` | 11 / 11 passed, and 22 / 22 when run twice together with the contact spec (50 / 50 runs in total) |
| Full vitest | 354 passed, 2 skipped (already skipped before), 0 failed |
| Full Playwright suite | **562 passed, 179 skipped, 0 failed**. The skipped tests are the database-seeded specs, which need a throwaway database that wasn't set up for this sprint. |

Screenshots were backed up before the full run and restored afterwards. Three new screenshots were kept: `docs/frontend/screenshots/edu-web-039-about-desktop.png`, `edu-web-039-about-tablet.png` and `edu-web-039-about-mobile.png`.

## Brief's test list → evidence

| # | Requirement | Covered by | Result |
|---|---|---|---|
| 1 | About page loads, with the right title, description, Open Graph title and one H1 | "replaces the placeholder…" | Pass |
| 2 | Placeholder completely removed (no "Placeholder" / "have not been supplied") | same | Pass |
| 3 | All story sections display (the 8 H2s, 6 named H3s, founding line, core philosophy) | same | Pass |
| 4–6 | Readable at 1280 / 768 / 360 px: no text outside the page and no text under 12 px | "reads well at {width}px…" ×3 | Pass |
| 7 | Calls to action go to existing routes (exact `href` for all 8), and every internal link returns a status below 400 | "every call to action goes to a page that exists" | Pass |
| 8 | No invented organisation details: no founding year, accreditation, award, partnership, registration, headquarters, guarantee, university, student counts or placeholders | "makes no unverified organisational claims" | Pass |
| 9 | No broken images; the 3 illustrations render and are described | "the illustrations render…" | Pass |
| 10 | No sideways scrolling at 360 / 768 / 1280 px | responsive tests | Pass |
| 11 | Scroll reveal works, and visitors who prefer reduced motion see everything at once | "sections fade in on scroll…" (the reduced-motion context has no hidden sections) | Pass |
| 12 | Keyboard: every link and button in the page body is reached with Tab and shows a focus outline; the journey stages work with Enter and Space | keyboard test and journey test | Pass |
| 13 | Header and footer still work: About is marked current; Main or Mobile nav goes to Contact; footer links are visible | responsive tests | Pass |
| 14 | No hydration or console errors (only the logged-out session check's 401 is excluded) | first test | Pass |
| 15 | Existing frontend tests pass | full vitest and Playwright | Pass |
| 16 | Production build passes | `npm run build` | Pass |
| — | The learning journey on a phone: the explanation appears under the chosen card | "on a phone, the chosen stage…" | Pass |

## Limitations of testing
- **Mocked API.** The page itself makes no API calls. Only the shared session check was mocked.
- **No tests on physical devices or assistive technology.** Accessibility was checked with Playwright: roles, names, focus outlines and reduced motion.
- **Superseded by EDU-WEB-040.** The brand name on this page will change from "Online Global Education" to "Global Online Education" (the user's decision of 2026-12-15), and its text will move into the translation dictionaries. Those changes are tested and reported there.
