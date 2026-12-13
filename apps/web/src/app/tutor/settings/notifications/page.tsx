'use client';

import { AccountFrame } from '@/components/tutor/account/shared';
import { TutorNotificationPreferences } from '@/components/tutor/account/settings';

export default function Page() {
  return <AccountFrame title="Notification preferences" path="/tutor/settings/notifications"><TutorNotificationPreferences /></AccountFrame>;
}
