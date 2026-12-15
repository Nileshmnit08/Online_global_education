import { normalizeLocale, type Locale } from '../config';
import type { Translation } from '../translate';
import { en } from './en';

const LOADERS: Record<string, () => Promise<Translation>> = {
  en: async () => en,
  hi: () => import('./hi').then((m) => m.hi),
  es: () => import('./es').then((m) => m.es),
  fr: () => import('./fr').then((m) => m.fr),
  de: () => import('./de').then((m) => m.de),
  ar: () => import('./ar').then((m) => m.ar),
  'zh-Hans': () => import('./zh-Hans').then((m) => m.zhHans),
  'zh-CN': () => import('./zh-Hans').then((m) => m.zhHans),
  'zh-Hant': () => import('./zh-Hant').then((m) => m.zhHant),
  'zh-TW': () => import('./zh-Hant').then((m) => m.zhHant),
  'zh-HK': () => import('./zh-Hant').then((m) => m.zhHant),
  zh: () => import('./zh-Hans').then((m) => m.zhHans),
  ja: () => import('./ja').then((m) => m.ja),
  pt: () => import('./pt').then((m) => m.pt),
  bn: () => import('./bn').then((m) => m.bn),
  ta: () => import('./ta').then((m) => m.ta),
  ur: () => import('./ur').then((m) => m.ur),
};

const dictCache = new Map<string, Promise<Translation>>();

function resolveLoaderKey(locale: string): string {
  if (LOADERS[locale]) return locale;
  const canonical = normalizeLocale(locale);
  if (LOADERS[canonical]) return canonical;
  const base = canonical.split('-')[0];
  if (LOADERS[base]) return base;
  return 'en';
}

export function loadMessages(locale: Locale): Promise<Translation> {
  const key = resolveLoaderKey(locale);
  const cached = dictCache.get(key);
  if (cached) return cached;
  const promise = LOADERS[key]();
  dictCache.set(key, promise);
  return promise;
}
