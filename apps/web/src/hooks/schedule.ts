'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useApi } from '@/components/query';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { failed, waiting } from '@/hooks/tutor';
import type { AvailabilityOverview, Slot } from '@/lib/schedule';

const ME = '/tutors/me';
const BASE = `${ME}/availability`;

/** The tutor's own availability, exceptions, leave and preferences. The API scopes it to the signed-in tutor. */
export function useAvailability() {
  const q = useApi<AvailabilityOverview>(BASE);
  return {
    data: q.data, loading: waiting(q), error: failed(q) ? (q.error as Error | null) : null, retry: () => void q.refetch(),
    // A 404 here means the account has no teaching profile; the API does not check the role (see the gap report).
    noProfile: q.isError && (q.error as { status?: number } | null)?.status === 404,
  };
}

/** Open slots for an exact date range, converted by the API into the viewer's time zone. */
export function useSlots(from: string, to: string, tz: string, enabled: boolean) {
  const path = enabled ? `${BASE}/slots?fromDate=${from}&toDate=${to}&viewerTimezone=${encodeURIComponent(tz)}` : null;
  const q = useApi<{ slots: Slot[] }>(path);
  return { slots: q.data?.slots ?? [], loading: !!path && waiting(q), error: failed(q) ? (q.error as Error | null) : null, retry: () => void q.refetch() };
}

const send = <T>(method: string, path: string, body?: unknown) => api<T>(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });

/** A write: the caller shows success only after the API answers; every cached availability read is then refreshed. */
function useAvailabilityWrite<TArg, TResult>(run: (arg: TArg) => Promise<TResult>) {
  const client = useQueryClient();
  const { user } = useSession();
  return useMutation({
    mutationFn: run,
    onSuccess: () => {
      void client.invalidateQueries({
        predicate: (q) => {
          const [uid, path] = q.queryKey as [string | undefined, unknown];
          // Leave and preferences are written under /tutors/me but read back through the availability overview
          return uid === user?.id && typeof path === 'string' && path.startsWith(BASE);
        },
      });
    },
  });
}

export const useCreateRule = () => useAvailabilityWrite((body: unknown) => send(`POST`, `${BASE}/rules`, body));
export const useUpdateRule = () => useAvailabilityWrite((a: { id: string; body: unknown }) => send('PUT', `${BASE}/rules/${a.id}`, a.body));
export const useDeactivateRule = () => useAvailabilityWrite((id: string) => send('DELETE', `${BASE}/rules/${id}`));
export const useCreateException = () => useAvailabilityWrite((body: unknown) => send('POST', `${BASE}/exceptions`, body));
export const useUpdateException = () => useAvailabilityWrite((a: { id: string; body: unknown }) => send('PUT', `${BASE}/exceptions/${a.id}`, a.body));
export const useDeleteException = () => useAvailabilityWrite((id: string) => send('DELETE', `${BASE}/exceptions/${id}`));
export const useRequestLeave = () => useAvailabilityWrite((body: { startDate: string; endDate: string; leaveReason: string }) => send('POST', `${ME}/leave-requests`, body));
export const useCancelLeave = () => useAvailabilityWrite((id: string) => send('POST', `${ME}/leave-requests/${id}/cancel`));
export const useSavePreferences = () => useAvailabilityWrite((body: unknown) => send('PUT', `${ME}/scheduling-preferences`, body));
