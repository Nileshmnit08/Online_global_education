'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { chosenLocale, onLocaleChosen, useLocale } from './client';
import { isLocale, type Locale } from './config';

type Profile = { profile: { preferredLanguage?: string | null } | null };

/**
 * Keeps a signed-in user's language in their profile (the existing preferredLanguage field), so it follows
 * them to other devices. A choice made on this device wins over the profile; with no choice here, the
 * profile's language is used. Failures are ignored: the language still works from the cookie.
 */
export function LocaleSync() {
  const { user } = useSession();
  const { locale, setLocale } = useLocale();
  const queryClient = useQueryClient();
  const userId = user?.id;
  const saved = useRef<string | null>(null);
  const current = useRef(locale);
  current.current = locale;

  useEffect(() => {
    if (!userId) return;
    let live = true;
    const save = (next: Locale) => {
      if (saved.current === next) return;
      saved.current = next;
      void api('/users/me/profile', { method: 'PUT', body: JSON.stringify({ preferredLanguage: next }) }).catch(() => { saved.current = null; });
    };
    // Shares the session's own profile request rather than asking twice.
    queryClient
      .fetchQuery({ queryKey: [userId, '/users/me/profile'], queryFn: ({ signal }) => api<Profile>('/users/me/profile', { signal }) })
      .then((data) => {
        if (!live) return;
        const stored = data?.profile?.preferredLanguage ?? null;
        saved.current = stored;
        const chosen = chosenLocale();
        if (isLocale(chosen)) save(chosen);
        else if (isLocale(stored) && stored !== current.current) setLocale(stored);
      })
      .catch(() => {});
    const stop = onLocaleChosen(save);
    return () => {
      live = false;
      stop();
    };
  }, [userId, queryClient, setLocale]);

  return null;
}
