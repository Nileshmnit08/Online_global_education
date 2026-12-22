'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useEffect, useState, type ReactNode } from 'react';
import { Msg } from '@/i18n/msg';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { ErrorState, LoadingState, StaleBanner } from './ui';

/**
 * Subjects, pathways, levels and countries are the same for every user and change rarely, so a page that has them
 * does not ask again for ten minutes. Only used for those public lists, never for anything about the signed-in user.
 */
export const CATALOGUE_STALE_MS = 10 * 60_000;

/** `keepPrevious`: for a paged or filtered list, show the last answer until the next one arrives (one page, then replaced). */
export function useApi<T>(path: string | null, options?: { refetchOnMount?: 'always'; refetchInterval?: number; staleTime?: number; gcTime?: number; keepPrevious?: boolean }) {
  const { status, user } = useSession();
  const { keepPrevious, ...rest } = options ?? {};
  return useQuery({
    queryKey: [user?.id, path],
    queryFn: ({ signal }) => api<T>(path!, { signal }),
    enabled: status === 'authenticated' && !!path,
    ...(keepPrevious ? { placeholderData: keepPreviousData } : {}),
    ...rest,
  });
}

function SlowLoadingNotice({ children }: { children: ReactNode }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 5_000);
    return () => clearTimeout(timer);
  }, []);
  return (
    <div>
      {children}
      {slow && (
        <p role="status" className="mt-1 text-xs text-slate-500">
          <Msg k="errors.loadingLonger" />
        </p>
      )}
    </div>
  );
}

/** One place for the loading, error, stale-refresh and ready states of a dashboard section. */
export function Query<T>({
  query,
  loading,
  children,
}: {
  query: ReturnType<typeof useApi<T>>;
  loading?: ReactNode;
  children: (data: T) => ReactNode;
}) {
  // Preserve previously loaded data if a subsequent background or manual refresh fails.
  if (query.data !== undefined) {
    return (
      <>
        {query.isError && <StaleBanner onRefresh={() => void query.refetch()} isRefreshing={query.isFetching} />}
        {children(query.data)}
      </>
    );
  }
  if (query.isError) {
    return (
      <ErrorState
        message={query.error.message}
        error={query.error}
        onRetry={() => void query.refetch()}
        isRetrying={query.isFetching}
      />
    );
  }
  return <SlowLoadingNotice>{loading ?? <LoadingState />}</SlowLoadingNotice>;
}

/** A single number for a stat card: loading and failure never show as zero. */
export function figure<T>(query: ReturnType<typeof useApi<T>>, pick: (data: T) => ReactNode): ReactNode {
  if (query.isError) return <span title={query.error.message}>—</span>;
  return query.data === undefined ? '…' : pick(query.data);
}
