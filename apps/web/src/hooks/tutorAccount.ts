'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useApi } from '@/components/query';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import type { OwnAccount, PasswordValues } from '@/lib/tutorAccount';
import type { TeachingLanguage } from '@/lib/tutor';
import type { VerificationStatus } from '@/lib/tutorVerification';

// Every path is a "me" route: the API takes the tutor from the token, never from anything the browser sends.
export const TUTOR_PROFILE_PATH = '/tutors/me/profile';
export const OWN_ACCOUNT_PATH = '/users/me/profile';
const fresh = { refetchOnMount: 'always' } as const;

export const useOwnAccount = () => useApi<OwnAccount>(OWN_ACCOUNT_PATH, fresh);

const body = (method: string, data?: unknown) => ({ method, body: data === undefined ? undefined : JSON.stringify(data) });

/** Writes through the API, then refetches what the write may have changed. Nothing is reported as saved before that. */
function useWrite<TIn, TOut>(send: (input: TIn) => Promise<TOut>, invalidate: string[]) {
  const client = useQueryClient();
  const { user } = useSession();
  return useMutation({
    mutationFn: send,
    onSuccess: async () => {
      await Promise.all(invalidate.map((path) => client.invalidateQueries({ queryKey: [user?.id, path] })));
    },
  });
}

export const TUTOR_VERIFICATION_PATH = '/tutors/me/verification-status';
/** The latest status each time the page opens (a reviewer may have decided since), and never polled. */
export const useTutorVerification = () => useApi<VerificationStatus>(TUTOR_VERIFICATION_PATH, fresh);
/** One submission at a time: the button is disabled while this is pending, and the API ignores a repeat. */
export const useSubmitVerification = () => useWrite(() => api<{ verificationStatus: string; submittedAt: string | null; alreadySubmitted: boolean }>('/tutors/me/submit', body('POST', { declarationAccepted: true })), [TUTOR_VERIFICATION_PATH, TUTOR_PROFILE_PATH]);

export const useSaveTutorProfile =() => useWrite((patch: Record<string, string | number>) => api<unknown>(TUTOR_PROFILE_PATH, body('PUT', patch)), [TUTOR_PROFILE_PATH]);
export const useSaveOwnProfile = () => useWrite((patch: Record<string, string>) => api<unknown>(OWN_ACCOUNT_PATH, body('PUT', patch)), [OWN_ACCOUNT_PATH]);
export const useSaveLanguages = () => useWrite((languages: TeachingLanguage[]) => api<unknown>('/tutors/me/languages', body('PUT', { languages })), [TUTOR_PROFILE_PATH]);
export const useAddQualification = () => useWrite((data: Record<string, string | number>) => api<unknown>('/tutors/me/qualifications', body('POST', data)), [TUTOR_PROFILE_PATH]);
export const useUpdateQualification = () => useWrite(({ id, data }: { id: string; data: Record<string, string | number> }) => api<unknown>(`/tutors/me/qualifications/${encodeURIComponent(id)}`, body('PUT', data)), [TUTOR_PROFILE_PATH]);
export const useRemoveQualification = () => useWrite((id: string) => api<unknown>(`/tutors/me/qualifications/${encodeURIComponent(id)}`, body('DELETE')), [TUTOR_PROFILE_PATH]);
export const useChangePassword = () => useWrite((values: PasswordValues) => api<unknown>('/identity/password/change', body('POST', values)), ['/identity/password/security-events']);
export const useAddExperience = () => useWrite((data: Record<string, string | boolean>) => api<unknown>('/tutors/me/experience', body('POST', data)), [TUTOR_PROFILE_PATH]);
export const useUpdateExperience = () => useWrite(({ id, data }: { id: string; data: Record<string, string | boolean> }) => api<unknown>(`/tutors/me/experience/${encodeURIComponent(id)}`, body('PUT', data)), [TUTOR_PROFILE_PATH]);
export const useRemoveExperience = () => useWrite((id: string) => api<unknown>(`/tutors/me/experience/${encodeURIComponent(id)}`, body('DELETE')), [TUTOR_PROFILE_PATH]);
