'use client';

import { useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useMemo, useTransition, type ReactNode } from 'react';
import { DEFAULT_LOCALE, directionOf, LOCALE_COOKIE, LOCALE_COOKIE_MAX_AGE, type Locale } from './config';
import { en } from './messages/en';
import { createT, type T, type Translation } from './translate';

interface I18n {
  t: T;
  locale: Locale;
  /** Switches language: remembered in a cookie, then the page is rendered again in that language. */
  setLocale: (next: Locale) => void;
  changing: boolean;
}

const I18nContext = createContext<I18n | null>(null);

/** The language a visitor chose themselves, if any (a browser guess is never stored). */
export function chosenLocale(): string | null {
  const match = document.cookie.match(new RegExp(`(?:^|; )${LOCALE_COOKIE}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
}

export function rememberLocale(locale: Locale) {
  document.cookie = `${LOCALE_COOKIE}=${encodeURIComponent(locale)}; path=/; max-age=${LOCALE_COOKIE_MAX_AGE}; samesite=lax`;
}

const listeners = new Set<(locale: Locale) => void>();
/** Called after a visitor chooses a language (the session uses it to save the choice to their profile). */
export function onLocaleChosen(listener: (locale: Locale) => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export function I18nProvider({ locale, messages, children }: { locale: Locale; messages: Translation; children: ReactNode }) {
  const router = useRouter();
  const [changing, startTransition] = useTransition();
  const t = useMemo(() => createT(locale, messages), [locale, messages]);

  // The server already rendered <html lang dir>; this keeps them right after a switch on the client.
  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = directionOf(locale);
  }, [locale]);

  const setLocale = useCallback((next: Locale) => {
    rememberLocale(next);
    listeners.forEach((listener) => listener(next));
    startTransition(() => router.refresh());
  }, [router]);

  const value = useMemo(() => ({ t, locale, setLocale, changing }), [t, locale, setLocale, changing]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

// Outside the provider (a component rendered on its own, as in a unit test) the interface is English.
const ENGLISH: I18n = { t: createT(DEFAULT_LOCALE, en), locale: DEFAULT_LOCALE, setLocale: () => {}, changing: false };

function useI18n(): I18n {
  return useContext(I18nContext) ?? ENGLISH;
}

export const useT = () => useI18n().t;
export function useLocale() {
  const { locale, setLocale, changing } = useI18n();
  return { locale, setLocale, changing };
}
