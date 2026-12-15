import { describe, expect, it } from 'vitest';
import { directionOf, isLocale, LANGUAGE_NAMES, LOCALES, matchLocale, parseAcceptLanguage } from '@/i18n/config';
import { createT, type MessageKey, type Translation } from '@/i18n/translate';
import { en } from '@/i18n/messages/en';
import { hi } from '@/i18n/messages/hi';
import { es } from '@/i18n/messages/es';
import { fr } from '@/i18n/messages/fr';
import { de } from '@/i18n/messages/de';
import { loadMessages } from '@/i18n/messages';
import { publishedSocialLinks, SOCIAL_LINKS, type SocialLink } from '@/config/social';

const DICTS = { hi, es, fr, de } as const;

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

describe('language detection', () => {
  it('reads Accept-Language in order of preference, ignoring wildcards and q=0', () => {
    expect(parseAcceptLanguage('fr-CH, fr;q=0.9, en;q=0.8, de;q=0.7, *;q=0.5')).toEqual(['fr-CH', 'fr', 'en', 'de']);
    expect(parseAcceptLanguage('en;q=0.2, hi-IN')).toEqual(['hi-IN', 'en']);
    expect(parseAcceptLanguage('de;q=0, es')).toEqual(['es']);
    expect(parseAcceptLanguage('')).toEqual([]);
    expect(parseAcceptLanguage(null)).toEqual([]);
  });

  it('matches a regional tag to its language and falls back to English', () => {
    expect(matchLocale(['hi-IN'])).toBe('hi');
    expect(matchLocale(['ES-mx'])).toBe('es');
    expect(matchLocale(['ja', 'de-AT'])).toBe('de');
    expect(matchLocale(['ja', 'zh-CN'])).toBe('en');
    expect(matchLocale([])).toBe('en');
  });

  it('accepts only the offered languages', () => {
    expect(LOCALES).toEqual(['en', 'hi', 'es', 'fr', 'de']);
    expect(isLocale('hi')).toBe(true);
    expect(isLocale('hi-IN')).toBe(false);
    expect(isLocale('xx')).toBe(false);
    expect(isLocale(undefined)).toBe(false);
  });

  it('names every language in its own language', () => {
    expect(Object.values(LANGUAGE_NAMES).map((n) => n.native)).toEqual(['English', 'हिन्दी', 'Español', 'Français', 'Deutsch']);
  });

  it('is ready for right-to-left languages', () => {
    for (const l of LOCALES) expect(directionOf(l)).toBe('ltr');
    expect(directionOf('ar')).toBe('rtl');
    expect(directionOf('he-IL')).toBe('rtl');
    expect(directionOf('ur')).toBe('rtl');
  });
});

describe('translation', () => {
  it('translates, interpolates and formats numbers in the language', () => {
    expect(createT('hi', hi)('nav.courses')).toBe('कोर्स');
    expect(createT('fr', fr)('catalogue.pageOf', { page: 2, pages: 5 })).toBe('page 2 sur 5');
    expect(createT('de', de)('contact.form.characters', { count: 1200, max: 1500 })).toBe('1.200 / 1.500 Zeichen');
    expect(createT('en', en)('contact.form.characters', { count: 1200, max: 1500 })).toBe('1,200 / 1,500 characters');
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

  it('falls back to English for a missing message, and never shows a raw key', () => {
    const partial: Translation = { nav: { courses: 'Cursos' } };
    const t = createT('es', partial);
    expect(t('nav.courses')).toBe('Cursos');
    expect(t('nav.tutors')).toBe('Tutors');
    expect(t('nonexistent.key' as MessageKey)).toBe('');
  });

  it('translates validation keys but leaves server messages as they are', () => {
    const t = createT('hi', hi);
    expect(t.maybe('validation.email')).toBe('मान्य ईमेल पता दर्ज करें');
    expect(t.maybe('Email already registered')).toBe('Email already registered');
    expect(t.maybe(undefined)).toBeUndefined();
    expect(t.has('validation.email')).toBe(true);
    expect(t.has('validation')).toBe(false);
  });

  it('loads each language’s dictionary, and English for anything else', async () => {
    for (const l of LOCALES) expect(await loadMessages(l)).toBeTruthy();
    expect(await loadMessages('hi')).toBe(hi);
  });
});

describe.each(Object.entries(DICTS))('%s dictionary', (code, dict) => {
  const own = flatten(dict);

  it('uses only keys that exist in English', () => {
    expect(Object.keys(own).filter((k) => !(k in EN))).toEqual([]);
  });

  it('translates every message, with none empty', () => {
    expect(Object.keys(EN).filter((k) => !(k in own) && !/\.(zero|one|two|few|many)$/.test(k))).toEqual([]);
    expect(Object.entries(own).filter(([, v]) => !v.trim())).toEqual([]);
  });

  it('keeps every placeholder of the English message', () => {
    const broken = Object.entries(own).filter(([k, v]) => k in EN && placeholders(v).join() !== placeholders(EN[k]).join());
    expect(broken).toEqual([]);
  });

  it('keeps the official brand name untranslated', () => {
    expect(own['common.brand']).toBe('Global Online Education');
    expect(own['meta.homeTitle'].startsWith('Global Online Education | ')).toBe(true);
    expect(Object.values(own).some((v) => v.includes('Online Global Education'))).toBe(false);
  });

  if (code === 'hi') {
    it('is written in Devanagari script', () => {
      expect(own['home.title']).toMatch(/[ऀ-ॿ]/);
      expect(own['validation.password']).toMatch(/[ऀ-ॿ]/);
    });
  }
});

describe('social links', () => {
  it('shows no account until a verified URL is configured', () => {
    expect(SOCIAL_LINKS.every((l) => l.url === null)).toBe(true);
    expect(publishedSocialLinks()).toEqual([]);
  });

  it('shows only https addresses on the platform’s own domain', () => {
    const links: SocialLink[] = [
      { platform: 'linkedin', label: 'LinkedIn', url: 'https://www.linkedin.com/company/example' },
      { platform: 'facebook', label: 'Facebook', url: 'http://www.facebook.com/example' },
      { platform: 'instagram', label: 'Instagram', url: 'https://instagram.com.evil.example/x' },
      { platform: 'youtube', label: 'YouTube', url: 'https://www.youtube.com/' },
      { platform: 'facebook', label: 'Facebook', url: '#' },
      { platform: 'youtube', label: 'YouTube', url: 'javascript:alert(1)' },
    ];
    expect(publishedSocialLinks(links).map((l) => l.url)).toEqual(['https://www.linkedin.com/company/example']);
  });
});
