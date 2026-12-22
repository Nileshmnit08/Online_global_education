'use client';

import { useIsFetching, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, RefreshCw, type LucideIcon } from 'lucide-react';
import { type ReactNode, useCallback, useEffect, useId, useState } from 'react';
import { cx } from '@/components/ui';
import { useSession } from '@/lib/session';
import { CARD_IDS, type CardId, DEFAULT_OPEN, readCardPrefs, writeCardPrefs } from '@/lib/tutorDashboard';

/**
 * Which detail cards are open, remembered per signed-in tutor in this browser. Each card has its own state; opening one
 * never closes or reloads another. Until the stored choice has been read (after the first paint) every card is shut, so a
 * server render and the first client render agree and nothing is requested early.
 */
export function useCardPrefs() {
  const { user } = useSession();
  const userId = user?.id;
  const [open, setOpen] = useState<Record<CardId, boolean>>({ ...DEFAULT_OPEN });
  useEffect(() => {
    setOpen(readCardPrefs(userId, typeof window === 'undefined' ? null : window.localStorage));
  }, [userId]);
  const toggle = useCallback((id: CardId) => {
    setOpen((current) => {
      const next = { ...current, [id]: !current[id] };
      writeCardPrefs(userId, window.localStorage, next);
      return next;
    });
  }, [userId]);
  return { open, toggle, ids: CARD_IDS };
}

/**
 * A dashboard card that starts as a title, a one-line summary and a chevron. Its details are mounted, and so fetched,
 * only while it is open; closing unmounts them, which cancels a request still in flight, and the answer stays in the
 * query cache for the freshness window so opening it again straight away costs nothing. The title is a real button
 * inside the heading (keyboard and screen-reader friendly); the summary describes it.
 */
export function CollapsibleCard({
  id, title, icon: Icon, summary, open, onToggle, refreshPaths = [], children, className,
}: {
  id: CardId; title: string; icon: LucideIcon; summary: ReactNode; open: boolean; onToggle: () => void;
  /** API paths this card reads, so its Refresh button can refetch exactly them. */
  refreshPaths?: string[]; children: ReactNode; className?: string;
}) {
  const uid = useId();
  const { user } = useSession();
  const client = useQueryClient();
  const busy = useIsFetching({ predicate: (q) => q.queryKey[0] === user?.id && refreshPaths.includes(q.queryKey[1] as string) }) > 0;
  const bodyId = `${uid}-body`;
  return (
    <section data-card={id} data-open={open} className={cx('min-w-0 rounded-2xl border bg-white p-4 shadow-sm sm:p-5', open ? 'border-indigo-300' : 'border-slate-200', className)}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-bold">
            <button
              type="button" aria-expanded={open} aria-controls={open ? bodyId : undefined} aria-describedby={`${uid}-summary`} onClick={onToggle}
              className="inline-flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-lg text-left outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
            >
              <Icon className="size-5 shrink-0 text-indigo-700" aria-hidden />
              <span className="min-w-0 flex-1">{title}</span>
              <ChevronDown aria-hidden className={cx('size-5 shrink-0 text-indigo-700 transition-transform motion-reduce:transition-none', open && 'rotate-180')} />
            </button>
          </h2>
          <p id={`${uid}-summary`} className="text-sm wrap-anywhere text-slate-600">{summary}</p>
        </div>
        {open && refreshPaths.length > 0 && (
          <button
            type="button" aria-label={`Refresh ${title}`} disabled={busy}
            onClick={() => { for (const p of refreshPaths) void client.invalidateQueries({ queryKey: [user?.id, p] }); }}
            className="mt-1 inline-flex size-9 shrink-0 items-center justify-center rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw aria-hidden className={cx('size-4', busy && 'animate-spin motion-reduce:animate-none')} />
          </button>
        )}
      </div>
      {open && <div id={bodyId} role="region" aria-label={`${title} details`} className="mt-3 border-t border-slate-200 pt-3">{children}</div>}
    </section>
  );
}
