'use client';

import Link from 'next/link';
import { NotificationCenter } from '@/components/account/notifications';

export default function NotificationsPage() {
  return (
    <>
      <NotificationCenter />
      <p className="text-xs text-slate-500">Choose which categories may email you in <Link href="/student/settings/notifications" className="font-semibold text-(--accent) underline">notification settings</Link>.</p>
    </>
  );
}
