'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useApi } from '@/components/query';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import type { ContentTree, CourseVersion, Resource } from '@/lib/course-content';
import type { CourseDetail, CourseLearners } from '@/lib/tutor';

export const useCourse = (courseId: string) => useApi<CourseDetail & { moduleCount?: number; lessonCount?: number; publishedVersionNumber?: number | null; courseCode?: string | null; languageCode?: string | null; estimatedHours?: number }>(`/courses/${courseId}`);
export const useVersions = (courseId: string) => useApi<CourseVersion[]>(`/courses/${courseId}/versions`);
export const useContentTree = (courseId: string, versionId: string | null) =>
  useApi<ContentTree>(versionId ? `/courses/${courseId}/content?versionId=${versionId}` : null);
export const usePublishedTree = (courseId: string) => useApi<ContentTree>(`/courses/${courseId}/content`);
export const useCourseLearners = (courseId: string) => useApi<CourseLearners>(`/analytics/tutors/me/courses/${courseId}`);
export const useMyResources = () => useApi<Resource[]>('/resources');
export const useCourseAssignments = (courseId: string) => useApi<{ id: string; title: string; status: string; dueAt: string | null }[]>(`/assignments?courseId=${courseId}`);

const send = <T>(method: string, path: string, body?: unknown) => api<T>(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });

/** One write: success is reported only after the API answers; every cached content read is then refreshed. */
function useContentWrite<TArg, TResult>(run: (arg: TArg) => Promise<TResult>) {
  const client = useQueryClient();
  const { user } = useSession();
  return useMutation({
    mutationFn: run,
    onSuccess: () => client.invalidateQueries({
      predicate: (q) => {
        const [uid, path] = q.queryKey as [string | undefined, unknown];
        return uid === user?.id && typeof path === 'string' && /^\/(courses|modules|lessons|resources)\b/.test(path);
      },
    }),
  });
}

export const useCreateDraft = (courseId: string) => useContentWrite((arg: { cloneFromVersionId?: string; changeSummary?: string }) => send<CourseVersion>('POST', `/courses/${courseId}/versions`, arg));
export const useCreateModule = (courseId: string) => useContentWrite((body: Record<string, unknown>) => send<{ id: string }>('POST', `/courses/${courseId}/modules`, body));
export const useUpdateModule = () => useContentWrite((arg: { id: string; body: Record<string, unknown> }) => send<unknown>('PATCH', `/modules/${arg.id}`, arg.body));
export const useDeleteModule = () => useContentWrite((id: string) => send<unknown>('DELETE', `/modules/${id}`));
export const useReorderModule = () => useContentWrite((arg: { id: string; sequenceNumber: number }) => send<unknown>('PATCH', `/modules/${arg.id}/reorder`, { sequenceNumber: arg.sequenceNumber }));
export const useCreateLesson = () => useContentWrite((arg: { moduleId: string; body: Record<string, unknown> }) => send<{ id: string }>('POST', `/modules/${arg.moduleId}/lessons`, arg.body));
export const useUpdateLesson = () => useContentWrite((arg: { id: string; body: Record<string, unknown> }) => send<unknown>('PATCH', `/lessons/${arg.id}`, arg.body));
export const useReorderLesson = () => useContentWrite((arg: { id: string; sequenceNumber: number }) => send<unknown>('PATCH', `/lessons/${arg.id}/reorder`, { sequenceNumber: arg.sequenceNumber }));
export const useSubmitVersionForReview = () => useContentWrite((arg: { versionId: string; notes?: string }) => send<unknown>('POST', `/content/${arg.versionId}/submit-review`, { contentType: 'VERSION', ...(arg.notes ? { notes: arg.notes } : {}) }));
export const useDeleteLesson = () => useContentWrite((id: string) => send<unknown>('DELETE', `/lessons/${id}`));
export const useAttachResource = () => useContentWrite((arg: { lessonId: string; resourceId: string }) => send<unknown>('POST', `/lessons/${arg.lessonId}/resources`, { resourceId: arg.resourceId, isDownloadable: false }));
export const useCreateLinkResource = () => useContentWrite((body: { title: string; externalUrl: string; description?: string; accessLevel: string; resourceType: string }) => send<Resource>('POST', '/resources/external', body));
export const useInitiateUpload = () => useContentWrite((body: { resourceType: string; title: string; description?: string; fileName: string; mimeType: string; fileSizeBytes: number; accessLevel: string }) => send<{ resource: Resource; upload: { uploadSessionId: string; storageKey: string; uploadUrl: string; expiresAt: string } }>('POST', '/resources/upload/initiate', body));
export const useCompleteUpload = () => useContentWrite((body: { resourceId: string; checksumSha256?: string }) => send<Resource>('POST', '/resources/upload/complete', body));
export const useDeleteResource = () => useContentWrite((id: string) => send<{ id: string; status: string }>('DELETE', `/resources/${id}`));
export const useDetachResource = () => useContentWrite((arg: { lessonId: string; resourceId: string }) => send<unknown>('DELETE', `/lessons/${arg.lessonId}/resources/${arg.resourceId}`));
export const useUpdateResource = () => useContentWrite((arg: { id: string; body: Record<string, unknown> }) => send<Resource>('PATCH', `/resources/${arg.id}`, arg.body));
