'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { LocaleSync } from '@/i18n/sync';
import { ApiError } from '@/lib/api';
import { SessionProvider } from '@/lib/session';

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            // Retrying a 4xx cannot succeed, and a server too busy to answer in time is not helped by being asked again.
            // Other server and network faults are retried once.
            retry: (count, error) => count < 1 && !(error instanceof ApiError && (error.code === 'TIMEOUT' || (error.status >= 400 && error.status < 500))),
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
