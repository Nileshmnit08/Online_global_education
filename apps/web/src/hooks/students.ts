'use client';

import { useApi } from '@/components/query';
import { failed, useTutorCourses, useTutorLearners, useTutorStudentRecords, useTutorSubmissions, waiting } from '@/hooks/tutor';
import { ApiError } from '@/lib/api';
import { workOf, type StudentDetail } from '@/lib/students';

/** One student's figures. The API refuses a student outside the tutor's courses (403), so this is also the access check. */
export function useStudentDetail(studentId: string) {
  const q = useApi<StudentDetail>(`/analytics/tutors/me/students/${studentId}`);
  const err = failed(q) ? (q.error as Error | null) : null;
  return {
    data: q.data, loading: waiting(q), error: err, status: err instanceof ApiError ? err.status : 0,
    retry: () => void q.refetch(),
  };
}

/** The tutor's students, the courses they share, and the submissions needed to judge attention indicators. */
export function useRoster() {
  const learners = useTutorLearners();
  const courses = useTutorCourses();
  const work = useTutorSubmissions();
  const records = useTutorStudentRecords();
  const courseName = (id: string) => courses.rows.find((r) => r.courseId === id)?.detail?.courseName ?? records.data?.find((r) => r.courseId === id)?.courseTitle ?? 'Course';
  return {
    learners: learners.data, courses, work, records: records.data,
    recordsFailed: failed(records),
    // Without every submission an indicator could be wrong, so none is judged until all have loaded
    workRows: work.loading || work.failed ? null : work.rows,
    loading: waiting(learners) || courses.loading || waiting(records),
    error: failed(learners) ? (learners.error as Error | null) : null,
    courseName,
    retry: () => { void learners.refetch(); void records.refetch(); courses.retry(); work.retry(); },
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
