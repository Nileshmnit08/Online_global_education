'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useApi } from '@/components/query';
import { api } from '@/lib/api';
import { listPath, type AdminCourse, type AdminCourseList, type AssignableTutor, type CourseOptions, type CourseSummary, type ListFilters } from '@/lib/courseAdmin';

const fresh = { refetchOnMount: 'always' } as const;

export const useCourseSummary = () => useApi<CourseSummary>('/admin/courses/summary', fresh);
export const useCourseOptions = () => useApi<CourseOptions>('/admin/courses/options', fresh);
export const useAssignableTutors = () => useApi<AssignableTutor[]>('/admin/courses/tutors', fresh);
export const useAdminCourses = (filters: ListFilters) => useApi<AdminCourseList>(listPath(filters), fresh);
/** Every course that can be picked as a prerequisite, up to the API's page maximum. */
export const usePrerequisiteCandidates = () => useApi<AdminCourseList>('/admin/courses?limit=100', fresh);
export const useAdminCourse = (courseId: string) => useApi<AdminCourse>(`/admin/courses/${encodeURIComponent(courseId)}`, fresh);

export interface CourseEnrolmentRecords {
  items: { id: string; studentName: string; studentEmail: string | null; status: string; source: string; enrolledAt: string; endedAt: string | null }[];
  total: number;
}
export const useCourseEnrolmentRecords = (courseId: string, page: number, limit: number) =>
  useApi<CourseEnrolmentRecords>(`/admin/courses/${encodeURIComponent(courseId)}/enrolments?page=${page}&limit=${limit}`, fresh);

export interface Change { path: string; method?: 'POST' | 'PUT' | 'PATCH' | 'DELETE'; body?: unknown }

/** Any admin write. Everything cached is refetched afterwards, so lists and counts stay truthful. */
export function useCourseChange() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ path, method = 'POST', body }: Change) =>
      api<{ id: string }>(path, { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }),
    onSettled: () => client.invalidateQueries(),
  });
}
