'use client';

import type { ReactNode } from 'react';
import { Query, useApi } from '../query';

/**
 * Reading /tutors/me/profile creates the draft profile for a new tutor. Several other tutor
 * endpoints return 404 until it exists, so tutor screens load it first.
 */
export function TutorReady({ children }: { children: (tutorId: string) => ReactNode }) {
  const profile = useApi<{ profile: { id: string } }>('/tutors/me/profile');
  return <Query query={profile}>{(p) => children(p.profile.id)}</Query>;
}
