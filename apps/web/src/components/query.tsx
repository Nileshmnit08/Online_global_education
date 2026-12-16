'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { ErrorState, LoadingState } from './ui';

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

/** One place for the loading, error and ready states of a dashboard section. */
export function Query<T>({ query, children }: { query: ReturnType<typeof useApi<T>>; children: (data: T) => ReactNode }) {
  if (query.isError) return <ErrorState message={query.error.message} onRetry={() => void query.refetch()} />;
  if (query.data === undefined) return <LoadingState />;
  return <>{children(query.data)}</>;
}

/** A single number for a stat card: loading and failure never show as zero. */
export function figure<T>(query: ReturnType<typeof useApi<T>>, pick: (data: T) => ReactNode): ReactNode {
  if (query.isError) return <span title={query.error.message}>—</span>;
  return query.data === undefined ? '…' : pick(query.data);
}
