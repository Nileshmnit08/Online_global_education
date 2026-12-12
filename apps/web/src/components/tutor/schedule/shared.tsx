'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { AlertTriangle } from 'lucide-react';
import { useMemo, type ReactNode } from 'react';
import { timeZones } from '@/lib/account';
import { cx } from '@/components/ui';
import { field } from '@/components/tutor/course/shared';

const TABS: [string, string][] = [
  ['/tutor/classes', 'Overview'], ['/tutor/classes/calendar', 'Calendar'], ['/tutor/classes/upcoming', 'Upcoming'], ['/tutor/classes/history', 'History'], ['/tutor/availability', 'Availability'],
];

export function ScheduleTabs() {
  const path = usePathname();
  return (
    <nav aria-label="Class schedule sections" className="-mx-1 flex gap-1 overflow-x-auto px-1">
      {TABS.map(([href, label]) => {
        const active = href === '/tutor/classes' ? path === href : path.startsWith(href);
        return <Link key={href} href={href} aria-current={active ? 'page' : undefined} className={cx('flex min-h-11 shrink-0 items-center rounded-lg px-3 text-sm font-semibold', active ? 'bg-(--accent) text-white' : 'text-slate-700 hover:bg-slate-100')}>{label}</Link>;
      })}
    </nav>
  );
}

export function ScheduleFrame({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">{title}</h1>
      <ScheduleTabs />
      {children}
    </div>
  );
}

export function TimeZoneSelect({ id, value, onChange, disabled }: { id: string; value: string; onChange: (v: string) => void; disabled?: boolean }) {
  const zones = useMemo(() => { const all = timeZones(); return all.includes(value) || !value ? all : [value, ...all]; }, [value]);
  return (
    <select id={id} className={field} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
      {zones.map((z) => <option key={z} value={z}>{z}</option>)}
    </select>
  );
}

/** A scheduling conflict the person must resolve. The API remains the final check for everything except cross-schedule overlap. */
export function ScheduleConflictAlert({ title, items, children }: { title: string; items?: string[]; children?: ReactNode }) {
  return (
    <div role="alert" className="flex gap-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
      <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div className="min-w-0 space-y-1">
        <p className="font-semibold">{title}</p>
        {children}
        {items && items.length > 0 && <ul className="list-disc pl-5">{items.map((i) => <li key={i}>{i}</li>)}</ul>}
      </div>
    </div>
  );
}

export function Success({ children }: { children: ReactNode }) {
  return <p role="status" className="rounded-lg border border-emerald-300 bg-emerald-50 p-2 text-sm font-semibold text-emerald-900">{children}</p>;
}
