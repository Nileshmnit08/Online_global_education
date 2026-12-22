'use client';

import { Bell, ChevronDown, ChevronRight, LogOut, Menu, PanelLeftClose, PanelLeftOpen, Settings, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { useT } from '@/i18n/client';
import type { MessageKey } from '@/i18n/translate';
import { canAccess, homeFor, portalsFor, type Portal } from '@/lib/access';
import { hasAdminPermission, primaryAdminRoleLabel, requiredPermissionForPath } from '@/lib/admin-rbac';
import { NAV } from '@/lib/nav';
import { UNREAD_COUNT_PATH } from '@/hooks/account';
import { useSession } from '@/lib/session';
import { LanguageSelect } from './language-select';
import { useApi } from './query';
import { Brand, Button, cx, ErrorState, LoadingState } from './ui';

const PORTAL_KEY: Record<Portal, MessageKey> = {
  student: 'portal.names.student',
  tutor: 'portal.names.tutor',
  parent: 'portal.names.parent',
  admin: 'portal.names.admin',
};

/** Renders portal pages only for a signed-in user holding a matching role. */
export function PortalGuard({ portal, children }: { portal: Portal; children: ReactNode }) {
  const { status, user, retry, loggedOut } = useSession();
  const t = useT();
  const router = useRouter();
  const pathname = usePathname();
  const allowed = status === 'authenticated' && canAccess(portal, user?.roles ?? []);

  useEffect(() => {
    const login = portal === 'admin' ? '/admin/login' : '/login';
    // After the user chose to sign out, the next sign-in must not jump back to the page they just left.
    if (status === 'anonymous') router.replace(loggedOut ? login : `${login}?next=${encodeURIComponent(pathname)}`);
    else if (status === 'authenticated' && !allowed) router.replace(homeFor(user!.roles));
  }, [status, allowed, user, router, pathname, portal, loggedOut]);

  if (status === 'error') return <div className="p-6"><ErrorState message={t('portal.sessionError')} onRetry={retry} /></div>;
  if (!allowed) return <div className="mx-auto max-w-md p-10"><LoadingState label={t('portal.checkingAccess')} /></div>;
  return <PortalShell portal={portal}>{children}</PortalShell>;
}

function NotificationBell({ portal }: { portal: Portal }) {
  const t = useT();
  const unread = useApi<{ unreadCount: number }>(UNREAD_COUNT_PATH);
  const count = unread.data?.unreadCount ?? 0;
  const href = portal === 'admin' ? '/admin/communication' : `/${portal}/notifications`;
  return (
    <Link
      href={href}
      aria-label={count ? t('portal.notificationsUnread', { count }) : t('portal.notifications')}
      className="relative flex size-11 items-center justify-center rounded-lg hover:bg-slate-100"
    >
      <Bell className="size-5" aria-hidden />
      {count > 0 && <span className="absolute end-1 top-1 rounded-full bg-red-600 px-1.5 text-[10px] font-bold text-white">{count > 99 ? '99+' : count}</span>}
    </Link>
  );
}

function AdminBreadcrumbs({ pathname, currentLabel }: { pathname: string; currentLabel: string }) {
  const segments = pathname.split('/').filter(Boolean).slice(1);
  return (
    <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-slate-500">
      <Link href="/admin/dashboard" className="font-medium hover:text-slate-800 hover:underline">
        Admin
      </Link>
      {segments.length > 0 && (
        <>
          <ChevronRight className="size-3.5 shrink-0" aria-hidden />
          <span className="truncate font-semibold text-slate-700">{currentLabel}</span>
        </>
      )}
    </nav>
  );
}

function PortalShell({ portal, children }: { portal: Portal; children: ReactNode }) {
  const { name, user, logout } = useSession();
  const t = useT();
  const pathname = usePathname();
  const router = useRouter();
  const [drawer, setDrawer] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [menu, setMenu] = useState(false);
  const accessProfile = useApi<{ permissions: string[] }>(portal === 'admin' ? '/authorization/me' : null);

  useEffect(() => {
    setDrawer(false);
    setMenu(false);
  }, [pathname]);

  useEffect(() => {
    if (!drawer && !menu) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDrawer(false);
        setMenu(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawer, menu]);

    // Lesson and submission pages live outside their sidebar entry's path but belong to it.
  const section = pathname
    .replace(/^\/student\/learning\//, '/student/courses/')
    .replace(/^\/student\/submissions/, '/student/assignments')
    .replace(/^\/tutor\/settings/, '/tutor/profile')
    .replace(/^\/tutor\/(submissions|evaluations)/, '/tutor/assignments')
    .replace(/^\/tutor\/availability/, '/tutor/classes')
    .replace(/^\/tutor\/performance/, '/tutor/progress')
    .replace(/^\/tutor\/learn\/certificates/, '/tutor/learn/progress');
  const visibleNav = portal === 'admin'
    ? NAV.admin.filter((entry) => hasAdminPermission(user!.roles, entry.permission, accessProfile.data?.permissions))
    : NAV[portal];
  const current = visibleNav.find((e) => section.startsWith(`/${portal}/${e.slug}`)) ?? NAV[portal].find((e) => section.startsWith(`/${portal}/${e.slug}`));
  const others = portalsFor(user!.roles).filter((p) => p !== portal);
  const portalName = t(PORTAL_KEY[portal]);
  const roleDisplay = portal === 'admin' ? primaryAdminRoleLabel(user!.roles) : portalName;
  const routePermitted = portal !== 'admin' || hasAdminPermission(
    user!.roles,
    requiredPermissionForPath(pathname),
    accessProfile.data?.permissions,
  );

  // While an examination is running the page gets the whole screen: no menu, header or links away.
  const focused = /^\/student\/examinations\/[^/]+\/attempt$/.test(pathname);
  if (focused) return <div data-portal={portal} className="min-h-screen">{children}</div>;

  const sidebar = (mini: boolean) => (
    <div className="flex h-full flex-col gap-3 overflow-y-auto bg-navy-900 p-3 text-slate-200">
      <div className={cx('px-1 py-2', mini && 'flex justify-center [&_span]:hidden')}><Brand light href={portal === 'tutor' ? '/tutor/dashboard' : '/'} /></div>
      {!mini && <div className="rounded-lg bg-(--accent) px-3 py-2 text-sm font-bold text-white">{portalName} {t('portal.titleSuffix')}</div>}
      <nav aria-label={`${portalName} ${t('nav.main')}`} className="space-y-1">
        {portal === 'tutor' && !mini && (
          <div className="px-3 pt-1 text-[10px] font-bold tracking-wider uppercase text-slate-400">TEACH</div>
        )}
        {visibleNav.map((entry, idx) => {
          const { slug, labelKey, icon: Icon, soon, preview, group } = entry;
          const prevGroup = idx > 0 ? visibleNav[idx - 1].group : undefined;
          const showLearnDivider = portal === 'tutor' && group === 'learn' && prevGroup !== 'learn';
          const active = current?.slug === slug;
          const label = group === 'learn' ? entry.label : t(labelKey);
          const item = soon ? (
            <span key={slug} aria-disabled="true" title={t('portal.unavailableTitle', { label })} className={cx('flex min-h-11 cursor-not-allowed items-center gap-3 rounded-lg px-3 text-sm text-slate-400', mini && 'justify-center')}>
              <Icon className="size-4 shrink-0" aria-hidden />
              <span className={cx(mini && 'sr-only')}>{label}</span>
              {!mini && <span className="ms-auto rounded bg-white/10 px-1.5 text-[10px] font-semibold uppercase">{t('portal.soonBadge')}</span>}
            </span>
          ) : (
            <Link key={slug} href={`/${portal}/${slug}`} aria-current={active ? 'page' : undefined} title={preview ? t('portal.comingSoonTitle', { label }) : label} onClick={() => setDrawer(false)}
              className={cx('flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm', active ? 'bg-(--accent) font-semibold text-white' : 'hover:bg-white/10', mini && 'justify-center')}>
              <Icon className="size-4 shrink-0" aria-hidden />
              <span className={cx(mini && 'sr-only')}>{label}</span>
              {preview && <span className={cx('ms-auto whitespace-nowrap rounded bg-white/10 px-1.5 text-[10px] font-semibold', mini && 'sr-only')}>{t('portal.comingSoonBadge')}</span>}
            </Link>
          );
          if (!showLearnDivider) return item;
          return (
            <div key={`group-${slug}`} className="pt-2">
              <div className={cx('mb-1 border-t border-white/10 pt-3', !mini && 'px-3')}>
                {!mini && (
                  <span className="inline-block rounded border border-emerald-400/50 px-1.5 py-0.5 text-[10px] font-bold tracking-wider uppercase text-emerald-300">
                    LEARN
                  </span>
                )}
              </div>
              {item}
            </div>
          );
        })}
      </nav>
    </div>
  );

  return (
    <div data-portal={portal} className="flex min-h-screen">
      <aside className={cx('sticky top-0 hidden h-screen shrink-0 md:block', collapsed ? 'w-20' : 'w-20 lg:w-60')}>
        <div className="h-full lg:hidden">{sidebar(true)}</div>
        <div className="hidden h-full lg:block">{sidebar(collapsed)}</div>
      </aside>
      {drawer && (
        <div className="fixed inset-0 z-40 md:hidden" role="dialog" aria-modal="true" aria-label={t('nav.mobile')}>
          <button className="absolute inset-0 bg-black/50" aria-label={t('nav.closeMenu')} onClick={() => setDrawer(false)} />
          <div className="relative h-full w-64 max-w-[80%]">
            {sidebar(false)}
            <button aria-label={t('nav.closeMenu')} onClick={() => setDrawer(false)} className="absolute end-1 top-2 flex size-11 items-center justify-center text-white"><X className="size-5" /></button>
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center gap-2 border-b border-slate-200 bg-white px-3 py-2 sm:px-5">
          <button className="flex size-11 items-center justify-center md:hidden" aria-label={t('nav.openMenu')} onClick={() => setDrawer(true)}><Menu className="size-5" /></button>
          <button className="hidden size-11 items-center justify-center lg:flex" aria-label={collapsed ? t('portal.expandSidebar') : t('portal.collapseSidebar')} onClick={() => setCollapsed((c) => !c)}>
            {collapsed ? <PanelLeftOpen className="size-5" /> : <PanelLeftClose className="size-5" />}
          </button>
          <h1 className="min-w-0 flex-1 truncate text-base font-bold sm:text-lg">
            {current && current.slug !== 'dashboard' ? t(current.labelKey) : t('portal.dashboardTitle', { portal: portalName })}
          </h1>
          <LanguageSelect className="w-36 sm:w-44" />
          {(portal === 'student' || portal === 'tutor' || portal === 'admin') && <NotificationBell portal={portal} />}
          <div className="relative">
            <button onClick={() => setMenu((m) => !m)} aria-expanded={menu} aria-label={t('portal.accountMenu')} className="flex min-h-11 items-center gap-2 rounded-lg px-2 hover:bg-slate-100">
              <span className="flex size-9 items-center justify-center rounded-full bg-(--accent) text-sm font-bold text-white">{(name[0] ?? '?').toUpperCase()}</span>
              <span className="hidden max-w-40 text-start sm:block">
                <span className="block truncate text-sm font-semibold">{name}</span>
                <span className="block text-xs text-slate-500">{roleDisplay}</span>
              </span>
              <ChevronDown className="size-4" aria-hidden />
            </button>
            {menu && (
              <div className="absolute end-0 mt-1 w-52 rounded-xl border border-slate-200 bg-white p-2 shadow-lg">
                <Link href={`/${portal}/settings`} className="flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm hover:bg-slate-100"><Settings className="size-4" /> {t('portal.settings')}</Link>
                {others.map((p) => <Link key={p} href={`/${p}/dashboard`} className="flex min-h-11 items-center rounded-lg px-2 text-sm hover:bg-slate-100">{t('portal.switchTo', { portal: t(PORTAL_KEY[p]) })}</Link>)}
                <Button variant="outline" className="mt-1 w-full" onClick={() => void logout().then(() => router.replace(portal === 'admin' ? '/admin/login' : '/login'))}><LogOut className="size-4" /> {t('portal.logout')}</Button>
              </div>
            )}
          </div>
        </header>
        <main className="min-w-0 flex-1 space-y-4 p-3 sm:p-5">
          {portal === 'admin' && (
            <AdminBreadcrumbs
              pathname={pathname}
              currentLabel={current ? t(current.labelKey) : 'Dashboard'}
            />
          )}
          {routePermitted ? children : (
            <div className="space-y-3">
              <ErrorState message="Access denied. Your administrator role does not have permission to view this section." />
              <Link href="/admin/dashboard" className="inline-flex min-h-11 items-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold hover:bg-slate-50">
                Return to Admin Dashboard
              </Link>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
