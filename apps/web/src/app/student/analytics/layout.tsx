'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { AnalyticsFilters } from '@/components/analytics/AnalyticsFilters';
import { AnalyticsProvider } from '@/components/analytics/data';
import { cx } from '@/components/ui';

const TABS = [
  { href: '/student/analytics', label: 'Overview' },
  { href: '/student/analytics/academic-performance', label: 'Academic performance' },
  { href: '/student/analytics/course-progress', label: 'Course progress' },
  { href: '/student/analytics/attendance', label: 'Attendance' },
  { href: '/student/analytics/reports', label: 'Reports' },
];

export default function AnalyticsLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  return (
    <AnalyticsProvider>
      <nav aria-label="Analytics sections" className="-mx-1 overflow-x-auto px-1">
        <ul className="flex min-w-max gap-2">
          {TABS.map((t) => {
            const active = pathname === t.href;
            return (
              <li key={t.href}>
                <Link href={t.href} aria-current={active ? 'page' : undefined}
                  className={cx('flex min-h-11 items-center rounded-lg px-4 text-sm font-semibold', active ? 'bg-(--accent) text-white' : 'border border-slate-300 bg-white hover:bg-slate-50')}>
                  {t.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <div className="print:hidden"><AnalyticsFilters /></div>
      {children}
    </AnalyticsProvider>
  );
}
