'use client';

import { Menu, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { Brand, buttonClass, cx } from '@/components/ui';
import { homeFor } from '@/lib/access';
import { useSession } from '@/lib/session';

const LINKS = [['/', 'Home'], ['/courses', 'Courses'], ['/tutors', 'Tutors'], ['/about', 'About'], ['/contact', 'Contact']] as const;

export default function PublicLayout({ children }: { children: ReactNode }) {
  const { status, user } = useSession();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [pathname]);

  const actions =
    status === 'authenticated' ? (
      <Link href={homeFor(user!.roles)} className={buttonClass()}>My dashboard</Link>
    ) : (
      <>
        <Link href="/login" className={buttonClass('outline')}>Log In</Link>
        <Link href="/register" className={buttonClass()}>Register</Link>
      </>
    );
  const links = LINKS.map(([href, label]) => (
    <Link key={href} href={href} aria-current={pathname === href ? 'page' : undefined} className={cx('flex min-h-11 items-center text-sm font-semibold', pathname === href && 'text-blue-700')}>
      {label}
    </Link>
  ));

  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
          <Brand />
          <nav aria-label="Main" className="hidden gap-6 md:flex">{links}</nav>
          <div className="hidden gap-2 md:flex">{actions}</div>
          <button className="flex size-11 items-center justify-center md:hidden" aria-label={open ? 'Close menu' : 'Open menu'} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
            {open ? <X /> : <Menu />}
          </button>
        </div>
        {open && (
          <nav aria-label="Mobile" className="flex flex-col gap-1 border-t border-slate-100 px-4 pb-4 md:hidden">
            {links}
            <div className="flex gap-2 pt-2">{actions}</div>
          </nav>
        )}
      </header>
      <main className="flex-1">{children}</main>
      <footer className="bg-navy-900 text-slate-300">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 sm:flex-row sm:items-center sm:justify-between">
          <Brand light />
          <nav aria-label="Footer" className="flex flex-wrap gap-x-5 text-sm">
            {[...LINKS.slice(1), ['/terms', 'Terms of Service'], ['/privacy', 'Privacy Policy']].map(([href, label]) => (
              <Link key={href} href={href} className="flex min-h-11 items-center hover:text-white">{label}</Link>
            ))}
          </nav>
        </div>
      </footer>
    </div>
  );
}
