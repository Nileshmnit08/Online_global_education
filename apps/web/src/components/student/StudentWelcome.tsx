'use client';

import { Bell, BookOpen, CalendarDays } from 'lucide-react';
import Link from 'next/link';
import { useT } from '@/i18n/client';
import { formatDate } from '@/i18n/format';
import { useSession } from '@/lib/session';
import { UNREAD_COUNT_PATH } from '@/hooks/account';
import { useApi } from '../query';
import { buttonClass } from '../ui';

interface Context { educationLevelName: string; pathwayName: string }

export function StudentWelcome() {
  const { name } = useSession();
  const t = useT();
  const overview = useApi<{ activeContext: Context | null }>('/students/me/dashboard');
  const notifications = useApi<{ unreadCount: number }>(UNREAD_COUNT_PATH);
  const context = overview.data?.activeContext;
  const unread = notifications.data?.unreadCount;
  const today = formatDate(new Date(), t.locale, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
  const firstName = name.split(' ')[0] || name;

  return (
    <div className="flex flex-wrap items-center gap-3">
      {/* The API stores a photo id but offers no way to read the image, so the initial is shown. */}
      <span aria-hidden className="flex size-14 shrink-0 items-center justify-center rounded-full bg-(--accent) text-xl font-bold text-white">
        {(name[0] ?? '?').toUpperCase()}
      </span>
      <div className="min-w-0 flex-1">
        <h2 className="text-xl font-bold wrap-anywhere">{t('portal.studentDashboard.greeting', { name: firstName })}</h2>
        <p className="text-sm text-slate-600">{t('portal.studentDashboard.subtitle')}</p>
        <p className="min-h-4 text-xs text-slate-500">
          {context ? `${context.educationLevelName} · ${context.pathwayName}` : overview.data ? t('portal.studentDashboard.noLevel') : ''}
          {overview.isError && t('portal.studentDashboard.levelError')}
        </p>
        <p className="mt-1 flex items-center gap-1 text-xs font-semibold text-slate-600">
          <CalendarDays className="size-3.5" aria-hidden />{today}
        </p>
      </div>
      <Link href="/student/courses" className={`${buttonClass('accent')} w-full sm:w-auto`}>
        <BookOpen className="size-4" aria-hidden />
        {t('portal.studentDashboard.goToCourses')}
      </Link>
      <Link href="/student/notifications" className={`${buttonClass('outline')} w-full sm:w-auto`}>
        <Bell className="size-4" aria-hidden />
        {unread ? t('portal.studentDashboard.unreadNotifications', { count: unread }) : t('portal.notifications')}
      </Link>
    </div>
  );
}
