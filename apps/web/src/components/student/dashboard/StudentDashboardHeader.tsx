'use client';

import { Bell, GraduationCap, House, UserRound, ClipboardList, RefreshCw, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { useApi } from '@/components/query';
import { Brand, cx } from '@/components/ui';
import { UNREAD_COUNT_PATH } from '@/hooks/account';
import { useSession } from '@/lib/session';

interface Overview { activeContext: { educationLevelName: string; pathwayName: string } | null }

const LINKS: { href: string; label: string; icon: LucideIcon; current?: boolean }[] = [
  { href: '/student/dashboard', label: 'Overview', icon: House, current: true },
  { href: '/student/courses', label: 'My Courses', icon: GraduationCap },
  { href: '/student/assignments', label: 'Assignments', icon: ClipboardList },
  { href: '/student/profile', label: 'Profile', icon: UserRound },
];

/**
 * The top card: the platform's brand, the dashboard name, the bell, who is signed in with their class and programme,
 * and the four ways onward. Name from the session; class and programme from the student's own dashboard endpoint.
 * The API stores a photo id but offers no way to read the image, so the initial is shown.
 */
export function StudentDashboardHeader({ className }: { className?: string }) {
  const { name } = useSession();
  const overview = useApi<Overview>('/students/me/dashboard');
  const unread = useApi<{ unreadCount: number }>(UNREAD_COUNT_PATH).data?.unreadCount ?? 0;
  const context = overview.data?.activeContext;
  const first = name.split(' ')[0] || name;
  return (
    <section aria-label="Welcome" className={cx('rounded-3xl border border-blue-100 bg-white p-4 shadow-[0_16px_40px_-18px_rgba(37,99,235,0.45)] sm:p-5', className)}>
      <div className="mb-3 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <Brand href="/student/dashboard" />
          <p className="mt-0.5 ps-10 text-xs font-semibold text-slate-600">Student dashboard</p>
        </div>
        <Link
          href="/student/notifications"
          aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
          className="relative flex size-11 shrink-0 items-center justify-center rounded-xl text-blue-700 hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-blue-600"
        >
          <Bell className="size-6" aria-hidden />
          {unread > 0 && <span className="absolute end-1 top-1 rounded-full bg-red-600 px-1.5 text-[10px] font-bold text-white">{unread > 99 ? '99+' : unread}</span>}
        </Link>
      </div>
      <div className="flex min-w-0 items-center gap-3 rounded-2xl bg-gradient-to-br from-blue-50 to-sky-50 p-3">
        <span aria-hidden className="flex size-16 shrink-0 items-center justify-center rounded-full bg-blue-600 text-2xl font-bold text-white">
          {(name[0] ?? '?').toUpperCase()}
        </span>
        <div className="min-w-0">
          <h2 className="text-lg font-bold wrap-anywhere text-slate-900 sm:text-xl">Welcome, {first}</h2>
          <p className="min-h-5 text-sm font-semibold wrap-anywhere text-blue-800">
            {overview.data ? (
              context ? `${context.educationLevelName} • ${context.pathwayName}` : 'No active class or programme yet'
            ) : overview.isError ? (
              <span className="inline-flex flex-wrap items-center gap-2 font-medium text-slate-600">
                <span>Class details are temporarily unavailable</span>
                <button
                  type="button"
                  onClick={() => void overview.refetch()}
                  disabled={overview.isFetching}
                  className="inline-flex min-h-7 items-center gap-1 rounded-md border border-blue-200 bg-white px-2 text-xs font-semibold text-blue-700 hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-blue-600 disabled:opacity-60"
                >
                  <RefreshCw className={cx('size-3', overview.isFetching && 'animate-spin')} aria-hidden />
                  {overview.isFetching ? 'Retrying…' : 'Refresh'}
                </button>
              </span>
            ) : ''}
          </p>
        </div>
      </div>
      <nav aria-label="Quick navigation" className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {LINKS.map(({ href, label, icon: Icon, current }) => (
          <Link
            key={href}
            href={href}
            aria-current={current ? 'page' : undefined}
            className={cx(
              'flex min-h-16 flex-col items-center justify-center gap-1 rounded-xl border px-2 py-2 text-xs font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600',
              current ? 'border-blue-600 bg-blue-600 text-white shadow-md' : 'border-blue-100 bg-white text-slate-700 hover:border-blue-300 hover:bg-blue-50',
            )}
          >
            <Icon className="size-5" aria-hidden />
            {label}
          </Link>
        ))}
      </nav>
    </section>
  );
}
