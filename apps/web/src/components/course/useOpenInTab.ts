'use client';

import { useMutation } from '@tanstack/react-query';
import { safeUrl } from '@/lib/course';

/** Asks for a link at click time and opens it in a new tab. */
export function useOpenInTab(getUrl: () => Promise<string | null | undefined>) {
  const request = useMutation({
    mutationFn: async (tab: Window | null) => {
      try {
        const url = safeUrl(await getUrl());
        if (!url) throw new Error('This file is no longer available.');
        if (!tab) throw new Error('Your browser blocked the new tab. Allow pop-ups for this site and try again.');
        tab.location.replace(url);
      } catch (error) {
        tab?.close();
        throw error;
      }
    },
  });
  return {
    busy: request.isPending,
    error: request.error?.message ?? null,
    open: () => {
      // Opened during the click, or the browser would block it after the request returns.
      const tab = window.open('', '_blank');
      if (tab) tab.opener = null;
      request.mutate(tab);
    },
  };
}
