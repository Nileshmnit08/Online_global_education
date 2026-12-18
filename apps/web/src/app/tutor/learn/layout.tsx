'use client';

import { BookOpen } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { cx } from '@/components/ui';

const TABS = [
  { href: '/tutor/learn/explore', label: 'Explore Courses' },
  { href: '/tutor/learn/courses', label: 'My Learning' },
  { href: '/tutor/learn/classes', label: 'My Classes' },
  { href: '/tutor/learn/assignments', label: 'My Assignments' },
  { href: '/tutor/learn/exams', label: 'My Exams' },
  { href: '/tutor/learn/progress', label: 'Progress & Certificates' },
] as const;

export default function TutorLearnLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const activeHref =
    pathname.startsWith('/tutor/learn/certificates')
      ? '/tutor/learn/progress'
      : TABS.find((t) => pathname.startsWith(t.href))?.href ?? '/tutor/learn/explore';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div className="flex items-center gap-2">
          <BookOpen className="size-5 text-violet-600" aria-hidden />
          <h1 className="text-xl font-bold tracking-tight text-slate-900">Learn</h1>
        </div>
        <nav aria-label="Learn sections" className="flex flex-wrap gap-1.5">
          {TABS.map((tab) => {
            const active = activeHref === tab.href;
            return (
              <Link
                key={tab.href}
                href={tab.href}
                aria-current={active ? 'page' : undefined}
                className={cx(
                  'rounded-lg px-3 py-1.5 text-xs font-semibold transition',
                  active
                    ? 'bg-violet-600 text-white shadow-sm'
                    : 'bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50',
                )}
              >
                {tab.label}
              </Link>
            );
          })}
        </nav>
      </div>
      {children}
    </div>
  );
}
