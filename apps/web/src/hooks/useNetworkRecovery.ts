'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { isRetryableError } from '@/lib/errors';

/**
 * Tracks browser connectivity and safely refreshes only eligible failed queries
 * when the connection is restored, without reloading the page.
 */
export function useNetworkRecovery() {
  const queryClient = useQueryClient();
  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));

  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      void queryClient.refetchQueries({
        predicate: (query) => query.state.status === 'error' && isRetryableError(query.state.error),
      });
    };
    const onOffline = () => setIsOnline(false);

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [queryClient]);

  return isOnline;
}
