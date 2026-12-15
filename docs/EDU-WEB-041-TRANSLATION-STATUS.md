# EDU-WEB-041 — Translation Status & Completeness

**Sprint:** EDU-WEB-041  
**Source Dictionary:** `apps/web/src/i18n/messages/en.ts`

## Status Legend

- **Published:** 100% of `en.ts` keys translated, non-empty, and placeholder-verified.
- **In Translation:** Core navigation, common UI, language selector, and portal shell keys translated; remaining keys fall back cleanly to English.
- **Available (English Fallback):** Listed in the 687-entry worldwide catalogue with native name, English name, script, region, and RTL/LTR direction; UI falls back to English until a dictionary is contributed.

## Dictionary Status Matrix

| Locale | Native Name | Direction | Status | Coverage |
|---|---|---|---|---|
| `en` (+ `en-US`, `en-GB`, `en-AU`, `en-IN`, etc.) | English | `ltr` | **Published** | 100% (Source) |
| `hi` (+ `hi-IN`) | हिन्दी | `ltr` | **Published** | 100% |
| `es` (+ `es-ES`, `es-MX`, `es-419`, etc.) | Español | `ltr` | **Published** | 100% |
| `fr` (+ `fr-FR`, `fr-CA`, `fr-CH`, etc.) | Français | `ltr` | **Published** | 100% |
| `de` (+ `de-DE`, `de-AT`, `de-CH`) | Deutsch | `ltr` | **Published** | 100% |
| `ar` (+ `ar-SA`, `ar-EG`, `ar-AE`, etc.) | العربية | `rtl` | **Published (Core & Portal)** | Core UI, nav, support, footer, portal shell & student dashboard (~100+ keys) |
| `zh-Hans` (`zh-CN`) | 简体中文 | `ltr` | **In Translation** | Core UI, nav, language selector & portal shell |
| `zh-Hant` (`zh-TW`, `zh-HK`) | 繁體中文 | `ltr` | **In Translation** | Core UI, nav, language selector & portal shell |
| `ja` | 日本語 | `ltr` | **In Translation** | Core UI, nav, language selector & portal shell |
| `pt` (`pt-BR`, `pt-PT`) | Português | `ltr` | **In Translation** | Core UI, nav, language selector & portal shell |
| `bn` (`bn-BD`, `bn-IN`) | বাংলা | `ltr` | **In Translation** | Core UI, nav, language selector & portal shell |
| `ta` (`ta-IN`, `ta-LK`) | தமிழ் | `ltr` | **In Translation** | Core UI, nav, language selector & portal shell |
| `ur` (`ur-PK`, `ur-IN`) | اردو | `rtl` | **In Translation** | Core UI, nav, language selector & portal shell |
| Remaining ~660+ catalogue entries | Native CLDR names | `ltr` / `rtl` | **Available** | English fallback (0% native UI keys) |

## Missing-Key Detection

- `createT()` in `apps/web/src/i18n/translate.ts` records any key missing from a non-English dictionary via `getMissingKeys()` without ever rendering raw dot-paths in the UI.
- `computeTranslationCoverage(dict)` provides automated coverage percentages and missing-key lists for CI/audit verification.
