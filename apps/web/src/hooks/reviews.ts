'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useApi } from '@/components/query';
import { api, ApiError } from '@/lib/api';
import { useSession } from '@/lib/session';
import { failed, useTutorCourses, useTutorSubmissions, waiting } from '@/hooks/tutor';
import { browserZone } from '@/lib/schedule';
import type { Reputation, TutorReview } from '@/lib/reviews';

const REVIEWS = '/tutors/me/reviews';
const REPUTATION = '/tutors/me/reputation';

/** The tutor's published reviews and the platform's reputation snapshot. The API shows a tutor nothing unpublished. */
export function useReviews() {
  const list = useApi<{ reviews: TutorReview[] }>(REVIEWS);
  const rep = useApi<Reputation>(REPUTATION);
  const err = failed(list) ? (list.error as Error | null) : null;
  return {
    reviews: list.data?.reviews, reputation: rep.data, repFailed: failed(rep) ? (rep.error as Error | null) : null,
    loading: waiting(list), error: err, status: err instanceof ApiError ? err.status : 0,
    tz: browserZone(),
    retry: () => { void list.refetch(); void rep.refetch(); },
  };
}

/** Reviews plus what is needed for evaluation quality and course comparison, all from the tutor's own records. */
export function usePerformance() {
  const r = useReviews();
  const courses = useTutorCourses();
  const work = useTutorSubmissions();
  return { ...r, courses, work, workRows: work.loading || work.failed ? null : work.rows };
}

/** Sends or replaces the tutor's response. The page shows success only after the API answers. */
export function useRespond(reviewId: string, hasExisting: boolean) {
  const client = useQueryClient();
  const { user } = useSession();
  return useMutation({
    mutationFn: (responseText: string) => api<unknown>(`${REVIEWS}/${reviewId}/response`, { method: hasExisting ? 'PUT' : 'POST', body: JSON.stringify({ responseText }) }),
    onSuccess: () => {
      void client.invalidateQueries({ predicate: (q) => { const [uid, path] = q.queryKey as [string | undefined, unknown]; return uid === user?.id && typeof path === 'string' && path.startsWith('/tutors/me/re'); } });
    },
  });
}
