'use client';

import { BookOpen, Brain, Sprout, Target, type LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { cx } from '@/components/ui';
import { useT } from '@/i18n/client';

/**
 * Fades its content in when it is scrolled into view. Content already on screen, visitors who prefer reduced
 * motion, browsers without IntersectionObserver and visitors without JavaScript all see it straight away.
 */
export function Reveal({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<'idle' | 'hidden' | 'shown'>('idle');
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined' || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (el.getBoundingClientRect().top < innerHeight) return;
    setState('hidden');
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      setState('shown');
      observer.disconnect();
    }, { rootMargin: '0px 0px -8% 0px' });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return <div ref={ref} data-reveal={state === 'idle' ? undefined : state} className={className}>{children}</div>;
}

// ------------------------------------------------------------------ the four-stage learning journey

type StageId = 'understand' | 'retain' | 'apply' | 'grow';
type Stage = { id: StageId; icon: LucideIcon; tone: string; ring: string };

const STAGES: Stage[] = [
  { id: 'understand', icon: BookOpen, tone: 'bg-blue-50 text-blue-700', ring: 'ring-blue-500' },
  { id: 'retain', icon: Brain, tone: 'bg-green-50 text-green-700', ring: 'ring-green-600' },
  { id: 'apply', icon: Target, tone: 'bg-orange-50 text-orange-700', ring: 'ring-orange-500' },
  { id: 'grow', icon: Sprout, tone: 'bg-violet-50 text-violet-700', ring: 'ring-violet-600' },
];

/** The four pillars as one journey. Choosing a stage shows how the platform supports it today. */
export function LearningJourney() {
  const t = useT();
  const [active, setActive] = useState(0);
  const stage = STAGES[active];
  const title = (id: StageId) => t(`about.philosophy.${id}`);
  return (
    <div>
      <div className="relative">
        {/* The path between the stages fills up to the chosen one. */}
        <div aria-hidden className="absolute start-[12.5%] end-[12.5%] top-10 hidden h-1 rounded-full bg-slate-200 lg:block">
          <div className="h-full rounded-full bg-linear-to-r from-blue-600 via-green-600 to-violet-600 motion-safe:transition-[width] motion-safe:duration-500" style={{ width: `${(active / (STAGES.length - 1)) * 100}%` }} />
        </div>
        <ol className="relative grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {STAGES.map(({ id, icon: Icon, tone, ring }, i) => (
            <li key={id} className="flex flex-col">
              <button
                type="button"
                aria-pressed={active === i}
                onClick={() => setActive(i)}
                className={cx(
                  'group flex h-full w-full flex-col items-center rounded-2xl border bg-white p-5 text-center shadow-sm transition',
                  'motion-safe:hover:-translate-y-1 hover:shadow-md',
                  active === i ? cx('border-transparent ring-2', ring) : 'border-slate-200',
                )}
              >
                <span className={cx('relative z-10 flex size-16 items-center justify-center rounded-full ring-8 ring-white', tone)}>
                  <Icon className="size-8" aria-hidden />
                </span>
                <span className="mt-3 text-xs font-semibold tracking-widest text-slate-500 uppercase">{t('about.philosophy.stage', { n: i + 1 })}</span>
                <span className="mt-1 text-xl font-bold text-navy-900">{title(id)}</span>
                <span className="mt-2 text-sm text-slate-600">{t(`about.philosophy.${id}Text`)}</span>
              </button>
              {/* On narrow screens the note sits under the chosen stage, where the visitor is looking. */}
              {active === i && (
                <p className="mt-2 rounded-xl bg-white p-4 text-sm text-slate-700 ring-1 ring-slate-200 lg:hidden">
                  <strong className="text-navy-900">{t('about.philosophy.onPlatformShort')} </strong>{t(`about.philosophy.${id}Platform`)}
                </p>
              )}
            </li>
          ))}
        </ol>
      </div>
      <div id="journey-detail" aria-live="polite" className="mt-6 hidden items-center gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:flex">
        <span className={cx('flex size-11 shrink-0 items-center justify-center rounded-xl', stage.tone)}><stage.icon className="size-6" aria-hidden /></span>
        <p className="text-sm text-slate-700">
          <strong className="text-navy-900">{t('about.philosophy.onPlatform', { stage: title(stage.id) })} </strong>{t(`about.philosophy.${stage.id}Platform`)}
        </p>
      </div>
    </div>
  );
}
