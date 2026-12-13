'use client';

import { AccountFrame } from '@/components/tutor/account/shared';
import { TutorNotifications } from '@/components/tutor/account/settings';

export default function TutorNotificationsPage() {
  return <AccountFrame title="Notifications" path="/tutor/notifications"><TutorNotifications /></AccountFrame>;
}
