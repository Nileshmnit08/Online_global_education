'use client';

import { AccountFrame } from '@/components/tutor/account/shared';
import { TutorSecurity } from '@/components/tutor/account/settings';

export default function Page() {
  return <AccountFrame title="Security settings" path="/tutor/settings/security"><TutorSecurity /></AccountFrame>;
}
