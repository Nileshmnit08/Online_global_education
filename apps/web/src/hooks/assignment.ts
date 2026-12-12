'use client';

import { useApi } from '@/components/query';
import { formatDeadline, type AssignmentDetail } from '@/lib/assignment';

const fresh = { refetchOnMount: 'always' } as const;

export const useAssignmentDetail = (assignmentId: string | null) =>
  useApi<AssignmentDetail>(assignmentId && `/students/me/assignments/${encodeURIComponent(assignmentId)}`, fresh);

/** Formats a date in the profile's time zone, or the browser's if none is set. */
export function useDeadline() {
  const profile = useApi<{ profile?: { timezone?: string | null } | null }>('/users/me/profile');
  return (iso: string) => formatDeadline(iso, profile.data?.profile?.timezone);
}
