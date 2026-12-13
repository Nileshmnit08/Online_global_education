'use client';

import { AccountFrame } from '@/components/tutor/account/shared';
import { TutorAccountSettings } from '@/components/tutor/account/settings';

export default function Page() {
  return <AccountFrame title="Account settings" path="/tutor/settings"><TutorAccountSettings /></AccountFrame>;
}
