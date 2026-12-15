import { describe, expect, it, beforeEach } from 'vitest';
import {
  CATALOGUE_STATS,
  getLanguageEntry,
  LANGUAGE_CATALOGUE,
  LANGUAGE_REGIONS,
  resolveCatalogueCode,
  searchLanguages,
} from '@/i18n/catalogue';
import { directionOf, isLocale, LANGUAGE_NAMES, LOCALES, matchLocale, parseAcceptLanguage } from '@/i18n/config';
import { formatCurrency, formatDate, formatNumber, formatPercent } from '@/i18n/format';
import {
  clearMissingKeys,
  computeTranslationCoverage,
  createT,
  getMissingKeys,
  type MessageKey,
  type Translation,
} from '@/i18n/translate';
import { en } from '@/i18n/messages/en';
import { hi } from '@/i18n/messages/hi';
import { es } from '@/i18n/messages/es';
import { fr } from '@/i18n/messages/fr';
import { de } from '@/i18n/messages/de';
import { ar } from '@/i18n/messages/ar';
import { zhHans } from '@/i18n/messages/zh-Hans';
import { zhHant } from '@/i18n/messages/zh-Hant';
import { ja } from '@/i18n/messages/ja';
import { pt } from '@/i18n/messages/pt';
import { bn } from '@/i18n/messages/bn';
import { ta } from '@/i18n/messages/ta';
import { ur } from '@/i18n/messages/ur';
import { loadMessages } from '@/i18n/messages';
import { publishedSocialLinks, SOCIAL_LINKS, type SocialLink } from '@/config/social';

const FULL_DICTS = { hi, es, fr, de } as const;
const ADDITIONAL_DICTS = { ar, 'zh-Hans': zhHans, 'zh-Hant': zhHant, ja, pt, bn, ta, ur } as const;

/** Every message in a dictionary, keyed by dotted path; a plural message's forms appear as key.form. */
function flatten(dict: unknown, prefix = ''): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(dict as Record<string, unknown>)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (typeof v === 'string') out[key] = v;
    else Object.assign(out, flatten(v, key));
  }
  return out;
}
const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
const EN = flatten(en);

describe('worldwide language catalogue', () => {
  it('contains a comprehensive ISO 639 & BCP 47 catalogue across all world regions', () => {
    expect(CATALOGUE_STATS.total).toBeGreaterThan(500);
    expect(CATALOGUE_STATS.variants).toBeGreaterThanOrEqual(40);
    expect(CATALOGUE_STATS.rtl).toBeGreaterThanOrEqual(30);
    for (const region of LANGUAGE_REGIONS) {
      expect(LANGUAGE_CATALOGUE.some((e) => e.region === region)).toBe(true);
    }
  });

  it('includes key languages and regional variants from every region', () => {
    for (const code of [
      'en', 'en-US', 'en-GB', 'en-AU', 'en-IN',
      'hi', 'bn', 'ta', 'te', 'mr', 'gu', 'ur', 'ne', 'si', 'sa',
      'zh-Hans', 'zh-Hant', 'zh-CN', 'zh-TW', 'zh-HK', 'ja', 'ko', 'mn',
      'id', 'ms', 'th', 'vi', 'fil', 'km', 'lo', 'my',
      'ar', 'ar-SA', 'ar-EG', 'he', 'fa', 'tr', 'ckb', 'ps', 'az', 'kk', 'uz',
      'fr', 'fr-CA', 'de', 'es', 'es-MX', 'pt', 'pt-BR', 'pt-PT', 'it', 'nl', 'pl', 'uk', 'ru', 'el',
      'sw', 'am', 'ha', 'yo', 'ig', 'so', 'om', 'zu', 'xh', 'af',
      'ht', 'qu', 'gn', 'ay', 'nv', 'iu', 'kl',
      'mi', 'sm', 'to', 'fj', 'haw', 'tpi', 'bi',
    ]) {
      expect(getLanguageEntry(code), `Missing catalogue entry: ${code}`).toBeDefined();
    }
  });

  it('searches by English name, native name, BCP 47 code, and aliases', () => {
    expect(searchLanguages('Hindi').some((e) => e.code === 'hi')).toBe(true);
    expect(searchLanguages('हिन्दी').some((e) => e.code === 'hi')).toBe(true);
    expect(searchLanguages('العربية').some((e) => e.code === 'ar')).toBe(true);
    expect(searchLanguages('Bengali').some((e) => e.code === 'bn')).toBe(true);
    expect(searchLanguages('Maori').some((e) => e.code === 'mi')).toBe(true);
    expect(searchLanguages('pt-BR').some((e) => e.code === 'pt-BR')).toBe(true);
    expect(searchLanguages('Hindi', 'South Asia').some((e) => e.code === 'hi')).toBe(true);
    expect(searchLanguages('Hindi', 'Europe')).toHaveLength(0);
  });
});

describe('language detection', () => {
  it('reads Accept-Language in order of preference, ignoring wildcards and q=0', () => {
    expect(parseAcceptLanguage('fr-CH, fr;q=0.9, en;q=0.8, de;q=0.7, *;q=0.5')).toEqual(['fr-CH', 'fr', 'en', 'de']);
    expect(parseAcceptLanguage('en;q=0.2, hi-IN')).toEqual(['hi-IN', 'en']);
    expect(parseAcceptLanguage('de;q=0, es')).toEqual(['es']);
    expect(parseAcceptLanguage('')).toEqual([]);
    expect(parseAcceptLanguage(null)).toEqual([]);
  });

  it('matches regional BCP 47 tags and falls back to base or English', () => {
    expect(matchLocale(['hi-IN'])).toBe('hi-IN');
    expect(matchLocale(['ES-mx'])).toBe('es-MX');
    expect(matchLocale(['ja', 'de-AT'])).toBe('ja');
    expect(matchLocale(['xx-YY', 'zh-CN'])).toBe('zh-CN');
    expect(matchLocale(['xx-YY'])).toBe('en');
    expect(matchLocale([])).toBe('en');
    expect(resolveCatalogueCode('fr-CA-u-ca-gregory')).toBe('fr-CA');
  });

  it('validates catalogue locales and rejects unknown codes', () => {
    expect(LOCALES.length).toBe(CATALOGUE_STATS.total);
    expect(isLocale('hi')).toBe(true);
    expect(isLocale('hi-IN')).toBe(true);
    expect(isLocale('ar-SA')).toBe(true);
    expect(isLocale('xx')).toBe(false);
    expect(isLocale(undefined)).toBe(false);
  });

  it('names core languages in their own native script', () => {
    expect(LANGUAGE_NAMES['en'].native).toBe('English');
    expect(LANGUAGE_NAMES['hi'].native).toBe('हिन्दी');
    expect(LANGUAGE_NAMES['ar'].native).toBe('العربية');
    expect(LANGUAGE_NAMES['zh-Hans'].native).toBe('简体中文');
    expect(LANGUAGE_NAMES['ja'].native).toBe('日本語');
  });

  it('detects right-to-left languages accurately', () => {
    expect(directionOf('en')).toBe('ltr');
    expect(directionOf('hi')).toBe('ltr');
    expect(directionOf('ar')).toBe('rtl');
    expect(directionOf('ar-SA')).toBe('rtl');
    expect(directionOf('he-IL')).toBe('rtl');
    expect(directionOf('ur')).toBe('rtl');
    expect(directionOf('fa')).toBe('rtl');
    expect(directionOf('ckb')).toBe('rtl');
  });
});

describe('translation and formatting', () => {
  beforeEach(() => clearMissingKeys());

  it('translates, interpolates and formats numbers in the language', () => {
    expect(createT('hi', hi)('nav.courses')).toBe('कोर्स');
    expect(createT('fr', fr)('catalogue.pageOf', { page: 2, pages: 5 })).toBe('page 2 sur 5');
    expect(createT('de', de)('contact.form.characters', { count: 1200, max: 1500 })).toBe('1.200 / 1.500 Zeichen');
    expect(createT('en', en)('contact.form.characters', { count: 1200, max: 1500 })).toBe('1,200 / 1,500 characters');
    expect(createT('ar', ar)('portal.nav.dashboard')).toBe('لوحة التحكم');
  });

  it('chooses plural forms by the language’s rules', () => {
    const tEn = createT('en', en);
    expect(tEn('catalogue.count', { count: 1 })).toBe('1 course');
    expect(tEn('catalogue.count', { count: 2 })).toBe('2 courses');
    expect(tEn('catalogue.count', { count: 0 })).toBe('0 courses');
    // French treats 0 as singular.
    expect(createT('fr', fr)('catalogue.lessons', { count: 0 })).toBe('0 leçon');
    expect(createT('de', de)('catalogue.modules', { count: 3 })).toBe('3 Module');
    expect(createT('es', es)('tutors.experience', { count: 1 })).toBe('1 año de experiencia');
  });

  it('tracks missing keys, falls back to English, and never shows a raw key', () => {
    const partial: Translation = { nav: { courses: 'Cursos' } };
    const t = createT('es', partial);
    expect(t('nav.courses')).toBe('Cursos');
    expect(t('nav.tutors')).toBe('Tutors');
    expect(t('nonexistent.key' as MessageKey)).toBe('');
    expect(getMissingKeys('es').es).toContain('nav.tutors');
  });

  it('translates validation keys but leaves server messages as they are', () => {
    const t = createT('hi', hi);
    expect(t.maybe('validation.email')).toBe('मान्य ईमेल पता दर्ज करें');
    expect(t.maybe('Email already registered')).toBe('Email already registered');
    expect(t.maybe(undefined)).toBeUndefined();
    expect(t.has('validation.email')).toBe(true);
    expect(t.has('validation')).toBe(false);
  });

  it('loads regional dictionaries and falls back cleanly for unlisted dictionaries', async () => {
    expect(await loadMessages('hi')).toBe(hi);
    expect(await loadMessages('hi-IN')).toBe(hi);
    expect(await loadMessages('ar-SA')).toBe(ar);
    expect(await loadMessages('zh-CN')).toBe(zhHans);
    expect(await loadMessages('zh-TW')).toBe(zhHant);
    expect(await loadMessages('sw')).toBe(en);
  });

  it('formats dates, numbers, percentages, and currencies independently of language', () => {
    expect(formatNumber(1234567.89, 'en-US')).toBe('1,234,567.89');
    expect(formatNumber(1234.5, 'de-DE')).toBe('1.234,5');
    expect(formatPercent(0.85, 'en-US')).toBe('85%');
    expect(formatCurrency(500, 'INR', 'en-IN')).toContain('500');
    expect(formatDate('2026-12-15T12:00:00Z', 'ja-JP', { year: 'numeric', month: 'short', day: 'numeric' }, 'UTC')).toBeTruthy();
  });
});

describe.each(Object.entries(FULL_DICTS))('%s full dictionary', (code, dict) => {
  const own = flatten(dict);

  it('uses only keys that exist in English', () => {
    expect(Object.keys(own).filter((k) => !(k in EN))).toEqual([]);
  });

  it('translates every message, with none empty', () => {
    expect(Object.keys(EN).filter((k) => !(k in own) && !/\.(zero|one|two|few|many)$/.test(k))).toEqual([]);
    expect(Object.entries(own).filter(([, v]) => !v.trim())).toEqual([]);
    expect(computeTranslationCoverage(dict).percentage).toBe(100);
  });

  it('keeps every placeholder of the English message', () => {
    const broken = Object.entries(own).filter(([k, v]) => k in EN && placeholders(v).join() !== placeholders(EN[k]).join());
    expect(broken).toEqual([]);
  });
});

describe.each(Object.entries(ADDITIONAL_DICTS))('%s partial/core dictionary', (code, dict) => {
  const own = flatten(dict);
  const isValidKey = (k: string) =>
    k in EN || (/\.(zero|one|two|few|many)$/.test(k) && `${k.replace(/\.(zero|one|two|few|many)$/, '')}.other` in EN);

  it('uses only keys that exist in English and preserves placeholders', () => {
    expect(Object.keys(own).filter((k) => !isValidKey(k))).toEqual([]);
    const broken = Object.entries(own).filter(([k, v]) => k in EN && placeholders(v).join() !== placeholders(EN[k]).join());
    expect(broken).toEqual([]);
    expect(computeTranslationCoverage(dict).translatedKeys).toBeGreaterThan(25);
  });
});

describe('social links', () => {
  it('hides placeholder URLs and accepts real profile URLs', () => {
    expect(publishedSocialLinks(SOCIAL_LINKS)).toEqual([]);
    const sample: SocialLink[] = [
      { platform: 'linkedin', label: 'LinkedIn', url: 'https://www.linkedin.com/company/global-online-education' },
      { platform: 'youtube', label: 'YouTube', url: '' },
      { platform: 'instagram', label: 'Instagram', url: 'javascript:alert(1)' },
    ];
    expect(publishedSocialLinks(sample).map((l) => l.platform)).toEqual(['linkedin']);
  });
});
