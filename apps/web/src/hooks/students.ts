'use client';

import { useApi } from '@/components/query';
import { failed, useTutorCourses, useTutorSubmissions, waiting } from '@/hooks/tutor';
import { ApiError } from '@/lib/api';
import { rosterPath, workOf, type RosterFilter, type StudentDetail } from '@/lib/students';
import type { RosterPage } from '@/lib/tutor';

/** One student's figures. The API refuses a student outside the tutor's courses (403), so this is also the access check. */
export function useStudentDetail(studentId: string) {
  const q = useApi<StudentDetail>(`/analytics/tutors/me/students/${studentId}`);
  const err = failed(q) ? (q.error as Error | null) : null;
  return {
    data: q.data, loading: waiting(q), error: err, status: err instanceof ApiError ? err.status : 0,
    retry: () => void q.refetch(),
  };
}

/**
 * One page of the tutor's students, searched, filtered and ordered by the API. The previous page stays on screen
 * while the next one loads, so paging or filtering never blanks the table; it is released once the new one arrives.
 */
export function useRosterPage(f: RosterFilter, page: number) {
  // Pages nobody is looking at are dropped after half a minute rather than kept for the default five minutes.
  const q = useApi<RosterPage>(rosterPath(f, page), { keepPrevious: true, gcTime: 30_000 });
  return {
    data: q.data, refreshing: q.isPlaceholderData, loading: waiting(q),
    error: failed(q) ? (q.error as Error | null) : null,
    retry: () => void q.refetch(),
  };
}

/** This student's submissions on the tutor's own assignments. */
export function useStudentWork(studentId: string) {
  const w = useTutorSubmissions();
  const courses = useTutorCourses();
  return {
    loading: w.loading, failed: w.failed, truncated: w.truncated, retry: w.retry,
    rows: workOf(w.rows, studentId), courseName: (id: string) => courses.rows.find((r) => r.courseId === id)?.detail?.courseName ?? null,
    courseIds: [...courses.learnersByCourse].filter(([, ids]) => ids.includes(studentId)).map(([id]) => id),
    allRows: w.rows,
  };
}
