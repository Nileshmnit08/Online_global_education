import type { Locale } from '../config';
import type { Translation } from '../translate';
import { en } from './en';

// Each language is loaded only when it is used, so a page carries one dictionary, not five.
const LOADERS: Record<Locale, () => Promise<Translation>> = {
  en: async () => en,
  hi: () => import('./hi').then((m) => m.hi),
  es: () => import('./es').then((m) => m.es),
  fr: () => import('./fr').then((m) => m.fr),
  de: () => import('./de').then((m) => m.de),
};

export const loadMessages = (locale: Locale) => LOADERS[locale]();
