# EDU-WEB-038: Contact page, test report

**Environment.**
- Machine: local Windows 11.
- App: production build of `apps/web` (`npm run build`), served on port 3001.
- Browser: Playwright on Microsoft Edge.
- API: all calls are mocked. The visitor is logged out (the session refresh returns 401).
- wa.me: intercepted in the browser tests, so no request reached WhatsApp.

## Results

| Check | Result |
|---|---|
| `npx tsc --noEmit` | Clean |
| `npm run build` | Succeeded |
| `vitest tests/whatsapp.test.ts` | 9 / 9 passed |
| Full vitest suite | 354 passed, 2 skipped (already skipped before), 0 failed, across 30 files |
| `e2e/contact.spec.ts` | 14 / 14 passed, and 42 / 42 with `--repeat-each=3` (stable) |
| Full Playwright suite | **551 passed, 179 skipped, 0 failed**. The skipped tests are the database-seeded specs, which need a throwaway database that wasn't set up for this sprint. |
| ESLint | Not run: `apps/web` has no ESLint config. |

The screenshot folder was backed up before the full run and restored afterwards. Two new screenshots were kept: `docs/frontend/screenshots/edu-web-038-contact-desktop.png` and `docs/frontend/screenshots/edu-web-038-contact-mobile.png`.

## Brief's test list → evidence

| # | Requirement | Covered by | Result |
|---|---|---|---|
| 1 | The page loads, with the right title, description and a single H1 | e2e "replaces the placeholder…" | Pass |
| 2 | All sections render, and the placeholder is gone | same | Pass |
| 3 | Required fields are refused with inline errors, and focus moves to the first error | e2e "refuses an incomplete enquiry…" and unit tests | Pass |
| 4 | Data is kept when validation fails | same | Pass |
| 5 | Optional fields can be left empty and are left out of the message | e2e "leaving the optional details empty…" and unit test | Pass |
| 6 | Invalid email and mobile are refused | e2e and unit tests | Pass |
| 7 | Category must be valid | unit test | Pass |
| 8 | The URL uses only the official number | unit test, and e2e checks every `wa.me` link on the page | Pass |
| 9 | Exact message format | unit test, and e2e full-text comparison | Pass |
| 10 | Special characters (`& # ? % " < >`) and multi-line text are encoded and survive decoding | unit test and e2e | Pass |
| 11 | Line-break and invisible-character cleaning | unit test | Pass |
| 12 | Desktop hand-off: opens in a new tab with `noopener` | e2e: popup URL and `window.open` arguments | Pass |
| 13 | Mobile hand-off (390 px, touch, Android user agent) | e2e: tapping a card opens wa.me with the course message | Pass |
| 14 | No "sent successfully" wording; the visitor is told to press Send | e2e looks for the "has not been sent yet" text and confirms no success wording exists | Pass |
| 15 | Fallback: the number is shown, and the copy button copies the whole message | e2e clipboard read-back | Pass |
| 16 | Fallback when the clipboard is blocked: the message is shown for manual copy | e2e | Pass |
| 17 | FAQ opens and closes with mouse and keyboard; `aria-expanded` and `hidden` are correct; 6 questions | e2e | Pass |
| 18 | Floating button stays visible while scrolling and has the correct link and target | e2e | Pass |
| 19 | No console errors or page errors | e2e (see note 2) | Pass |
| 20 | No broken internal links (every `/…` link returns a status below 400) | e2e | Pass |
| 21 | No sideways scrolling at 360, 768 and 1280 px | e2e, and the existing responsive test in `mocked.spec.ts` | Pass |
| 22 | Header, mobile menu and footer still work; Contact is marked as the current page | e2e | Pass |
| 23 | Regression | full vitest and Playwright suites | Pass |

## Notes
1. **Clipboard line breaks on Windows.** The Windows clipboard stores line breaks as CRLF, so the copied text reads back with `\r\n`. The copy test compares after normalising line breaks; the text is otherwise identical. WhatsApp accepts both forms.
2. **Excluded console message.** The console check ignores one message only: the browser's own report of the logged-out session check's 401 response. Every logged-out visitor to every public page gets this. Any other console error fails the test.

## What was NOT tested
- **Delivery of a WhatsApp message was not tested.** The tests prove that the correct `wa.me` URL is built and opened, with the right number and text. They do not prove that WhatsApp opened on a real device or that a message reached +91 93522 76227. A website cannot observe that.
- **No live request to wa.me.** The browser tests intercepted it, and no manual check against WhatsApp's servers was made.
- **No real-device test.** No test was run on a physical phone with WhatsApp installed, or with WhatsApp Web signed in.

**Recommended manual check before release:**
1. On an Android phone and an iPhone with WhatsApp installed, tap each button and submit the form once.
2. Confirm that a chat with +91 93522 76227 opens with the message filled in.
3. On desktop, repeat with WhatsApp Web.
