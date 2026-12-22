'use client';

import { useQueries, useQuery } from '@tanstack/react-query';
import { useApi } from '@/components/query';
import { api } from '@/lib/api';
import type { ContentTree, CourseMeta, Outline } from '@/lib/course';
import { useSession } from '@/lib/session';
import type {
  Assignment, CourseEnrolment, Examination, LearningCourse, LearningEvent, PlannerEvent,
} from '@/lib/student';

// Every path is a "me" endpoint: the API takes the student from the token, never from the browser.
// Sections refetch on every visit, so a submission or completed lesson shows on return.
const fresh = { refetchOnMount: 'always' } as const;

export const useLearningCourses = () => useApi<LearningCourse[]>('/learning/courses', fresh);
export const useCourseEnrolments = () => useApi<CourseEnrolment[]>('/enrolments/me/courses', fresh);
export const useAssignments = () => useApi<Assignment[]>('/students/me/assignments', fresh);
export const useExaminations = () => useApi<Examination[]>('/students/me/examinations', fresh);
export const useLearningHistory = () => useApi<LearningEvent[]>('/learning/history', fresh);
export const usePlannerActivity = () => useApi<{ events: PlannerEvent[] }>('/students/me/learning-activity', fresh);

/**
 * Subject, level and hours per enrolled course. The learning list now carries them, so this reads the same
 * cached list (no refetch of its own) instead of asking for each course separately, which was one request
 * per enrolled course on every student page.
 */
export function useCourseSubjects(courseIds: string[] = []) {
  const { user } = useSession();
  const list = useApi<LearningCourse[]>('/learning/courses');
  const byId = new Map((list.data ?? []).map((c) => [c.courseId, c]));
  // A course the student is no longer enrolled in is not in that list (an old assignment, say): only those are asked for.
  // A list item without subjectName comes from an older API reply: it is asked for the same way.
  const missing = list.data
    ? [...new Set([...courseIds, ...list.data.map((c) => c.courseId)])].filter((id) => byId.get(id)?.subjectName === undefined)
    : [];
  const extra = useQueries({
    queries: missing.map((id) => ({
      queryKey: [user?.id, `/courses/${id}`],
      queryFn: ({ signal }) => api<CourseMeta>(`/courses/${id}`, { signal }),
      enabled: !!user,
    })),
  });
  const metaOf = (courseId: string): CourseMeta | undefined => {
    const c = byId.get(courseId);
    if (c && c.subjectName !== undefined) return { courseName: c.courseName, subjectName: c.subjectName ?? null, educationLevelName: c.educationLevelName ?? null, estimatedHours: c.estimatedHours ?? 0 };
    return extra[missing.indexOf(courseId)]?.data;
  };
  return {
    loading: list.isPending || extra.some((r) => r.isPending),
    failed: [...(list.isError ? [list] : []), ...extra.filter((r) => r.isError)],
    metaOf,
    subjectOf: (courseId: string) => metaOf(courseId)?.subjectName,
  };
}

export const useOutline = (courseId: string | null) =>
  useApi<Outline>(courseId && `/learning/courses/${encodeURIComponent(courseId)}/outline`, fresh);

/** Lesson resources of a course, for listing. Files are opened through a separate, fresh request. */
export function useContentTree(courseId: string) {
  const { status, user } = useSession();
  const id = encodeURIComponent(courseId);
  return useQuery({
    queryKey: [user?.id, 'content', courseId],
    // /courses/{id}/content is a public route: an expired token is silently treated as signed out
    // and the materials vanish. The protected call first renews the token and checks enrolment.
    queryFn: async () => {
      await api(`/learning/progress/courses/${id}`);
      return api<ContentTree>(`/courses/${id}/content`);
    },
    enabled: status === 'authenticated',
    ...fresh,
  });
}

export function useCourseName() {
  const courses = useLearningCourses();
  return (courseId: string | null) => courses.data?.find((c) => c.courseId === courseId)?.courseName ?? null;
}
