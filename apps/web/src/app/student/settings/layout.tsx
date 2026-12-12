'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { cx } from '@/components/ui';

const LINKS = [
  { href: '/student/settings', label: 'Overview' },
  { href: '/student/settings/preferences', label: 'Preferences' },
  { href: '/student/settings/notifications', label: 'Notifications' },
  { href: '/student/settings/security', label: 'Security' },
];

export default function SettingsLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  return (
    <div className="grid gap-4 lg:grid-cols-[14rem_minmax(0,1fr)]">
      <nav aria-label="Settings sections" className="-mx-1 overflow-x-auto px-1 lg:mx-0 lg:overflow-visible lg:px-0">
        <ul className="flex min-w-max gap-2 lg:min-w-0 lg:flex-col">
          {LINKS.map((l) => {
            const active = pathname === l.href;
            return (
              <li key={l.href}>
                <Link href={l.href} aria-current={active ? 'page' : undefined}
                  className={cx('flex min-h-11 items-center rounded-lg px-4 text-sm font-semibold', active ? 'bg-(--accent) text-white' : 'border border-slate-300 bg-white hover:bg-slate-50')}>
                  {l.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <div className="min-w-0 space-y-4">{children}</div>
    </div>
  );
}
