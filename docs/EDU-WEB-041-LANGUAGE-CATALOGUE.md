# EDU-WEB-041 — Worldwide Language Catalogue

**Sprint:** EDU-WEB-041  
**Project:** Online Global Education  
**Data Source:** Node.js v24.19.0 / V8 ICU / Unicode CLDR (`Intl.DisplayNames`, `Intl.Locale`) + standardized BCP 47 regional/script variants  
**Generator:** `apps/web/scripts/generate-language-catalogue.mjs`  
**Generated Data:** `apps/web/src/i18n/catalogue.data.json`  
**Typed Registry:** `apps/web/src/i18n/catalogue.ts`

## Summary Statistics

| Metric | Count |
|---|---:|
| **Total catalogue entries** | **687** |
| Base ISO 639-1 / ISO 639-3 languages | 630 |
| Regional & script BCP 47 variants | 57 |
| Right-to-left (`rtl`) entries | 52 |
| Left-to-right (`ltr`) entries | 635 |
| Published full-UI languages | 5 base (`en`, `hi`, `es`, `fr`, `de`) + regional variants (`en-US`, `en-GB`, `en-AU`, `en-IN`, `es-MX`, `fr-CA`, etc.) + `ar` (full core & portal UI) |
| In-translation core-UI languages | 7 base/script (`zh-Hans`, `zh-Hant`, `ja`, `pt`, `bn`, `ta`, `ur`) + variants |
| Catalogue-listed (English fallback) | Remaining entries |

## Breakdown by World Region

| Region | Entries | Examples |
|---|---:|---|
| **Europe** | 167 | `en`, `fr`, `de`, `es`, `pt`, `it`, `nl`, `pl`, `uk`, `ru`, `el`, `ro`, `bg`, `sr-Cyrl`, `sr-Latn`, `ga`, `cy`, `ca`, `eu`, `gl`, `mt`, `lb`, `is` |
| **Africa** | 164 | `sw`, `am`, `ha`, `yo`, `ig`, `so`, `om`, `zu`, `xh`, `af`, `sn`, `rw`, `rn`, `mg`, `wo`, `ak`, `ln`, `st`, `tn`, `ny`, `ti` |
| **Americas** | 104 | `en-US`, `en-CA`, `es-MX`, `es-419`, `fr-CA`, `pt-BR`, `ht`, `qu`, `gn`, `ay`, `nv`, `iu`, `kl` |
| **Middle East & Central Asia** | 73 | `ar`, `ar-SA`, `ar-EG`, `ar-AE`, `ar-MA`, `he`, `fa`, `tr`, `ckb`, `ku-Latn`, `ps`, `az`, `kk`, `uz-Latn`, `ky`, `tg` |
| **South Asia** | 64 | `en-IN`, `hi`, `hi-IN`, `bn`, `bn-BD`, `bn-IN`, `pa-Guru`, `pa-Arab`, `gu`, `mr`, `ta`, `te`, `kn`, `ml`, `or`, `as`, `ur`, `ur-PK`, `ne`, `si`, `sa` |
| **Southeast Asia** | 46 | `id`, `ms`, `ms-MY`, `th`, `vi`, `fil`, `km`, `lo`, `my`, `en-SG`, `ms-SG` |
| **Oceania** | 28 | `en-AU`, `en-NZ`, `mi`, `sm`, `to`, `fj`, `haw`, `tpi`, `bi` |
| **East Asia** | 24 | `zh-Hans`, `zh-Hant`, `zh-CN`, `zh-TW`, `zh-HK`, `ja`, `ko`, `mn` |
| **Global** | 17 | Cross-regional / auxiliary standardized tags |

## Regional & Script Variants (57)

- **English:** `en-US`, `en-GB`, `en-AU`, `en-IN`, `en-CA`, `en-NZ`, `en-SG`, `en-ZA`, `en-IE`
- **Spanish:** `es-ES`, `es-MX`, `es-AR`, `es-CO`, `es-CL`, `es-PE`, `es-419`
- **French:** `fr-FR`, `fr-CA`, `fr-CH`, `fr-BE`
- **Portuguese:** `pt-BR`, `pt-PT`
- **Chinese:** `zh-Hans`, `zh-Hant`, `zh-CN`, `zh-TW`, `zh-HK`
- **Arabic:** `ar-SA`, `ar-EG`, `ar-AE`, `ar-MA`, `ar-JO`
- **German:** `de-DE`, `de-AT`, `de-CH`
- **South & Southeast Asia:** `hi-IN`, `bn-BD`, `bn-IN`, `pa-Guru`, `pa-Arab`, `ur-PK`, `ur-IN`, `ta-IN`, `ta-LK`, `ms-MY`, `ms-SG`
- **Europe & Central Asia:** `nl-NL`, `nl-BE`, `it-IT`, `it-CH`, `sr-Cyrl`, `sr-Latn`, `uz-Latn`, `uz-Cyrl`, `az-Latn`, `ku-Latn`, `ckb-IQ`

## Search & Discovery Features

- Searches across English name (`Bangla`), native script (`हिन्दी`, `العربية`, `简体中文`), BCP 47 code (`pt-BR`), diacritic-folded text (`Maori` → `Māori`), and common aliases (`Bengali` → `bn`, `Oriya` → `or`, `Tagalog` → `fil`).
- All BCP 47 codes are `<= 16` characters, matching `UpdateProfileDto.preferredLanguage` (`@MaxLength(16)`).
