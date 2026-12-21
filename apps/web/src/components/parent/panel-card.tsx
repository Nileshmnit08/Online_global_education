'use client';

import { ChevronDown, type LucideIcon } from 'lucide-react';
import { type ReactNode, useCallback, useId, useState } from 'react';
import { cx } from '@/components/ui';
import type { PanelId } from '@/lib/parentDashboard';

/**
 * EDU-PAR-005: a dashboard panel that starts minimized: icon, title, one summary line and a chevron. Its details are
 * rendered (and so fetched) only while it is expanded. The title is a real button inside the heading, so the heading
 * keeps its name; the summary is attached to the button as its description. An overlay stretches the button over the
 * header, so the whole header is the target (the same technique as the dashboard's linked cards). Links and buttons inside
 * the details sit above nothing: the overlay covers the header only.
 */
export function PanelCard({
  title, icon: Icon, summary, expanded, onToggle, children, className,
}: { title: string; icon: LucideIcon; summary: ReactNode; expanded: boolean; onToggle: () => void; children: ReactNode; className?: string }) {
  const uid = useId();
  const summaryId = `${uid}-summary`;
  const bodyId = `${uid}-body`;
  return (
    <section
      data-expanded={expanded}
      className={cx(
        'relative flex min-w-0 flex-col rounded-2xl border bg-white/95 p-4 shadow-[0_8px_24px_-12px_rgba(37,99,235,0.25)] transition-colors motion-reduce:transition-none sm:p-5',
        expanded ? 'border-blue-300' : 'border-blue-100 hover:border-blue-300',
        className,
      )}
    >
      <div className="relative flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="inline-flex rounded-full bg-blue-600 text-sm font-semibold text-white">
            <button
              type="button"
              aria-expanded={expanded}
              aria-controls={expanded ? bodyId : undefined}
              aria-describedby={summaryId}
              onClick={onToggle}
              className='inline-flex min-h-8 cursor-pointer items-center gap-2 rounded-full px-3 py-1 outline-none after:absolute after:inset-0 after:rounded-xl after:content-[""] focus-visible:after:ring-2 focus-visible:after:ring-blue-600 focus-visible:after:ring-offset-2'
            >
              <Icon className="size-4" aria-hidden />
              {title}
            </button>
          </h2>
          <p id={summaryId} className="mt-2 text-sm wrap-anywhere text-slate-700">{summary}</p>
        </div>
        <ChevronDown aria-hidden className={cx('mt-1 size-5 shrink-0 text-blue-700 transition-transform motion-reduce:transition-none', expanded && 'rotate-180')} />
      </div>
      {expanded && (
        <div id={bodyId} role="region" aria-label={`${title} details`} className="mt-3 border-t border-blue-100 pt-3">
          {children}
        </div>
      )}
    </section>
  );
}

/**
 * Which panel is open (at most one) and which have ever been opened. `seen` is what switches a panel's request on: it
 * stays on after the panel is collapsed, so the answer stays cached and reopening costs nothing.
 */
export function usePanels() {
  const [open, setOpen] = useState<PanelId | null>(null);
  const [seen, setSeen] = useState<ReadonlySet<PanelId>>(new Set());
  const toggle = useCallback((id: PanelId) => {
    setOpen((current) => (current === id ? null : id));
    setSeen((s) => (s.has(id) ? s : new Set(s).add(id)));
  }, []);
  return { open, seen, toggle };
}
