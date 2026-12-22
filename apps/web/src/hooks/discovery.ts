'use client';

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useApi } from '@/components/query';
import { api } from '@/lib/api';
import { cataloguePath, tutorsOf, type Catalogue, type CatalogueCourse, type CourseContent, type CourseTutor, type Filters, type Subject } from '@/lib/discovery';
import { useSession } from '@/lib/session';

// The catalogue, course, content, subject and tutor-search routes are public in the API. These pages
// sit behind the student portal guard all the same, and enrolment requires the signed-in token.

/** The previous page stays on screen while the next one loads. */
export function useCatalogue(filters: Filters) {
  const { status, user } = useSession();
  const path = cataloguePath(filters);
  return useQuery({
    queryKey: [user?.id, path],
    queryFn: ({ signal }) => api<Catalogue>(path, { signal }),
    enabled: status === 'authenticated',
    placeholderData: keepPreviousData,
  });
}

/** One request for every subject (the API's page maximum is 100), not one per card. */
export const useSubjects = () => useApi<{ items: Subject[] }>('/academic/subjects?limit=100');

/**
 * Published tutors, each with the courses they are linked to, so one request serves every card.
 * The API returns at most 50 and records a search event each time, so the answer is kept for a while.
 */
export function useTutors(courseId?: string) {
  const { status, user } = useSession();
  const path = `/discovery/tutors/search?limit=50${courseId ? `&courseId=${encodeURIComponent(courseId)}` : ''}`;
  return useQuery({
    queryKey: [user?.id, path],
    queryFn: ({ signal }) => api<{ tutors: CourseTutor[]; total: number }>(path, { signal }),
    enabled: status === 'authenticated',
    staleTime: 5 * 60_000,
  });
}

/** Tutor names for course cards. Undefined until the answer arrives, so nothing is claimed early. */
export function useTutorNames() {
  const tutors = useTutors();
  return (courseId: string) => tutors.data && (tutorsOf(tutors.data.tutors, courseId).map((t) => t.displayName).join(', ') || 'Not listed');
}

export const useCourse = (courseId: string) => useApi<CatalogueCourse>(`/courses/${encodeURIComponent(courseId)}`);

export const useCourseContent = (courseId: string | null) =>
  useApi<CourseContent>(courseId && `/courses/${encodeURIComponent(courseId)}/content`);

/** Everything that changes when an enrolment is made or cancelled. */
function useRefreshEnrolments() {
  const client = useQueryClient();
  return () =>
    client.invalidateQueries({
      predicate: (q) => ['/enrolments/me/courses', '/learning/courses', '/learning/progress/summary'].includes(q.queryKey[1] as string),
    });
}

export function useEnrol(courseId: string) {
  return useMutation({
    mutationFn: () => api('/enrolments/courses', { method: 'POST', body: JSON.stringify({ courseId }) }),
    // Also on failure: "already enrolled" means the cached list is out of date.
    onSettled: useRefreshEnrolments(),
  });
}

export function useCancelEnrolment(enrolmentId: string) {
  return useMutation({
    mutationFn: () => api(`/enrolments/courses/${encodeURIComponent(enrolmentId)}/cancel`, { method: 'POST' }),
    onSettled: useRefreshEnrolments(),
  });
}
