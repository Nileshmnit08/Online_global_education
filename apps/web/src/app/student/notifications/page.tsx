'use client';

import Link from 'next/link';
import { NotificationCenter } from '@/components/account/notifications';
import { onwardHref } from '@/lib/communications';

export default function NotificationsPage() {
  return (
    <>
      <NotificationCenter hrefFor={(n) => onwardHref('student', n)} />
      <p className="text-xs text-slate-500">Choose which categories appear here in <Link href="/student/settings/notifications" className="font-semibold text-(--accent) underline">notification settings</Link>.</p>
    </>
  );
}
