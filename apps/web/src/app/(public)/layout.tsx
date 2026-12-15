'use client';

import { Headset, Menu, MessageCircle, Phone, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { FloatingWhatsApp } from '@/components/contact';
import { LanguageSelect } from '@/components/language-select';
import { SocialLinks } from '@/components/social';
import { Brand, buttonClass, cx } from '@/components/ui';
import { useT } from '@/i18n/client';
import type { MessageKey } from '@/i18n/translate';
import { homeFor } from '@/lib/access';
import { useSession } from '@/lib/session';
import { HELPLINE_TEL, WHATSAPP_DISPLAY, whatsappUrl } from '@/lib/whatsapp';

const LINKS: [string, MessageKey][] = [['/', 'nav.home'], ['/courses', 'nav.courses'], ['/tutors', 'nav.tutors'], ['/about', 'nav.about'], ['/contact', 'nav.contact']];
// The homepage's audience cards: every link goes to a page that exists.
const ECOSYSTEM: [string, MessageKey][] = [['/#students', 'footer.students'], ['/#tutors', 'footer.tutors'], ['/#parents', 'footer.parents'], ['/#institutions', 'footer.institutions']];

export default function PublicLayout({ children }: { children: ReactNode }) {
  const { status, user } = useSession();
  const t = useT();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [pathname]);

  const actions =
    status === 'authenticated' ? (
      <Link href={homeFor(user!.roles)} className={buttonClass()}>{t('nav.dashboard')}</Link>
    ) : (
      <>
        <Link href="/login" className={buttonClass('outline')}>{t('nav.login')}</Link>
        <Link href="/register" className={buttonClass()}>{t('nav.register')}</Link>
      </>
    );
  const links = LINKS.map(([href, key]) => (
    <Link key={href} href={href} aria-current={pathname === href ? 'page' : undefined}
      className={cx('flex min-h-11 items-center rounded-lg px-3 text-sm font-semibold transition hover:bg-blue-50 hover:text-blue-700', pathname === href && 'bg-blue-50 text-blue-700')}>
      {t(key)}
    </Link>
  ));
  const callLabel = t('support.callAria', { number: WHATSAPP_DISPLAY });

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-2.5">
          <Brand />
          <nav aria-label={t('nav.main')} className="hidden items-center gap-1 lg:flex">{links}</nav>
          <div className="flex items-center gap-2">
            <LanguageSelect className="w-32 sm:w-40" />
            {/* The helpline: the number itself on wide screens, an icon button on laptops. */}
            <a href={HELPLINE_TEL} aria-label={callLabel} className="hidden min-h-11 items-center gap-2 rounded-lg px-2 text-left hover:bg-slate-50 xl:flex">
              <Headset className="size-7 shrink-0 text-blue-700" aria-hidden />
              <span className="leading-tight">
                <span className="block text-xs text-slate-600">{t('support.needHelp')}</span>
                <span className="block text-sm font-bold whitespace-nowrap text-navy-900">{WHATSAPP_DISPLAY}</span>
              </span>
            </a>
            <a href={HELPLINE_TEL} aria-label={callLabel} title={WHATSAPP_DISPLAY} className="hidden size-11 items-center justify-center rounded-lg text-blue-700 hover:bg-slate-50 lg:flex xl:hidden">
              <Headset className="size-6" aria-hidden />
            </a>
            <div className="hidden gap-2 lg:flex">{actions}</div>
            <button className="flex size-11 items-center justify-center rounded-lg hover:bg-slate-50 lg:hidden" aria-label={t(open ? 'nav.closeMenu' : 'nav.openMenu')} aria-expanded={open} aria-controls="public-menu" onClick={() => setOpen((o) => !o)}>
              {open ? <X aria-hidden /> : <Menu aria-hidden />}
            </button>
          </div>
        </div>
        {open && (
          <nav id="public-menu" aria-label={t('nav.mobile')} className="mx-auto flex max-w-7xl flex-col gap-1 border-t border-slate-100 px-4 pb-4 lg:hidden">
            {links}
            <div className="mt-2 grid gap-2 rounded-xl bg-slate-50 p-3 sm:grid-cols-2">
              <p className="text-sm font-semibold sm:col-span-2">{t('support.needHelp')} <span className="whitespace-nowrap">{WHATSAPP_DISPLAY}</span></p>
              <a href={HELPLINE_TEL} aria-label={callLabel} className={buttonClass('outline')}><Phone className="size-4" aria-hidden />{t('support.call')}</a>
              <a href={whatsappUrl(t('whatsapp.platform'))} target="_blank" rel="noopener noreferrer" aria-label={t('support.whatsappAria')}
                className={cx(buttonClass(), 'bg-green-700 hover:bg-green-800')}><MessageCircle className="size-4" aria-hidden />{t('support.whatsapp')}</a>
            </div>
            <div className="flex gap-2 pt-2">{actions}</div>
          </nav>
        )}
      </header>

      <main className="flex-1">{children}</main>

      <footer className="bg-navy-900 text-slate-300">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 py-12 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1.3fr_1fr]">
          <div className="space-y-3">
            <Brand light />
            <p className="max-w-xs text-sm">{t('footer.tagline')}</p>
            <SocialLinks label={t('footer.followUs')} linkLabel={(platform) => t('footer.social', { brand: t('common.brand'), platform })} />
          </div>
          <nav aria-label={t('nav.footer')}>
            <h2 className="mb-3 text-sm font-bold text-white">{t('footer.quickLinks')}</h2>
            <ul className="space-y-1 text-sm">
              {LINKS.map(([href, key]) => (
                <li key={href}><Link href={href} className="inline-flex min-h-9 items-center hover:text-white hover:underline">{t(key)}</Link></li>
              ))}
            </ul>
          </nav>
          <div>
            <h2 className="mb-3 text-sm font-bold text-white">{t('footer.ecosystem')}</h2>
            <ul className="space-y-1 text-sm">
              {ECOSYSTEM.map(([href, key]) => (
                <li key={href}><Link href={href} className="inline-flex min-h-9 items-center hover:text-white hover:underline">{t(key)}</Link></li>
              ))}
            </ul>
          </div>
          <div>
            <h2 className="mb-3 text-sm font-bold text-white">{t('footer.support')}</h2>
            <ul className="space-y-2 text-sm">
              <li>
                <a href={HELPLINE_TEL} aria-label={callLabel} className="inline-flex min-h-9 items-center gap-2 font-semibold text-white hover:underline">
                  <Phone className="size-4 shrink-0" aria-hidden /><span className="whitespace-nowrap">{WHATSAPP_DISPLAY}</span>
                </a>
              </li>
              <li>
                <a href={whatsappUrl(t('whatsapp.platform'))} target="_blank" rel="noopener noreferrer" aria-label={t('support.whatsappAria')}
                  className="inline-flex min-h-9 items-center gap-2 hover:text-white hover:underline">
                  <MessageCircle className="size-4 shrink-0 text-green-400" aria-hidden />{t('support.whatsapp')}
                </a>
              </li>
            </ul>
          </div>
          <div>
            <h2 className="mb-3 text-sm font-bold text-white">{t('language.label')}</h2>
            <LanguageSelect tone="dark" className="max-w-48" />
          </div>
        </div>
        <div className="border-t border-white/10">
          <nav aria-label={t('footer.legal')} className="mx-auto flex max-w-7xl flex-wrap gap-x-6 px-4 py-4 text-sm">
            <Link href="/terms" className="inline-flex min-h-11 items-center hover:text-white hover:underline">{t('footer.terms')}</Link>
            <Link href="/privacy" className="inline-flex min-h-11 items-center hover:text-white hover:underline">{t('footer.privacy')}</Link>
          </nav>
        </div>
      </footer>
      <FloatingWhatsApp />
    </div>
  );
}
