# EDU-WEB-041 — Internationalization Architecture

**Sprint:** EDU-WEB-041  
**Project:** Online Global Education  
**App:** `apps/web`

## Core Modules

| File | Responsibility |
|---|---|
| `apps/web/src/i18n/catalogue.data.json` | Static 687-entry ISO 639 / BCP 47 language dataset generated from Node ICU / CLDR |
| `apps/web/src/i18n/catalogue.ts` | Typed registry, `LANGUAGE_REGIONS`, status classification, `resolveCatalogueCode`, `searchLanguages` |
| `apps/web/src/i18n/config.ts` | `LOCALES`, `DEFAULT_LOCALE` (`'en'`), `directionOf`, `isLocale`, `normalizeLocale`, `parseAcceptLanguage`, `matchLocale` |
| `apps/web/src/i18n/translate.ts` | `createT`, `Intl.PluralRules` / `Intl.NumberFormat` interpolation, missing-key tracker (`getMissingKeys`), `computeTranslationCoverage` |
| `apps/web/src/i18n/format.ts` | Locale-aware `formatDate`, `formatTime`, `formatDateTime`, `formatNumber`, `formatPercent`, `formatCurrency` (timezone & currency kept independent of language) |
| `apps/web/src/i18n/messages/index.ts` | Lazy dictionary loader with `Map` caching and regional-to-base resolution (e.g. `es-MX` → `es`, `zh-TW` → `zh-Hant`, fallback → `en`) |
| `apps/web/src/i18n/server.ts` | Server-side `getLocale()` (cookie `goe-locale` first, else `Accept-Language`, else `en`) and `getT()` |
| `apps/web/src/i18n/client.tsx` | `I18nProvider`, `useT()`, `useLocale()`, `rememberLocale()`, `chosenLocale()` |
| `apps/web/src/i18n/sync.tsx` | `LocaleSync` syncing `preferredLanguage` with `PUT /users/me/profile` without overwriting manual device choices |
| `apps/web/src/components/language-select.tsx` | Searchable, region-filterable, keyboard-accessible worldwide language selector with Favorites & Recently Used |

## Key Architectural Rules

1. **Single localization engine:** Reuses and extends the existing custom `src/i18n/` architecture without adding external competing i18n libraries.
2. **Lazy dictionary loading:** Only the active locale dictionary is loaded on the server and passed to `I18nProvider`; all 687 catalogue entries share lightweight metadata (~40 KB raw JSON) without bundling all dictionaries.
3. **Hydration safety:** `RootLayout` (`apps/web/src/app/layout.tsx`) resolves `locale` and `directionOf(locale)` on the server and sets `<html lang={locale} dir={directionOf(locale)}>`, preventing hydration mismatches.
4. **Academic & UGC isolation:** UI chrome (`t(...)`) is strictly separated from tutor-authored lessons, student submissions, and examination questions/answers; server-provided academic content is never silently auto-translated.
5. **Security & privacy:** Zero external paid translation APIs are activated; no student, parent, tutor, or exam data is sent to third-party translation providers.
