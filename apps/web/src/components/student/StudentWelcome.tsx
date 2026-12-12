'use client';

import { Bell } from 'lucide-react';
import Link from 'next/link';
import { useSession } from '@/lib/session';
import { useApi } from '../query';
import { buttonClass } from '../ui';

interface Context { educationLevelName: string; pathwayName: string }

export function StudentWelcome() {
  const { name } = useSession();
  const overview = useApi<{ activeContext: Context | null }>('/students/me/dashboard');
  const notifications = useApi<{ unreadCount: number }>('/students/me/notifications');
  const context = overview.data?.activeContext;
  const unread = notifications.data?.unreadCount;

  return (
    <div className="flex flex-wrap items-center gap-3">
      {/* The API stores a photo id but offers no way to read the image, so the initial is shown. */}
      <span aria-hidden className="flex size-14 shrink-0 items-center justify-center rounded-full bg-(--accent) text-xl font-bold text-white">
        {(name[0] ?? '?').toUpperCase()}
      </span>
      <div className="min-w-0 flex-1">
        <h2 className="text-xl font-bold">Hello, {name.split(' ')[0]}! 👋</h2>
        <p className="text-sm text-slate-600">Continue your learning journey.</p>
        <p className="text-xs text-slate-500">
          {context ? `${context.educationLevelName} · ${context.pathwayName}` : overview.data ? 'No academic level set yet' : ''}
          {overview.isError && 'Academic level could not be loaded'}
        </p>
      </div>
      <Link href="/student/notifications" className={`${buttonClass('outline')} w-full sm:w-auto`}>
        <Bell className="size-4" aria-hidden />
        {unread ? `${unread} unread ${unread === 1 ? 'notification' : 'notifications'}` : 'Notifications'}
      </Link>
    </div>
  );
}
