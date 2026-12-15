# EDU-WEB-041 — Test & Verification Report

**Sprint:** EDU-WEB-041  
**Date:** 2026-12-15

## Automated Checks Run After Final Edit

| Check | Command (`apps/web`) | Result | Details |
|---|---|---|---|
| **TypeScript Typecheck** | `npm.cmd run typecheck` (`tsc --noEmit`) | **PASS** | 0 errors |
| **Vitest Unit & i18n Suite** | `npm.cmd test` (`vitest run`) | **PASS** | **30** test files passed, **1** skipped (`tests/apiUrl.live.test.ts`); **391** tests passed, **2** skipped (393 total) |
| **i18n Dedicated Suite** | `tests/i18n.test.ts` | **PASS** | **35/35** tests passed (catalogue completeness, regional search, aliases, `Accept-Language`, BCP 47 matching, RTL detection, missing-key tracking, `Intl` formatting, 100% coverage & placeholder integrity for `hi`/`es`/`fr`/`de`, key & placeholder integrity for `ar`/`zh-Hans`/`zh-Hant`/`ja`/`pt`/`bn`/`ta`/`ur`) |
| **Next.js Production Build** | `npm.cmd run build` (`next build`) | **PASS** | Compiled in 8.9s, TypeScript in 25.1s, 79/79 static pages generated |

## Playwright E2E Status

- `apps/web/e2e/i18n.spec.ts` and `apps/web/e2e/home.spec.ts` were updated to target the new searchable combobox `LanguageSelect` (`role="combobox"` + `role="searchbox"` + `role="option"`).
- Live Playwright browser execution was not run in this local verification pass.
