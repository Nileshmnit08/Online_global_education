import { cookies, headers } from 'next/headers';
import { cache } from 'react';
import { DEFAULT_LOCALE, isLocale, LOCALE_COOKIE, matchLocale, parseAcceptLanguage, type Locale } from './config';
import { loadMessages } from './messages';
import { createT } from './translate';

/** A visitor's chosen language, else the browser's preferred one we offer, else English. */
export const getLocale = cache(async (): Promise<Locale> => {
  const chosen = (await cookies()).get(LOCALE_COOKIE)?.value;
  if (isLocale(chosen)) return chosen;
  try {
    return matchLocale(parseAcceptLanguage((await headers()).get('accept-language')));
  } catch {
    return DEFAULT_LOCALE;
  }
});

/** The translator for server components and metadata. */
export const getT = cache(async () => {
  const locale = await getLocale();
  return createT(locale, await loadMessages(locale));
});
