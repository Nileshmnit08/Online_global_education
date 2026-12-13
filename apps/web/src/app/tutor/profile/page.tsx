'use client';

import { AccountFrame } from '@/components/tutor/account/shared';
import { TutorProfileCard, TutorProfileDetails } from '@/components/tutor/profile';

export default function TutorProfilePage() {
  return (
    <AccountFrame title="Tutor profile" path="/tutor/profile">
      <TutorProfileCard />
      <TutorProfileDetails />
    </AccountFrame>
  );
}
