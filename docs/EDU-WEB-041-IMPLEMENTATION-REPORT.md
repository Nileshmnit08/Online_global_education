# EDU-WEB-041 — Implementation Report

**Sprint:** EDU-WEB-041 — Worldwide Language Catalogue & Portal-Wide Internationalization  
**Date:** 2026-12-15  
**Scope:** `apps/web` (local implementation only; no commit, push, or production changes)

## What Was Implemented

1. **Worldwide Language Catalogue (`apps/web/scripts/generate-language-catalogue.mjs`, `catalogue.data.json`, `catalogue.ts`):**
   - Generated **687** standardized BCP 47 entries from Node v24.19.0 ICU / Unicode CLDR (`630` base ISO 639-1 / ISO 639-3 languages, `57` regional/script variants, `52` RTL languages) across all 9 world region groups.
2. **Centralized i18n Core & Locale-Aware Formatting (`config.ts`, `translate.ts`, `format.ts`, `messages/index.ts`, `client.tsx`):**
   - Expanded `isLocale` / `matchLocale` / `normalizeLocale` to resolve regional BCP 47 tags (`hi-IN`, `es-MX`, `zh-TW`, `ar-SA`, etc.) with `Map`-cached lazy dictionary loading.
   - Added `getMissingKeys()`, `clearMissingKeys()`, and `computeTranslationCoverage()` in `translate.ts`.
   - Added `apps/web/src/i18n/format.ts` for locale-aware date, time, number, percentage, and currency formatting independent of timezone and currency settings.
3. **Redesigned Worldwide Language Selector (`apps/web/src/components/language-select.tsx`):**
   - Accessible searchable combobox with instant filtering by English name, native name, BCP 47 code, diacritic-folded text, and aliases.
   - Region filter tabs, Favorites (`goe-favorite-locales`), Recently Used (`goe-recent-locales`), native-script + English display, status badges, and capped initial rendering (`60` items + "Show all") for smooth performance.
4. **Portal-Wide Localization & RTL (`portal-shell.tsx`, `lib/nav.ts`, `StudentWelcome.tsx`, `StudentOverviewCards.tsx`, `account/settings.tsx`, `globals.css`):**
   - Localized `PortalShell`, `PortalGuard`, `NotificationBell`, and all 4 portal navigation menus (`NAV` in `lib/nav.ts`), and mounted `LanguageSelect` in the portal header.
   - Connected `GeneralForm` in `account/settings.tsx` to `LANGUAGE_CATALOGUE` and `setLocale()`.
   - Added RTL logical-property styling, bidi-safe form rules, and multi-script system font fallbacks.
5. **Dictionaries Added/Updated:**
   - Expanded `en.ts`, `hi.ts`, `es.ts`, `fr.ts`, `de.ts` to 100% coverage of all new portal and selector keys.
   - Added `ar.ts` (RTL), `zh-Hans.ts`, `zh-Hant.ts`, `ja.ts`, `pt.ts`, `bn.ts`, `ta.ts`, and `ur.ts` (RTL).

## Remaining Limitations

- Deep domain-specific inner pages inside Student, Tutor, Parent, and Admin portals (beyond `PortalShell`, `NAV`, `StudentWelcome`, `StudentOverviewCards`, and `account/settings.tsx`) still contain hardcoded English strings and should be extracted per-module in follow-up sprints.
- Playwright E2E tests (`apps/web/e2e/i18n.spec.ts` and `home.spec.ts`) were updated for the new searchable combobox selector, but a live Playwright browser run was not executed in this local verification pass.
- Human review is still required before publishing translations for legal/policy pages (`/terms`, `/privacy`), which continue to display the English-authoritative notice.
