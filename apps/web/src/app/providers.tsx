'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { LocaleSync } from '@/i18n/sync';
import { isRetryableError, retryDelayMs } from '@/lib/errors';
import { SessionProvider } from '@/lib/session';

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            retry: (count, error) => count < 2 && isRetryableError(error),
            retryDelay: (attempt, error) => retryDelayMs(attempt, error),
          },
        },
      }),
  );
  return (
    <QueryClientProvider client={client}>
      <SessionProvider>
        <LocaleSync />
        {children}
      </SessionProvider>
    </QueryClientProvider>
  );
}
