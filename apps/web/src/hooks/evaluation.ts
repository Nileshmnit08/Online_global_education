'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useApi } from '@/components/query';
import { api, ApiError } from '@/lib/api';
import { useSession } from '@/lib/session';
import { failed, TUTOR_DASHBOARD_SUMMARY, TUTOR_ROSTER, TUTOR_SUBMISSIONS, useMany, useTutorSubmissions, waiting } from '@/hooks/tutor';
import type { CourseDetail, SubmissionEvaluation, TutorAssignment, TutorSubmission } from '@/lib/tutor';

/** Names for the courses of the tutor's assignments. A course the API will not describe stays unnamed. */
export function useCourseNames(courseIds: string[]) {
  const ids = useMemo(() => [...new Set(courseIds)].sort(), [courseIds.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps
  const results = useMany<CourseDetail>(ids.map((id) => `/courses/${id}`));
  const names = new Map(ids.flatMap((id, i) => (results[i]?.data ? [[id, results[i].data!.courseName] as [string, string]] : [])));
  return { names, nameOf: (id: string) => names.get(id) ?? null, ids };
}

/** Everything the evaluation screens list, from the tutor's own assignments. */
export function useEvaluationData() {
  const s = useTutorSubmissions();
  const courses = useCourseNames(s.assignments.map((a) => a.courseId));
  return { ...s, ...courses };
}

/**
 * One submission with its assignment and all attempts by the same student. The API needs the assignment id
 * for the detail read; it also re-checks on the server that the tutor may manage that assignment.
 */
export function useSubmission(assignmentId: string, submissionId: string) {
  const assignment = useApi<TutorAssignment>(`/assignments/${assignmentId}`);
  const detail = useApi<TutorSubmission>(`/assignments/${assignmentId}/submissions/${submissionId}`);
  const all = useApi<TutorSubmission[]>(`/assignments/${assignmentId}/submissions`);
  const course = useApi<CourseDetail>(assignment.data ? `/courses/${assignment.data.courseId}` : null);
  const firstError = [assignment, detail].find((q) => failed(q));
  return {
    assignment: assignment.data, submission: detail.data, attempts: all.data ?? [], attemptsFailed: all.isError, courseName: course.data?.courseName ?? null,
    loading: waiting(assignment) || waiting(detail),
    error: firstError ? (firstError.error as Error | null) : null,
    retry: () => { void assignment.refetch(); void detail.refetch(); void all.refetch(); },
  };
}

const send = <T>(method: string, path: string, body?: unknown) => api<T>(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });

/** A write: success is reported only after the API answers, then every cached assignment read is refreshed. */
function useAssignmentWrite<TArg, TResult>(run: (arg: TArg) => Promise<TResult>) {
  const client = useQueryClient();
  const { user } = useSession();
  return useMutation({
    mutationFn: run,
    // Not awaited: the refresh changes what the page shows (an evaluated submission has no form), and the
    // caller's own success handling must run first.
    onSuccess: () => {
      void client.invalidateQueries({
        predicate: (q) => {
          const [uid, path] = q.queryKey as [string | undefined, unknown];
          // The tutor-wide submissions list is a read of the same records, so a grade or a return must refresh it too.
          // The dashboard summary and the student list count the same records (pending evaluations, attention indicators).
          return uid === user?.id && typeof path === 'string' && (path.startsWith('/assignments') || path === TUTOR_SUBMISSIONS || path === TUTOR_DASHBOARD_SUMMARY || path.startsWith(TUTOR_ROSTER));
        },
      });
    },
  });
}

export const useEvaluate = (submissionId: string) =>
  useAssignmentWrite((body: { marksObtained: number; feedback?: string; privateNotes?: string; publish: true }) =>
    send<SubmissionEvaluation & { id: string }>('POST', `/assignments/submissions/${submissionId}/evaluate`, body));

export const useRequestRevision = (submissionId: string) =>
  useAssignmentWrite((revisionInstructions: string) =>
    send<{ submission: TutorSubmission; revision: { id: string } }>('POST', `/assignments/submissions/${submissionId}/return`, { revisionInstructions }));

// ------------------------------------------------------------------ file access

export interface ResourceAccess {
  id: string; title: string; mimeType: string | null; fileSizeBytes: number | null; scanStatus: string; externalUrl: string | null;
  signedDownload?: { downloadUrl: string; expiresAt: string };
}
/** Asks the API for a short-lived link at the moment of use. The link is never stored, shown or logged. */
export const requestFile = (resourceId: string) => api<ResourceAccess>(`/resources/${resourceId}`);
export const isApiError = (e: unknown): e is ApiError => e instanceof ApiError;
