'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { cx } from '@/components/ui';

const TABS: [string, string][] = [
  ['/tutor/profile', 'Profile'], ['/tutor/profile/edit', 'Edit profile'], ['/tutor/settings', 'Account settings'],
  ['/tutor/settings/security', 'Security'], ['/tutor/notifications', 'Notifications'], ['/tutor/settings/notifications', 'Notification preferences'],
];

export function AccountTabs({ path }: { path: string }) {
  return (
    <nav aria-label="Profile and account sections" className="-mx-1 flex gap-1 overflow-x-auto px-1">
      {TABS.map(([href, label]) => (
        <Link key={href} href={href} aria-current={href === path ? 'page' : undefined} className={cx('flex min-h-11 shrink-0 items-center rounded-lg px-3 text-sm font-semibold', href === path ? 'bg-(--accent) text-white' : 'text-slate-700 hover:bg-slate-100')}>{label}</Link>
      ))}
    </nav>
  );
}

export function AccountFrame({ title, path, children }: { title: string; path: string; children: ReactNode }) {
  return <div className="space-y-4"><h1 className="text-xl font-bold">{title}</h1><AccountTabs path={path} />{children}</div>;
}

/** Outcome of a save, shown only after the API has answered. */
export function Outcome({ failure, done }: { failure: string; done: string }) {
  return (
    <div aria-live="polite">
      {failure && <p role="alert" className="text-sm font-semibold text-red-700">{failure}</p>}
      {done && <p role="status" className="rounded-lg border border-emerald-300 bg-emerald-50 p-2 text-sm font-semibold text-emerald-900">{done}</p>}
    </div>
  );
}

export const when = (iso: string | null | undefined) => (iso ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso)) : 'Not recorded');
export const message = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);
