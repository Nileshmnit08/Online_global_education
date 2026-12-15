import { getLanguageEntry, LANGUAGE_CATALOGUE, resolveCatalogueCode } from './catalogue';

export const CORE_LOCALES = ['en', 'hi', 'es', 'fr', 'de', 'ar'] as const;
export const LOCALES = LANGUAGE_CATALOGUE.map((entry) => entry.code);
export type Locale = string;
export const DEFAULT_LOCALE: Locale = 'en';

/** Set only when a visitor chooses a language, so a manual choice always outranks the browser's. */
export const LOCALE_COOKIE = 'goe-locale';
export const LOCALE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

/** Each language by its own name (and in English), never by a flag: languages are not countries. */
export const LANGUAGE_NAMES: Record<string, { native: string; english: string }> = Object.fromEntries(
  LANGUAGE_CATALOGUE.map((entry) => [entry.code, { native: entry.native, english: entry.english }]),
);

const RTL = new Set([
  'ar', 'he', 'fa', 'ur', 'ps', 'sd', 'ug', 'yi', 'ckb', 'dv', 'syr', 'nqo',
  'azb', 'prs', 'pnb', 'ks', 'bal', 'bgn', 'khw', 'lrc', 'mzn', 'glk', 'skr',
]);

export const directionOf = (locale: string): 'ltr' | 'rtl' => {
  const entry = getLanguageEntry(locale);
  if (entry) return entry.dir;
  const base = locale.split('-')[0].toLowerCase();
  return RTL.has(base) ? 'rtl' : 'ltr';
};

export const isLocale = (value: unknown): value is Locale =>
  typeof value === 'string' && getLanguageEntry(value) !== undefined;

export const normalizeLocale = (value: unknown): Locale =>
  (typeof value === 'string' ? resolveCatalogueCode(value) : null) ?? DEFAULT_LOCALE;

/** Language tags from an Accept-Language header, most preferred first. */
export function parseAcceptLanguage(header: string | null | undefined): string[] {
  if (!header) return [];
  return header
    .split(',')
    .map((part, i) => {
      const [tag, ...params] = part.trim().split(';');
      const q = params.map((p) => p.trim()).find((p) => p.startsWith('q='));
      const weight = q ? Number(q.slice(2)) : 1;
      return { tag: tag.trim(), weight: Number.isFinite(weight) ? weight : 0, i };
    })
    .filter((x) => x.tag && x.tag !== '*' && x.weight > 0)
    .sort((a, b) => b.weight - a.weight || a.i - b.i)
    .map((x) => x.tag);
}

/** The first offered language among the preferred ones (supporting regional tags like "hi-IN" or "fr-CA"), else English. */
export function matchLocale(preferred: readonly string[]): Locale {
  for (const tag of preferred) {
    const resolved = resolveCatalogueCode(tag);
    if (resolved) return resolved;
  }
  return DEFAULT_LOCALE;
}
