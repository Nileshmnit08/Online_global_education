'use client';

import { useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from 'react';
import { DEFAULT_LOCALE, directionOf, LOCALE_COOKIE, LOCALE_COOKIE_MAX_AGE, normalizeLocale, type Locale } from './config';
import { loadMessages } from './messages';
import { en } from './messages/en';
import { createT, type T, type Translation } from './translate';

interface I18n {
  t: T;
  locale: Locale;
  /** Switches language: remembered in a cookie, updates client state immediately, and refreshes server components. */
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
  const [activeLocale, setActiveLocale] = useState<Locale>(locale);
  const [activeMessages, setActiveMessages] = useState<Translation>(messages);
  const [loadingDict, setLoadingDict] = useState(false);
  const switchSeq = useRef(0);

  // Sync from server props when a navigation or router.refresh() delivers the matching locale.
  useEffect(() => {
    setActiveLocale(locale);
    setActiveMessages(messages);
  }, [locale, messages]);

  const t = useMemo(() => createT(activeLocale, activeMessages), [activeLocale, activeMessages]);

  // Keep <html lang dir> synchronized with the active client locale.
  useEffect(() => {
    document.documentElement.lang = activeLocale;
    document.documentElement.dir = directionOf(activeLocale);
  }, [activeLocale]);

  const setLocale = useCallback((rawNext: Locale) => {
    const next = normalizeLocale(rawNext);
    const seq = ++switchSeq.current;
    rememberLocale(next);
    document.documentElement.lang = next;
    document.documentElement.dir = directionOf(next);
    listeners.forEach((listener) => listener(next));
    setLoadingDict(true);

    void loadMessages(next)
      .then((dict) => {
        if (switchSeq.current !== seq) return;
        setActiveLocale(next);
        setActiveMessages(dict);
        startTransition(() => router.refresh());
      })
      .finally(() => {
        if (switchSeq.current === seq) setLoadingDict(false);
      });
  }, [router]);

  const value = useMemo(
    () => ({ t, locale: activeLocale, setLocale, changing: changing || loadingDict }),
    [t, activeLocale, setLocale, changing, loadingDict],
  );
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
