import rawCatalogue from './catalogue.data.json';

export type LanguageRegion =
  | 'South Asia'
  | 'East Asia'
  | 'Southeast Asia'
  | 'Middle East & Central Asia'
  | 'Europe'
  | 'Africa'
  | 'Americas'
  | 'Oceania'
  | 'Global';

export const LANGUAGE_REGIONS: readonly LanguageRegion[] = [
  'South Asia',
  'East Asia',
  'Southeast Asia',
  'Middle East & Central Asia',
  'Europe',
  'Africa',
  'Americas',
  'Oceania',
  'Global',
] as const;

export type TranslationStatus = 'published' | 'reviewed' | 'in_translation' | 'available' | 'incomplete';

export interface RawLanguageEntry {
  code: string;
  base: string;
  english: string;
  native: string;
  script: string;
  dir: 'ltr' | 'rtl';
  region: LanguageRegion;
  isVariant: boolean;
}

export interface LanguageEntry extends RawLanguageEntry {
  status: TranslationStatus;
  aliases: readonly string[];
}

/** Locales with full, verified UI dictionaries across public and portal surfaces. */
export const PUBLISHED_BASES = new Set(['en', 'hi', 'es', 'fr', 'de', 'ar']);

/** Locales with partial / in-progress UI dictionaries (falling back to English for remaining keys). */
export const IN_TRANSLATION_BASES = new Set(['zh-Hans', 'zh', 'ja', 'pt', 'bn', 'ta', 'ur']);

const SEARCH_ALIASES: Record<string, readonly string[]> = {
  bn: ['Bengali'],
  or: ['Oriya'],
  fil: ['Tagalog', 'Pilipino'],
  'zh-Hans': ['Chinese Simplified', 'Mandarin', 'Putonghua'],
  'zh-Hant': ['Chinese Traditional', 'Cantonese'],
  'zh-CN': ['Chinese Simplified', 'Mandarin'],
  'zh-TW': ['Chinese Traditional'],
  'zh-HK': ['Chinese Traditional', 'Cantonese'],
  nb: ['Norwegian Bokmal', 'Norwegian'],
  nn: ['Norwegian Nynorsk', 'Norwegian'],
  no: ['Norwegian'],
  ckb: ['Central Kurdish', 'Sorani'],
  km: ['Cambodian'],
  my: ['Myanmar'],
  ht: ['Haitian', 'Kreyol'],
  mi: ['Maori'],
  kl: ['Kalaallisut'],
  ps: ['Pushto'],
  pa: ['Panjabi'],
  si: ['Sinhalese'],
  he: ['Ivrit'],
  el: ['Modern Greek'],
};

function statusFor(code: string, base: string): TranslationStatus {
  if (PUBLISHED_BASES.has(code) || PUBLISHED_BASES.has(base)) return 'published';
  if (IN_TRANSLATION_BASES.has(code) || IN_TRANSLATION_BASES.has(base)) return 'in_translation';
  return 'available';
}

export const LANGUAGE_CATALOGUE: readonly LanguageEntry[] = (rawCatalogue as RawLanguageEntry[]).map((item) => ({
  ...item,
  status: statusFor(item.code, item.base),
  aliases: SEARCH_ALIASES[item.code] ?? SEARCH_ALIASES[item.base] ?? [],
}));

const BY_CODE = new Map<string, LanguageEntry>();
const BY_LOWER = new Map<string, LanguageEntry>();

for (const entry of LANGUAGE_CATALOGUE) {
  BY_CODE.set(entry.code, entry);
  BY_LOWER.set(entry.code.toLowerCase(), entry);
}

export function getLanguageEntry(code: string | null | undefined): LanguageEntry | undefined {
  if (!code) return undefined;
  return BY_CODE.get(code) ?? BY_LOWER.get(code.toLowerCase());
}

export function resolveCatalogueCode(tag: string | null | undefined): string | null {
  if (!tag) return null;
  const trimmed = tag.trim();
  if (!trimmed) return null;
  const exact = getLanguageEntry(trimmed);
  if (exact) return exact.code;
  // Try progressive subtag fallback (e.g. "es-AR-valencia" -> "es-AR" -> "es")
  const parts = trimmed.split('-');
  while (parts.length > 1) {
    parts.pop();
    const match = getLanguageEntry(parts.join('-'));
    if (match) return match.code;
  }
  return null;
}

const fold = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

export function searchLanguages(
  query: string,
  region: LanguageRegion | 'All' = 'All',
): LanguageEntry[] {
  const q = fold(query);
  const matches = LANGUAGE_CATALOGUE.filter((entry) => {
    if (region !== 'All' && entry.region !== region) return false;
    if (!q) return true;
    if (fold(entry.english).includes(q)) return true;
    if (fold(entry.native).includes(q)) return true;
    if (entry.code.toLowerCase().includes(q)) return true;
    return entry.aliases.some((alias) => fold(alias).includes(q));
  });
  if (!q) return matches;
  const rank = (e: LanguageEntry) => {
    const code = e.code.toLowerCase();
    const eng = fold(e.english);
    const nat = fold(e.native);
    if (code === q || eng === q || nat === q) return 0;
    if (!e.isVariant && (eng.startsWith(q) || code.startsWith(q))) return 1;
    if (eng.startsWith(q) || nat.startsWith(q) || code.startsWith(q)) return 2;
    return 3;
  };
  return matches.sort((a, b) => rank(a) - rank(b));
}

export const CATALOGUE_STATS = {
  total: LANGUAGE_CATALOGUE.length,
  base: LANGUAGE_CATALOGUE.filter((e) => !e.isVariant).length,
  variants: LANGUAGE_CATALOGUE.filter((e) => e.isVariant).length,
  rtl: LANGUAGE_CATALOGUE.filter((e) => e.dir === 'rtl').length,
  published: LANGUAGE_CATALOGUE.filter((e) => e.status === 'published').length,
  inTranslation: LANGUAGE_CATALOGUE.filter((e) => e.status === 'in_translation').length,
};
