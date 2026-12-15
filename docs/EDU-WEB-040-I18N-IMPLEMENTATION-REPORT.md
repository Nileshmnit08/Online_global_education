# EDU-WEB-040 — Multilingual (i18n) Implementation Report, Phase 1

**Status:** implemented locally and verified. **Not committed, pushed or deployed.**
**Approach (approved):** an in-house solution with typed dictionaries and a React provider. There is **no new dependency** and **no change to URLs**: the language is not part of the address.
**What Phase 1 covers:** the public website and the login, registration and password pages, including their validation messages. The student, tutor, parent and admin portals are **not** translated yet; see "Coverage" below. The site must not be described as fully multilingual.

## Languages

| Code | Shown as | Status |
|---|---|---|
| `en` | English | Default and source language; always complete |
| `hi` | हिन्दी | Complete for Phase 1; Devanagari script |
| `es` | Español | Complete for Phase 1 |
| `fr` | Français | Complete for Phase 1 |
| `de` | Deutsch | Complete for Phase 1 |

- Languages are named in their own language, never by a flag.
- Every `<option>` carries its own `lang` attribute, so screen readers pronounce it correctly.

**All four translations are drafts.** I wrote them myself; no professional translator or native speaker has reviewed them. **A native-speaker review is recommended before public launch**, especially for Hindi. The brand name "Global Online Education" is deliberately not translated.

## How the language is chosen

1. **A manual choice wins.**
   - Choosing a language in the header or footer picker sets the cookie `goe-locale`, valid for one year, `SameSite=Lax`, on path `/`.
   - The page is then re-rendered on the server in the new language.
2. **On a first visit there is no cookie.** The server reads the browser's `Accept-Language`, honouring q-weights, and matches a regional tag to its language: `hi-IN` → Hindi, `de-AT` → German. A detected language is **not stored**, so the browser's preference never overrides a later manual choice.
3. **Fallback is English:**
   - for an unsupported browser language, such as Japanese;
   - for an unknown cookie value;
   - for any message missing from a translation.
   No raw key is ever shown; a missing English key would show nothing, and the type checker prevents that.
4. **Signed-in users (`LocaleSync`):**
   - If they choose a language, it is saved to their profile's existing `preferredLanguage` field through the existing `PUT /users/me/profile` endpoint. There is no backend change.
   - If they have not chosen one on this device, a supported `preferredLanguage` from their profile is applied.
   - This path is type-checked, but the browser tests cover only logged-out visitors. It still needs a check with a real account on a throwaway database (see the test report).

**`<html lang>` and `dir`**
- The server sets both from the language on every page.
- After a switch on the client, the provider updates them as well.
- `dir` is `rtl` for Arabic, Hebrew, Persian, Urdu and similar languages, so the layout is **ready for RTL**. No RTL language is offered yet, so the layout has not been audited in RTL.

**Fonts:** the font stack adds `Nirmala UI` (Windows) and `Noto Sans Devanagari` / `Noto Sans` (Android and Linux), so Hindi renders with real glyphs. No web font is downloaded.

## Architecture

| File | Purpose |
|---|---|
| `src/i18n/config.ts` | Languages, cookie, native names, Accept-Language parsing and matching, text direction |
| `src/i18n/translate.ts` | `createT`: dotted keys, `{name}` placeholders, plurals via `Intl.PluralRules`, number formatting by language, English fallback, `t.has` and `t.maybe` |
| `src/i18n/messages/en.ts` | The source dictionary; its shape defines the types of every key |
| `src/i18n/messages/{hi,es,fr,de}.ts` | Translations, typed `Translation`, so a key that does not exist in English fails the type check |
| `src/i18n/messages/index.ts` | Loads only the dictionary the request needs |
| `src/i18n/server.ts` | `getLocale` and `getT` for server components and `generateMetadata` |
| `src/i18n/client.tsx` | `I18nProvider`, `useT`, `useLocale`; sets the cookie and refreshes the page |
| `src/i18n/sync.tsx` | `LocaleSync`: keeps the profile and the language in step for signed-in users |
| `src/i18n/msg.tsx` | `<Msg k=…/>` for translated text inside shared server and client UI |
| `src/i18n/labels.ts` | Translated labels for difficulty, lesson type, service type and format; language names via `Intl.DisplayNames` |
| `src/components/language-select.tsx` | The picker: a native select, labelled, keyboard-usable, with a busy state announced to screen readers |

**Validation**
- The zod rules for login, registration and the enquiry form now return message keys, such as `validation.email`.
- The forms display `t.maybe(error)`, which translates a key and leaves other text unchanged.

**Server errors**
- Messages from the API are not keys, so they are shown as the server sends them, in English. This is a known limitation.

**WhatsApp enquiry**
- The prepared message uses the visitor's language for the greeting, field labels and category name.
- The visitor's own text is never translated.
- The category value that is checked remains the stable English value.

**Rendering cost**
- The root layout reads the cookie and headers, so **every page is now rendered on demand** (`ƒ` in the build output). Before, some pages were pre-rendered.
- This is necessary for server-side language selection without language-prefixed URLs.
- The cost is a small amount of server work per request; there is no change to the API.

## Coverage by route

| Route | Language support |
|---|---|
| `/` (home) | ✅ Translated, including metadata |
| `/about` | ✅ Translated, including metadata |
| `/contact` | ✅ Translated, including the form, validation, WhatsApp hand-off, FAQ and metadata |
| `/courses` and course details (public) | ✅ Catalogue, filters, search, counts and plurals, curriculum, enrolment prompts. Course titles and descriptions are **user content and stay as written**. |
| `/tutors` and `/tutors/[slug]` | ✅ Interface translated; tutor bios and qualifications stay as written |
| `/login`, `/register`, `/verify-email` | ✅ Including validation and password show/hide labels |
| `/forgot-password`, `/reset-password` | ✅ The whole recovery flow (shared component, with English defaults kept for `apps/public-web`) |
| `/verify-certificate/[number]` | ✅ Labels translated; dates are still in English format |
| `/terms`, `/privacy` | ⚠️ Heading translated, and a notice in the visitor's language says the policy is available in English only and the English text is authoritative. **No legal text is machine-translated.** |
| Header, footer, mobile menu, floating WhatsApp | ✅ |
| Shared states (loading, error, "try again", "coming soon") | ✅ Translated wherever they appear, including inside portals |
| `/admin/login` | ⚠️ Validation messages only; the rest is English (Phase 4) |
| Student, tutor and parent portals | ❌ English. Exceptions: the course catalogue cards and curriculum that the student "Explore" pages share with the public site, and the shared states above. |
| Admin portal | ❌ English |
| API error messages, emails and notifications | ❌ English (server side) |

## Proposed later phases (not started)

- **Phase 2:** student portal.
- **Phase 3:** tutor and parent portals.
- **Phase 4:** admin portal and admin login.
- **Later:** localized server error codes, emails and notifications, dates in each language's format, and reviewed legal translations if the business wants them.

## Adding a language

1. Add the code to `LOCALES` and its names to `LANGUAGE_NAMES` in `config.ts`.
2. Create `messages/<code>.ts`, typed `Translation`.
3. Register it in `messages/index.ts`.

The unit tests then check that its keys exist in English, that its values are not empty and that its placeholders match. For an RTL language, also check the layout in RTL.

## Known limitations

- The translations are not reviewed by native speakers (see above).
- The browser tests did not exercise the language sync for signed-in users.
- Server and API messages are in English.
- Certificate and other dates use the English format.
- Portals are mostly English (see the coverage table).
- The layout is RTL-ready but has not been audited in RTL.
