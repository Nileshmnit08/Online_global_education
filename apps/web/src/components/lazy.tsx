'use client';

import { type ReactNode, useEffect, useRef, useState } from 'react';

/**
 * Renders its children (so they mount and fetch) only once the placeholder has scrolled into the upper part of the screen (the default margin ignores the bottom fifth, so a block that merely peeks in at the foot of the first screen does not load). One-way: once
 * shown it stays, and the observer is released. Without IntersectionObserver the children render at once.
 */
export function LazyWhenVisible({ children, minHeight = 200, rootMargin = '0px 0px -20% 0px', label = 'Detailed records load as you scroll' }: { children: ReactNode; minHeight?: number; rootMargin?: string; label?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (shown || !el) return;
    if (typeof IntersectionObserver === 'undefined') {
      setShown(true);
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        setShown(true);
        observer.disconnect();
      }
    }, { rootMargin });
    observer.observe(el);
    return () => observer.disconnect();
  }, [shown, rootMargin]);
  return shown ? <>{children}</> : <div ref={ref} data-testid="lazy-placeholder" style={{ minHeight }} className="flex items-start justify-center rounded-2xl border border-dashed border-blue-200 p-6"><p role="status" className="text-sm text-slate-600">{label}</p></div>;
}
