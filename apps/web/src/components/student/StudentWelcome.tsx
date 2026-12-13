'use client';

import { Bell, BookOpen, CalendarDays } from 'lucide-react';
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
  const today = new Date().toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });

  return (
    <div className="flex flex-wrap items-center gap-3">
      {/* The API stores a photo id but offers no way to read the image, so the initial is shown. */}
      <span aria-hidden className="flex size-14 shrink-0 items-center justify-center rounded-full bg-(--accent) text-xl font-bold text-white">
        {(name[0] ?? '?').toUpperCase()}
      </span>
      <div className="min-w-0 flex-1">
        <h2 className="text-xl font-bold wrap-anywhere">Hello, {name.split(' ')[0]}! 👋</h2>
        <p className="text-sm text-slate-600">Continue your learning journey.</p>
        <p className="text-xs text-slate-500">
          {context ? `${context.educationLevelName} · ${context.pathwayName}` : overview.data ? 'No academic level set yet' : ''}
          {overview.isError && 'Academic level could not be loaded'}
        </p>
        <p className="mt-1 flex items-center gap-1 text-xs font-semibold text-slate-600">
          <CalendarDays className="size-3.5" aria-hidden />{today}
        </p>
      </div>
      <Link href="/student/courses" className={`${buttonClass('accent')} w-full sm:w-auto`}>
        <BookOpen className="size-4" aria-hidden />
        Go to My Courses
      </Link>
      <Link href="/student/notifications" className={`${buttonClass('outline')} w-full sm:w-auto`}>
        <Bell className="size-4" aria-hidden />
        {unread ? `${unread} unread ${unread === 1 ? 'notification' : 'notifications'}` : 'Notifications'}
      </Link>
    </div>
  );
}
