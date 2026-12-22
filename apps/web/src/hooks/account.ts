'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CATALOGUE_STALE_MS, useApi } from '@/components/query';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import type {
  AcademicContext, AccountProfile, AppNotification, LearningPreferences, PreferenceRow, SecurityEvent, StudentAssignedTutor, UserPreferences,
} from '@/lib/account';

// Every path is a "me" endpoint: the API takes the student from the token, never from the browser.
const fresh = { refetchOnMount: 'always' } as const;

export const PROFILE_PATH = '/students/me/profile';
export const NOTIFICATIONS_PATH = '/students/me/notifications';
/** The count alone, for the header badge: the inbox is only read where it is shown. */
export const UNREAD_COUNT_PATH = `${NOTIFICATIONS_PATH}/unread-count`;
export const NOTIFICATION_PREFS_PATH = '/students/me/notification-preferences';
export const USER_PREFS_PATH = '/users/me/preferences';
export const LEARNING_PREFS_PATH = '/students/me/learning-preferences';

export const useAccountProfile = () => useApi<AccountProfile>(PROFILE_PATH, fresh);
export const useAcademicContexts = () => useApi<AcademicContext[]>('/students/me/academic-contexts', fresh);
export const useAssignedTutors = () => useApi<StudentAssignedTutor[]>('/students/me/tutors', fresh);
export const useUserPreferences = () => useApi<UserPreferences>(USER_PREFS_PATH, fresh);
export const useLearningPreferences = () => useApi<LearningPreferences>(LEARNING_PREFS_PATH, fresh);
export const useNotifications = () => useApi<{ notifications: AppNotification[]; unreadCount: number; total?: number }>(NOTIFICATIONS_PATH, fresh);
export const useNotificationPreferences = () => useApi<{ preferences: PreferenceRow[] }>(NOTIFICATION_PREFS_PATH, fresh);
export const useSecurityEvents = () => useApi<SecurityEvent[]>('/identity/password/security-events', fresh);
type Country = { isoCode2: string; name: string };

/**
 * Countries from the academic catalogue, when there is a choice to offer. A catalogue of one country would make a list
 * that only that country's residents could use, so the forms then keep their country-code box.
 */
export const useCountries = () => {
  const query = useApi<{ items?: Country[] } | Country[]>('/academic/countries?limit=100', { staleTime: CATALOGUE_STALE_MS });
  const list = (Array.isArray(query.data) ? query.data : query.data?.items) ?? [];
  return { data: list.length > 1 ? list : [] };
};

/** Writes through the API, then refetches what the write may have changed. Nothing is shown as saved before that. */
function useWrite<TBody, TResult>(send: (body: TBody) => Promise<TResult>, invalidate: string[]) {
  const client = useQueryClient();
  const { user } = useSession();
  return useMutation({
    mutationFn: send,
    onSuccess: async () => {
      await Promise.all(invalidate.map((path) => client.invalidateQueries({ queryKey: [user?.id, path] })));
    },
  });
}

const put = <T>(path: string, body: unknown) => api<T>(path, { method: 'PUT', body: JSON.stringify(body) });
const post = <T>(path: string, body?: unknown) => api<T>(path, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) });

export const useSaveProfile = () => useWrite((patch: Record<string, string>) => put<unknown>(PROFILE_PATH, patch), [PROFILE_PATH, '/users/me/profile', '/users/me/completion']);
export const useSaveUserPreferences = () => useWrite((body: Partial<UserPreferences>) => put<UserPreferences>(USER_PREFS_PATH, body), [USER_PREFS_PATH]);
export const useSaveLearningPreferences = () => useWrite((body: Partial<LearningPreferences>) => put<LearningPreferences>(LEARNING_PREFS_PATH, body), [LEARNING_PREFS_PATH]);
export const useSaveNotificationPreferences = () => useWrite((preferences: PreferenceRow[]) => put<{ preferences: PreferenceRow[] }>(NOTIFICATION_PREFS_PATH, { preferences }), [NOTIFICATION_PREFS_PATH]);
export const useUploadPhoto = () => useWrite((body: { mimeType: string; contentBase64: string }) => post<{ fileId: string }>('/users/me/profile-photo', body), [PROFILE_PATH, '/users/me/profile']);
export const useRemovePhoto = () => useWrite(() => api<{ removed: true }>('/users/me/profile-photo', { method: 'DELETE' }), [PROFILE_PATH, '/users/me/profile']);

export const markRead = (id: string, read: boolean) => post<AppNotification>(`${NOTIFICATIONS_PATH}/${encodeURIComponent(id)}/${read ? 'read' : 'unread'}`);
export const markAllRead = () => post<{ updatedCount: number; unreadCount: number }>(`${NOTIFICATIONS_PATH}/read-all`);
export const signOutEverywhere = () => post<unknown>('/identity/logout-all');
