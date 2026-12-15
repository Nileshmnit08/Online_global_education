import { BookOpen, Brain, GraduationCap, Laptop, Layers, Lightbulb, Presentation, Sprout, Target, Users, type LucideIcon } from 'lucide-react';
import { useId } from 'react';
import { cx } from '@/components/ui';

// Original illustrations drawn in SVG: no photographs, and no real or invented people.

/** A globe crossed by connections between learners in different places. */
export function ConnectedGlobe({ className, label }: { className?: string; label: string }) {
  const id = useId();
  const nodes: [number, number][] = [[118, 140], [262, 118], [300, 236], [168, 282], [212, 192], [98, 226]];
  const links: [number, number, number][] = [[0, 1, -40], [1, 2, 30], [2, 3, 40], [3, 5, 25], [5, 0, -20], [0, 4, 10], [4, 2, -15], [1, 3, 60]];
  return (
    <svg viewBox="0 0 400 400" role="img" aria-label={label} className={className}>
      <defs>
        <radialGradient id={`${id}-sea`} cx="38%" cy="32%" r="75%">
          <stop offset="0%" stopColor="#60a5fa" />
          <stop offset="55%" stopColor="#2563eb" />
          <stop offset="100%" stopColor="#4c1d95" />
        </radialGradient>
        <radialGradient id={`${id}-glow`} r="50%">
          <stop offset="60%" stopColor="#93c5fd" stopOpacity="0.45" />
          <stop offset="100%" stopColor="#93c5fd" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx="200" cy="200" r="196" fill={`url(#${id}-glow)`} />
      <circle cx="200" cy="200" r="150" fill={`url(#${id}-sea)`} />
      <g fill="none" stroke="white" strokeOpacity="0.28" strokeWidth="1.2">
        {[40, 80, 120].map((ry) => <ellipse key={`la${ry}`} cx="200" cy="200" rx="150" ry={ry} />)}
        <line x1="50" y1="200" x2="350" y2="200" />
        {[40, 85, 130].map((rx) => <ellipse key={`lo${rx}`} cx="200" cy="200" rx={rx} ry="150" />)}
        <line x1="200" y1="50" x2="200" y2="350" />
      </g>
      {/* Land masses, loosely drawn. */}
      <g fill="white" fillOpacity="0.16">
        <path d="M95 120c20-18 52-22 70-8 12 10 4 26-10 32-18 8-16 26-34 30-22 4-40-12-38-30 1-10 4-17 12-24z" />
        <path d="M222 96c26-6 58 2 74 20 10 12-2 22-16 24-14 2-20 16-36 16-20 0-34-14-36-32-1-14 4-25 14-28z" />
        <path d="M232 196c18-4 44 4 52 20 8 18-6 40-26 48-18 7-36-4-40-22-4-20-2-42 14-46z" />
        <path d="M120 236c14-8 36-4 44 10 8 16-2 36-18 40-16 4-30-6-34-22-2-11 0-22 8-28z" />
      </g>
      <g fill="none" stroke="#fde68a" strokeWidth="1.6" strokeDasharray="4 5" strokeLinecap="round">
        {links.map(([a, b, bend]) => {
          const [x1, y1] = nodes[a];
          const [x2, y2] = nodes[b];
          return <path key={`${a}-${b}`} d={`M${x1} ${y1} Q${(x1 + x2) / 2 + bend} ${(y1 + y2) / 2 - Math.abs(bend)} ${x2} ${y2}`} />;
        })}
      </g>
      {nodes.map(([x, y], i) => (
        <g key={i}>
          <circle cx={x} cy={y} r="11" fill="#fde68a" fillOpacity="0.3" className="motion-safe:animate-pulse" />
          <circle cx={x} cy={y} r="5" fill="#fef3c7" stroke="white" strokeWidth="1.5" />
        </g>
      ))}
    </svg>
  );
}

function Chip({ icon: Icon, title, sub, tone, className }: { icon: LucideIcon; title: string; sub: string; tone: string; className: string }) {
  return (
    <div className={cx('absolute flex items-center gap-2 rounded-xl border border-white/70 bg-white/90 px-3 py-2 shadow-lg backdrop-blur', className)}>
      <Icon className={cx('size-5 shrink-0', tone)} aria-hidden />
      <span className="text-left text-xs leading-tight"><span className="block font-bold text-navy-900">{title}</span><span className="text-slate-600">{sub}</span></span>
    </div>
  );
}

function Badge({ icon: Icon, className }: { icon: LucideIcon; className: string }) {
  return (
    <span aria-hidden className={cx('absolute flex size-11 items-center justify-center rounded-full bg-white text-blue-700 shadow-lg ring-4 ring-white/60', className)}>
      <Icon className="size-5" />
    </span>
  );
}

export interface HeroArtText {
  label: string;
  learn: string; learnSub: string; retain: string; retainSub: string; apply: string; applySub: string; grow: string; growSub: string;
}

/** The hero: the connected globe, the four stages of learning and the people the platform brings together. */
export function HeroArt({ text }: { text: HeroArtText }) {
  return (
    <div className="relative mx-auto aspect-square w-full max-w-md">
      <ConnectedGlobe className="absolute inset-[8%] size-[84%]" label={text.label} />
      <Badge icon={GraduationCap} className="top-[30%] left-[24%]" />
      <Badge icon={Presentation} className="top-[24%] right-[26%]" />
      <Badge icon={Laptop} className="right-[22%] bottom-[34%]" />
      <Badge icon={Users} className="bottom-[24%] left-[34%]" />
      <Chip icon={GraduationCap} title={text.learn} sub={text.learnSub} tone="text-blue-700" className="top-[4%] left-0" />
      <Chip icon={Layers} title={text.retain} sub={text.retainSub} tone="text-green-700" className="top-[4%] right-0" />
      <Chip icon={Lightbulb} title={text.apply} sub={text.applySub} tone="text-orange-600" className="bottom-[4%] left-0" />
      <Chip icon={Sprout} title={text.grow} sub={text.growSub} tone="text-violet-700" className="right-0 bottom-[4%]" />
    </div>
  );
}

/** Our story: an idea becoming understanding, drawn as a lit idea over books and a laptop. */
export function IdeaArt({ label }: { label: string }) {
  const items: [LucideIcon, string][] = [[BookOpen, 'left-[10%] bottom-[14%]'], [Laptop, 'right-[10%] bottom-[14%]'], [Target, 'left-[12%] top-[14%]'], [Sprout, 'right-[12%] top-[14%]']];
  return (
    <div role="img" aria-label={label}
      className="relative aspect-4/3 w-full overflow-hidden rounded-3xl bg-linear-to-br from-navy-900 via-navy-800 to-violet-900 shadow-xl">
      <div aria-hidden className="absolute top-1/2 left-1/2 size-64 -translate-x-1/2 -translate-y-1/2 rounded-full bg-amber-300/25 blur-3xl" />
      <div aria-hidden className="absolute top-1/2 left-1/2 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center">
        <div className="relative">
          <Lightbulb className="size-32 text-amber-200" strokeWidth={1.2} />
          <Brain className="absolute top-5 left-1/2 size-14 -translate-x-1/2 text-amber-100" strokeWidth={1.4} />
        </div>
      </div>
      {items.map(([Icon, place], i) => (
        <span key={i} aria-hidden className={cx('absolute flex size-14 items-center justify-center rounded-2xl bg-white/10 text-white ring-1 ring-white/20', place)}>
          <Icon className="size-7" />
        </span>
      ))}
    </div>
  );
}
