'use client';

import { useQueries } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useApi } from '@/components/query';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import {
  submissionRows, type CourseDetail, type CourseLearners, type DashboardSummary, type CourseRow, type Learner, type TutorAssignment,
  type TutorProfileData, type TutorStudentRecord, type TutorSubmission, type TutorWorkspaceCourse,
} from '@/lib/tutor';

export const TUTOR_PROFILE = '/tutors/me/profile';
export const TUTOR_STUDENTS = '/analytics/tutors/me/students';
export const TUTOR_ASSIGNMENTS = '/assignments';
export const TUTOR_COURSES = '/tutors/me/courses';
export const TUTOR_COURSE_LEARNERS = '/analytics/tutors/me/course-learners';
export const TUTOR_STUDENT_RECORDS = '/tutors/me/students';
export const TUTOR_SUBMISSIONS = '/tutors/me/assignments/submissions';
export const TUTOR_DASHBOARD_SUMMARY = '/tutors/me/dashboard/summary';
export { TUTOR_ROSTER } from '@/lib/students';

/**
 * Counts and the few rows the dashboard shows, totalled by the API. The dashboard used to download every submission
 * and every enrolment record (about 19 MB for 1,000 students) to count and pick from them.
 */
export const useTutorDashboardSummary = () => useApi<DashboardSummary>(TUTOR_DASHBOARD_SUMMARY);

/** Reading /tutors/me/profile creates a draft profile for a tutor who has none. */
export const useTutorProfile = () => useApi<TutorProfileData>(TUTOR_PROFILE);
export const useAccountBasics = () => useApi<{ email: string; mobileNumber: string | null; emailVerified: boolean; mobileVerified: boolean; profile: { firstName: string | null; lastName: string | null; displayName: string | null; preferredLanguage?: string | null; countryCode?: string | null } | null }>('/users/me/profile');
export const useTutorLearners = () => useApi<Learner[]>(TUTOR_STUDENTS);
export const useTutorAssignmentList = () => useApi<TutorAssignment[]>(TUTOR_ASSIGNMENTS);

/** Waiting for a first answer. A query that has already failed is not loading, even while it is being retried. */
export const waiting = (q: { data: unknown; errorUpdateCount: number }) => q.data === undefined && q.errorUpdateCount === 0;
export const failed = (q: { data: unknown; errorUpdateCount: number }) => q.data === undefined && q.errorUpdateCount > 0;

/** Many GETs at once, cached under the same keys `useApi` uses. */
export function useMany<T>(paths: string[]) {
  const { status, user } = useSession();
  const results = useQueries({
    queries: paths.map((path) => ({ queryKey: [user?.id, path], queryFn: ({ signal }) => api<T>(path, { signal }), enabled: status === 'authenticated' })),
  });
  return results;
}

/** Name, enrolment date and progress of each student on each of the tutor's courses. */
export const useTutorStudentRecords = () => useApi<TutorStudentRecord[]>(TUTOR_STUDENT_RECORDS);

/** The card fields of a course, taken from the tutor's course list. */
const listDetail = (c: TutorWorkspaceCourse | undefined): CourseDetail | null =>
  c ? { id: c.courseId, courseName: c.title, shortDescription: c.shortDescription ?? null, subjectName: c.subjectName ?? null, educationLevelName: c.educationLevelName ?? null, difficultyLevel: c.difficultyLevel ?? null, status: c.status } : null;

/**
 * The courses the API says this tutor is assigned to (the same rule it enforces), with detail and learner counts.
 * `withLearners: false` skips the per-course student-id lists (hundreds of KB for a large tutor); each course's
 * learnerCount then comes from the course list's own `enrolledCount` (the same enrolment statuses), and
 * `learnersByCourse` stays empty. A page that needs to know WHICH students are on a course asks for them.
 */
export function useTutorCourses({ withLearners = true }: { withLearners?: boolean } = {}) {
  const list = useApi<TutorWorkspaceCourse[]>(TUTOR_COURSES);
  const ids = useMemo(() => (list.data ?? []).map((c) => c.courseId), [list.data]);
  // The list already carries what a course card shows, so nothing fetches each course separately
  // (that was one extra request, and about fifteen database queries, per course on every tutor page).
  // One request for every course's learner count and student ids. This used to be one request per course
  // (about forty on a tutor with forty courses), which also tripped the API's per-minute request limit.
  const learners = useApi<{ courses: { courseId: string; learnerCount: number; studentIds: string[] }[] }>(withLearners ? TUTOR_COURSE_LEARNERS : null);
  const learnerSummary = useMemo(() => new Map((learners.data?.courses ?? []).map((c) => [c.courseId, c])), [learners.data]);
  const rows: CourseRow[] = ids.map((courseId, i) => ({ courseId, detail: listDetail(list.data?.[i]), learnerCount: learnerSummary.get(courseId)?.learnerCount ?? (withLearners ? null : list.data?.[i]?.enrolledCount ?? null), updatedAt: list.data?.[i]?.updatedAt ?? null, lessonCount: list.data?.[i]?.lessonCount, durationHours: list.data?.[i]?.estimatedDurationHours, moduleCount: list.data?.[i]?.moduleCount, workingVersionStatus: list.data?.[i]?.workingVersionStatus, contentLessons: list.data?.[i]?.contentLessons, lessonsWithContent: list.data?.[i]?.lessonsWithContent }));
  const learnersByCourse = new Map<string, string[]>(ids.flatMap((id) => { const s = learnerSummary.get(id); return s ? [[id, s.studentIds] as [string, string[]]] : []; }));
  return {
    list, rows, learnersByCourse,
    loading: waiting(list) || (withLearners && waiting(learners)),
    failed: failed(list) ? (list.error?.message ?? 'Your courses could not be loaded.') : withLearners && failed(learners) ? 'Some course details could not be loaded.' : '',
    retry: () => { void list.refetch(); void learners.refetch(); },
  };
}

/**
 * Submissions across the tutor's own assignments. Two requests however many assignments there are, and they run
 * together: this used to be the assignment list followed by one request per assignment (up to thirty-one).
 */
export function useTutorSubmissions() {
  const list = useTutorAssignmentList();
  const subs = useApi<TutorSubmission[]>(TUTOR_SUBMISSIONS);
  const assignments = useMemo(() => (list.data ?? []).filter((a) => a.status !== 'DRAFT' && a.status !== 'CANCELLED'), [list.data]);
  const rows = useMemo(() => {
    const byAssignment = new Map<string, TutorSubmission[]>();
    // Push, not copy: re-spreading the growing list for every submission was quadratic (tens of thousands of copies).
    for (const s of subs.data ?? []) { const list = byAssignment.get(s.assignmentId); if (list) list.push(s); else byAssignment.set(s.assignmentId, [s]); }
    return submissionRows(assignments, byAssignment);
  }, [assignments, subs.data]);
  return {
    list, assignments, rows,
    truncated: false,
    loading: waiting(list) || waiting(subs),
    failed: failed(list) ? (list.error?.message ?? 'Assignments could not be loaded.') : failed(subs) ? 'Submissions could not be loaded.' : '',
    retry: () => { void list.refetch(); void subs.refetch(); },
  };
}

