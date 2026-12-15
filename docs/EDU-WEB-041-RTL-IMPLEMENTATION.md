# EDU-WEB-041 — Writing System & RTL Implementation

**Sprint:** EDU-WEB-041  
**Project:** Online Global Education

## RTL Language Detection

- `apps/web/src/i18n/config.ts` (`directionOf(locale)`) and `apps/web/src/i18n/catalogue.ts` classify **52 RTL entries** across Arabic (`ar`, `ar-SA`, `ar-EG`, `ar-AE`, `ar-MA`, `ar-JO`), Hebrew (`he`), Persian (`fa`), Urdu (`ur`, `ur-PK`, `ur-IN`), Pashto (`ps`), Central Kurdish (`ckb`, `ckb-IQ`), Sindhi (`sd`), Uyghur (`ug`), Yiddish (`yi`), Divehi (`dv`), and related scripts (`Arab`, `Hebr`, `Syrc`, `Thaa`, `Nkoo`, `Adlm`, `Rohg`).
- `RootLayout` (`apps/web/src/app/layout.tsx`) sets `<html lang={locale} dir={directionOf(locale)}>` on the server, and `I18nProvider` (`apps/web/src/i18n/client.tsx`) keeps `document.documentElement.dir` synchronized on client-side switches.

## Layout & Component RTL Updates

1. **Portal Shell (`apps/web/src/components/portal-shell.tsx`):**
   - Converted physical directional utilities to CSS logical properties: `ml-auto` → `ms-auto`, `right-1` → `end-1`, `right-0` → `end-0`, `text-left` → `text-start`.
   - Sidebar, mobile drawer close button, notification badge, and account dropdown mirror automatically when `dir="rtl"`.
2. **Worldwide Language Selector (`apps/web/src/components/language-select.tsx`):**
   - Uses `end-0`, `ps-8`, `pe-8`, `text-start`, and per-option `lang={entry.code} dir={entry.dir}` so RTL native names (e.g. `العربية`, `اردو`, `עברית`) render with proper bidi isolation alongside LTR English names and BCP 47 codes.
3. **Form Inputs & Mixed-Direction Text (`apps/web/src/app/globals.css`):**
   - Added `[dir='rtl']` rules so standard text inputs align `start` (right in RTL), while `email`, `url`, `tel`, and `number` inputs stay `direction: ltr; text-align: end` to prevent mangled URLs, phone numbers, and email addresses.
4. **System Font Fallbacks (`apps/web/src/app/globals.css`):**
   - Extended `--font-sans` with `'Noto Sans Arabic'`, `'Tahoma'`, `'Noto Sans Bengali'`, `'Noto Sans Tamil'`, `'PingFang SC'`, `'Microsoft YaHei'`, `'Hiragino Sans'`, `'Meiryo'`, and `'Malgun Gothic'` alongside `'Nirmala UI'` and `'Noto Sans Devanagari'`, requiring zero external font downloads.
