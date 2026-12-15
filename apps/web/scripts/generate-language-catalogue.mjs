/**
 * Generates apps/web/src/i18n/catalogue.data.json from Node's ICU / Unicode CLDR data
 * (Intl.DisplayNames + Intl.Locale) and standardized BCP 47 regional/script variants.
 *
 * Run: node apps/web/scripts/generate-language-catalogue.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_PATH = path.resolve(__dirname, '../src/i18n/catalogue.data.json');

const dnEn = new Intl.DisplayNames(['en'], { type: 'language', fallback: 'none' });
const dnRegionEn = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' });

const EXCLUDED_META = new Set(['und', 'mul', 'zxx', 'mis', 'root', 'iw', 'in', 'ji', 'mo', 'sh']);

const RTL_BASES = new Set([
  'ar', 'he', 'fa', 'ur', 'ps', 'sd', 'ug', 'yi', 'ckb', 'dv', 'syr', 'nqo',
  'azb', 'prs', 'pnb', 'ks', 'bal', 'bgn', 'khw', 'lrc', 'mzn', 'glk', 'skr', 'arc', 'sam',
]);
const RTL_SCRIPTS = new Set(['Arab', 'Hebr', 'Syrc', 'Thaa', 'Nkoo', 'Adlm', 'Rohg']);

// Map CLDR territory codes (from Intl.Locale.maximize().region) to world regions
const SOUTH_ASIA_COUNTRIES = new Set(['IN', 'PK', 'BD', 'LK', 'NP', 'BT', 'MV', 'AF']);
const EAST_ASIA_COUNTRIES = new Set(['CN', 'TW', 'HK', 'MO', 'JP', 'KR', 'KP', 'MN']);
const SOUTHEAST_ASIA_COUNTRIES = new Set(['ID', 'MY', 'SG', 'TH', 'VN', 'PH', 'KH', 'LA', 'MM', 'BN', 'TL']);
const MIDDLE_EAST_CENTRAL_ASIA_COUNTRIES = new Set([
  'SA', 'AE', 'EG', 'IQ', 'JO', 'KW', 'LB', 'OM', 'PS', 'QA', 'SY', 'YE', 'BH',
  'IR', 'IL', 'TR', 'KZ', 'UZ', 'KG', 'TJ', 'TM', 'AZ', 'AM', 'GE', 'MA', 'DZ', 'TN', 'LY', 'SD', 'MR',
]);
const EUROPE_COUNTRIES = new Set([
  'GB', 'IE', 'FR', 'DE', 'ES', 'PT', 'IT', 'NL', 'BE', 'LU', 'CH', 'AT', 'DK', 'SE', 'NO', 'FI', 'IS',
  'PL', 'CZ', 'SK', 'UA', 'RU', 'BY', 'GR', 'RO', 'MD', 'BG', 'RS', 'HR', 'BA', 'SI', 'MK', 'AL', 'ME',
  'HU', 'LT', 'LV', 'EE', 'MT', 'CY', 'FO', 'AD', 'MC', 'SM', 'VA', 'LI', 'GI', 'GG', 'JE', 'IM',
]);
const AFRICA_COUNTRIES = new Set([
  'KE', 'TZ', 'UG', 'RW', 'BI', 'ET', 'ER', 'SO', 'DJ', 'NG', 'GH', 'SN', 'ML', 'NE', 'BF', 'CI', 'GN',
  'SL', 'LR', 'TG', 'BJ', 'CM', 'CF', 'TD', 'CG', 'CD', 'GA', 'GQ', 'AO', 'ZM', 'ZW', 'MW', 'MZ', 'MG',
  'ZA', 'NA', 'BW', 'LS', 'SZ', 'GM', 'GW', 'CV', 'ST', 'KM', 'SC', 'MU', 'SS',
]);
const AMERICAS_COUNTRIES = new Set([
  'US', 'CA', 'MX', 'GT', 'BZ', 'HN', 'SV', 'NI', 'CR', 'PA', 'CU', 'DO', 'HT', 'JM', 'TT', 'BB', 'BS',
  'BR', 'AR', 'CO', 'PE', 'VE', 'CL', 'EC', 'BO', 'PY', 'UY', 'GY', 'SR', 'GF', 'GL', 'PR', '419',
]);
const OCEANIA_COUNTRIES = new Set([
  'AU', 'NZ', 'PG', 'FJ', 'WS', 'TO', 'VU', 'SB', 'FM', 'KI', 'MH', 'NR', 'PW', 'TV', 'CK', 'NU', 'TK', 'PF', 'NC', 'AS', 'GU', 'MP',
]);

function classifyRegion(code, base, maximizedRegion) {
  if (['en', 'es', 'fr', 'pt', 'ar', 'zh', 'zh-Hans', 'zh-Hant'].includes(base) && code === base) {
    // Base global languages also appear in their primary region + Global
  }
  const r = maximizedRegion;
  if (r && SOUTH_ASIA_COUNTRIES.has(r)) return 'South Asia';
  if (r && EAST_ASIA_COUNTRIES.has(r)) return 'East Asia';
  if (r && SOUTHEAST_ASIA_COUNTRIES.has(r)) return 'Southeast Asia';
  if (r && MIDDLE_EAST_CENTRAL_ASIA_COUNTRIES.has(r)) return 'Middle East & Central Asia';
  if (r && EUROPE_COUNTRIES.has(r)) return 'Europe';
  if (r && AFRICA_COUNTRIES.has(r)) return 'Africa';
  if (r && AMERICAS_COUNTRIES.has(r)) return 'Americas';
  if (r && OCEANIA_COUNTRIES.has(r)) return 'Oceania';
  return 'Global';
}

function getNativeName(tag, fallbackEnglish) {
  try {
    const dn = new Intl.DisplayNames([tag], { type: 'language', fallback: 'none' });
    const val = dn.of(tag);
    if (val && val !== tag) return val;
    const base = tag.split('-')[0];
    const baseVal = dn.of(base);
    if (baseVal && baseVal !== base) return baseVal;
  } catch {
    // ignore
  }
  return fallbackEnglish;
}

function buildEntry(code, isVariant = false) {
  let english = dnEn.of(code);
  if (!english || english === code) return null;

  let loc;
  let maxLoc;
  try {
    loc = new Intl.Locale(code);
    maxLoc = loc.maximize();
  } catch {
    return null;
  }

  // Skip deprecated/non-canonical base codes
  if (!isVariant) {
    try {
      const min = loc.minimize();
      if (min.language !== code) return null;
    } catch {
      return null;
    }
  }

  const base = loc.language;
  const script = loc.script || maxLoc.script || 'Latn';
  const dir = RTL_BASES.has(base) || RTL_SCRIPTS.has(script) ? 'rtl' : 'ltr';
  const regionCode = loc.region || maxLoc.region || '';
  const region = classifyRegion(code, base, regionCode);

  let native = getNativeName(code, english);
  if (isVariant && loc.region && !native.includes('(')) {
    const regName = dnRegionEn.of(loc.region);
    if (regName && regName !== loc.region && !english.includes(regName)) {
      english = `${english} (${regName})`;
    }
  }

  return {
    code,
    base,
    english,
    native,
    script,
    dir,
    region,
    isVariant,
  };
}

const entries = new Map();
const alpha = 'abcdefghijklmnopqrstuvwxyz';

// 1. All practical ISO 639-1 (2-letter) languages
for (let i = 0; i < 26; i++) {
  for (let j = 0; j < 26; j++) {
    const code = alpha[i] + alpha[j];
    if (EXCLUDED_META.has(code)) continue;
    const entry = buildEntry(code, false);
    if (entry) entries.set(code, entry);
  }
}

// 2. All practical ISO 639-3 (3-letter) languages recognized by CLDR/ICU
for (let i = 0; i < 26; i++) {
  for (let j = 0; j < 26; j++) {
    for (let k = 0; k < 26; k++) {
      const code = alpha[i] + alpha[j] + alpha[k];
      if (EXCLUDED_META.has(code)) continue;
      const entry = buildEntry(code, false);
      if (entry) entries.set(code, entry);
    }
  }
}

// 3. Standardized regional and script BCP 47 variants (<= 16 chars for profile API compatibility)
const VARIANTS = [
  'en-US', 'en-GB', 'en-AU', 'en-IN', 'en-CA', 'en-NZ', 'en-SG', 'en-ZA', 'en-IE',
  'es-ES', 'es-MX', 'es-AR', 'es-CO', 'es-CL', 'es-PE', 'es-419',
  'fr-FR', 'fr-CA', 'fr-CH', 'fr-BE',
  'pt-BR', 'pt-PT',
  'zh-Hans', 'zh-Hant', 'zh-CN', 'zh-TW', 'zh-HK',
  'ar-SA', 'ar-EG', 'ar-AE', 'ar-MA', 'ar-JO',
  'de-DE', 'de-AT', 'de-CH',
  'hi-IN', 'bn-BD', 'bn-IN', 'pa-Guru', 'pa-Arab', 'ur-PK', 'ur-IN', 'ta-IN', 'ta-LK',
  'ms-MY', 'ms-SG', 'nl-NL', 'nl-BE', 'it-IT', 'it-CH',
  'sr-Cyrl', 'sr-Latn', 'uz-Latn', 'uz-Cyrl', 'az-Latn', 'ku-Latn', 'ckb-IQ',
];

for (const code of VARIANTS) {
  const entry = buildEntry(code, true);
  if (entry) entries.set(code, entry);
}

// Ensure Chinese base variants have crystal-clear native labels
if (entries.has('zh-Hans')) {
  entries.get('zh-Hans').english = 'Chinese (Simplified)';
  entries.get('zh-Hans').native = '简体中文';
}
if (entries.has('zh-Hant')) {
  entries.get('zh-Hant').english = 'Chinese (Traditional)';
  entries.get('zh-Hant').native = '繁體中文';
}
if (entries.has('zh-CN')) {
  entries.get('zh-CN').english = 'Chinese (Simplified, China)';
  entries.get('zh-CN').native = '简体中文（中国）';
}
if (entries.has('zh-TW')) {
  entries.get('zh-TW').english = 'Chinese (Traditional, Taiwan)';
  entries.get('zh-TW').native = '繁體中文（台灣）';
}
if (entries.has('zh-HK')) {
  entries.get('zh-HK').english = 'Chinese (Traditional, Hong Kong)';
  entries.get('zh-HK').native = '繁體中文（香港）';
}

const list = Array.from(entries.values()).sort((a, b) =>
  a.english.localeCompare(b.english, 'en') || a.code.localeCompare(b.code, 'en'),
);

fs.writeFileSync(OUT_PATH, JSON.stringify(list, null, 2) + '\n', 'utf8');

const variantsCount = list.filter((x) => x.isVariant).length;
const rtlCount = list.filter((x) => x.dir === 'rtl').length;
console.log(`Generated ${list.length} language entries (${list.length - variantsCount} base, ${variantsCount} regional/script variants, ${rtlCount} RTL) -> ${OUT_PATH}`);
