import {
  ArrowRight, Check, Compass, Globe, GraduationCap, Laptop, Layers, MessageCircle, Presentation, RefreshCw, School, TrendingUp, Users,
} from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { ConnectedGlobe, HeroArt, IdeaArt } from '@/components/about-art';
import { LearningJourney, Reveal } from '@/components/about';
import { buttonClass, cx } from '@/components/ui';
import { getT } from '@/i18n/server';
import type { MessageKey } from '@/i18n/translate';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  const title = t('meta.aboutTitle');
  const description = t('meta.aboutDescription');
  return { title: { absolute: title }, description, openGraph: { title, description, type: 'website', locale: t.locale } };
}

// Every principle below is a belief or describes what the platform already does; nothing planned is presented as live.
const DIFFERENT = [
  { icon: Users, key: 'student' },
  { icon: Laptop, key: 'human' },
  { icon: Layers, key: 'concept' },
  { icon: Globe, key: 'global' },
  { icon: RefreshCw, key: 'continuous' },
  { icon: TrendingUp, key: 'progress' },
] as const;

// Colours follow each portal's accent: student blue, tutor violet, parent green.
const AUDIENCES = [
  { icon: GraduationCap, key: 'students', href: '/courses', tone: 'bg-blue-50 text-blue-700', bar: 'bg-blue-600' },
  { icon: Presentation, key: 'tutors', href: '/register', tone: 'bg-violet-50 text-violet-700', bar: 'bg-violet-600' },
  { icon: Users, key: 'parents', href: '/register', tone: 'bg-green-50 text-green-700', bar: 'bg-green-600' },
  { icon: School, key: 'institutions', href: '/contact', tone: 'bg-amber-50 text-amber-700', bar: 'bg-amber-500' },
] as const;

const MISSION = ['m1', 'm2', 'm3', 'm4', 'm5', 'm6'] as const;
const COMMITMENTS = ['c1', 'c2', 'c3', 'c4', 'c5', 'c6'] as const;

function Eyebrow({ children, light }: { children: ReactNode; light?: boolean }) {
  return <p className={cx('mb-2 text-xs font-bold tracking-[0.18em] uppercase', light ? 'text-violet-200' : 'text-violet-700')}>{children}</p>;
}

const h2 = 'text-3xl font-extrabold leading-tight text-navy-900 md:text-4xl';
const accent = 'bg-linear-to-r from-violet-700 to-blue-700 bg-clip-text text-transparent';

export default async function About() {
  const t = await getT();
  const a = (key: string) => t(`about.${key}` as MessageKey);
  return (
    <div className="overflow-x-clip">
      {/* A. Hero */}
      <section aria-labelledby="about-title" className="bg-linear-to-br from-blue-50 via-white to-violet-100">
        <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-14 md:grid-cols-[1.1fr_1fr] md:py-20">
          <div>
            <Eyebrow>{a('eyebrow')}</Eyebrow>
            <h1 id="about-title" className="text-4xl font-extrabold leading-[1.1] text-navy-900 sm:text-5xl lg:text-6xl">
              {a('heroTitle')} <span className={accent}>{a('heroAccent')}</span>
            </h1>
            <p className="mt-5 max-w-xl text-lg text-slate-700">{a('heroText')}</p>
            <p className="mt-3 max-w-xl text-slate-600">{a('heroText2')}</p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link href="/courses" className={buttonClass()}>{a('explorePlatform')}<ArrowRight className="size-4 rtl:rotate-180" aria-hidden /></Link>
              <Link href="/contact" className={buttonClass('outline')}>{a('connect')}</Link>
            </div>
          </div>
          <HeroArt text={{
            label: a('art.globe'), learn: a('art.learn'), learnSub: a('art.learnSub'), retain: a('art.retain'), retainSub: a('art.retainSub'),
            apply: a('art.apply'), applySub: a('art.applySub'), grow: a('art.grow'), growSub: a('art.growSub'),
          }} />
        </div>
      </section>

      <div className="space-y-20 py-16 md:space-y-28 md:py-24">
        {/* B. Our story */}
        <Reveal>
          <section aria-labelledby="story" className="mx-auto grid max-w-6xl items-center gap-10 px-4 md:grid-cols-[5fr_6fr]">
            <IdeaArt label={a('art.idea')} />
            <div>
              <Eyebrow>{a('story.eyebrow')}</Eyebrow>
              <h2 id="story" className={h2}>{a('story.title')} <span className={accent}>{a('story.accent')}</span></h2>
              <div className="mt-5 space-y-4 text-slate-700">
                <p>{a('story.p1')} <em>{a('story.p1Question')}</em></p>
                <p>{a('story.p2')}</p>
                <p>{a('story.p3')}</p>
                <p>{a('story.p4')}</p>
                <p>{a('story.p5')}</p>
                <p>{a('story.p6')}</p>
              </div>
            </div>
          </section>
        </Reveal>

        <Reveal className="mx-auto max-w-4xl px-4">
          <figure className="relative rounded-3xl bg-white px-6 py-10 text-center shadow-sm ring-1 ring-slate-200 sm:px-12">
            <span aria-hidden className="absolute -top-6 left-1/2 flex size-12 -translate-x-1/2 items-center justify-center rounded-full bg-violet-700 text-3xl leading-none font-black text-white">“</span>
            <blockquote className="text-xl leading-relaxed font-semibold text-navy-900 md:text-2xl">{a('quote')}</blockquote>
            <figcaption className="mt-4 text-sm font-semibold text-violet-700">{a('quoteCaption')}</figcaption>
          </figure>
        </Reveal>

        {/* C. Learning philosophy */}
        <Reveal>
          <section aria-labelledby="philosophy" className="bg-linear-to-b from-violet-50 to-transparent py-14">
            <div className="mx-auto max-w-6xl px-4">
              <div className="mb-10 text-center">
                <Eyebrow>{a('philosophy.eyebrow')}</Eyebrow>
                <h2 id="philosophy" className={h2}>{a('philosophy.title')} <span className={cx('block', accent)}>{a('philosophy.accent')}</span></h2>
                <p className="mx-auto mt-3 max-w-2xl text-slate-600">{a('philosophy.intro')}</p>
              </div>
              <LearningJourney />
            </div>
          </section>
        </Reveal>

        {/* D. Why we are different */}
        <Reveal>
          <section aria-labelledby="different" className="mx-auto max-w-6xl px-4">
            <div className="mb-8 grid gap-4 md:grid-cols-2 md:items-end">
              <div>
                <Eyebrow>{a('different.eyebrow')}</Eyebrow>
                <h2 id="different" className={h2}>{a('different.title')}</h2>
              </div>
              <p className="text-slate-600 md:border-s md:border-slate-200 md:ps-6">{a('different.intro')}</p>
            </div>
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {DIFFERENT.map(({ icon: Icon, key }) => (
                <li key={key} className="flex gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition motion-safe:hover:-translate-y-0.5 hover:shadow-md">
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700"><Icon className="size-6" aria-hidden /></span>
                  <div>
                    <h3 className="font-bold text-navy-900">{a(`different.${key}Title`)}</h3>
                    <p className="mt-1 text-sm text-slate-600">{a(`different.${key}Text`)}</p>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        </Reveal>

        {/* E. A platform for everyone */}
        <Reveal>
          <section aria-labelledby="everyone" className="mx-auto max-w-6xl px-4">
            <div className="mb-8 text-center">
              <Eyebrow>{a('everyone.eyebrow')}</Eyebrow>
              <h2 id="everyone" className={h2}>{a('everyone.title')}</h2>
            </div>
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {AUDIENCES.map(({ icon: Icon, key, href, tone, bar }) => (
                <li key={key} className="group relative flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white p-6 shadow-sm transition motion-safe:hover:-translate-y-1 hover:shadow-lg">
                  <span aria-hidden className={cx('absolute inset-x-0 top-0 h-1', bar)} />
                  <span className={cx('mb-4 flex size-12 items-center justify-center rounded-2xl', tone)}><Icon className="size-6" aria-hidden /></span>
                  <h3 className="text-lg font-bold text-navy-900">{a(`everyone.${key}Title`)}</h3>
                  <p className="mt-2 flex-1 text-sm text-slate-600">{a(`everyone.${key}Text`)}</p>
                  <Link href={href} className="mt-5 inline-flex min-h-11 items-center gap-1 self-start text-sm font-semibold text-blue-700 hover:underline">
                    {a(`everyone.${key}Cta`)}<ArrowRight className="size-4 rtl:rotate-180 motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        </Reveal>

        {/* F. Vision */}
        <Reveal>
          <section aria-labelledby="vision" className="bg-navy-900 text-white">
            <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-16 md:grid-cols-[3fr_2fr] md:py-20">
              <div>
                <Eyebrow light>{a('vision.eyebrow')}</Eyebrow>
                <h2 id="vision" className="text-3xl font-extrabold leading-tight md:text-4xl">{a('vision.title')}</h2>
                <div className="mt-5 space-y-4 text-slate-200">
                  <p>{a('vision.p1')}</p>
                  <p>{a('vision.p2')}</p>
                  <p className="font-semibold text-white">{a('vision.p3')}</p>
                </div>
              </div>
              <ConnectedGlobe className="mx-auto w-full max-w-xs md:max-w-sm" label={a('art.vision')} />
            </div>
          </section>
        </Reveal>

        {/* G. Mission */}
        <Reveal>
          <section aria-labelledby="mission" className="mx-auto max-w-6xl px-4">
            <div className="grid gap-10 lg:grid-cols-[2fr_3fr]">
              <div>
                <Eyebrow>{a('mission.eyebrow')}</Eyebrow>
                <h2 id="mission" className={h2}>{a('mission.title')}</h2>
                <Compass className="mt-6 hidden size-20 text-violet-200 lg:block" aria-hidden />
              </div>
              <ol className="grid gap-3 sm:grid-cols-2">
                {MISSION.map((key, i) => (
                  <li key={key} className="flex gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-violet-700 text-sm font-bold text-white">{i + 1}</span>
                    <span className="text-sm text-slate-700">{a(`mission.${key}`)}</span>
                  </li>
                ))}
              </ol>
            </div>
          </section>
        </Reveal>

        {/* H. Commitment */}
        <Reveal>
          <section aria-labelledby="commitment" className="mx-auto max-w-6xl px-4">
            <div className="rounded-3xl bg-linear-to-br from-blue-50 via-white to-violet-100 p-6 ring-1 ring-slate-200 sm:p-10">
              <div className="mb-8 text-center">
                <Eyebrow>{a('commitment.eyebrow')}</Eyebrow>
                <h2 id="commitment" className={h2}>{a('commitment.title')} <span className={accent}>{a('commitment.accent')}</span></h2>
              </div>
              <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {COMMITMENTS.map((key) => (
                  <li key={key} className="flex items-start gap-3 rounded-xl bg-white/80 p-4 text-sm font-medium text-navy-900 shadow-sm">
                    <Check className="mt-0.5 size-5 shrink-0 text-green-700" aria-hidden />{a(`commitment.${key}`)}
                  </li>
                ))}
              </ul>
            </div>
          </section>
        </Reveal>

        {/* I. Final call to action */}
        <Reveal className="mx-auto max-w-6xl px-4">
          <section aria-labelledby="begin" className="relative overflow-hidden rounded-3xl bg-linear-to-br from-navy-900 via-navy-800 to-violet-900 px-6 py-14 text-center text-white sm:px-12">
            <div aria-hidden className="absolute -top-20 -right-20 size-64 rounded-full bg-violet-500/30 blur-3xl" />
            <div aria-hidden className="absolute -bottom-24 -left-16 size-64 rounded-full bg-blue-500/30 blur-3xl" />
            <h2 id="begin" className="relative text-3xl font-extrabold md:text-4xl">{a('final.title')}</h2>
            <p className="relative mx-auto mt-4 max-w-2xl text-slate-200">{a('final.text')}</p>
            <div className="relative mt-8 flex flex-wrap justify-center gap-3">
              <Link href="/courses" className={buttonClass()}>{a('final.courses')}<ArrowRight className="size-4 rtl:rotate-180" aria-hidden /></Link>
              <Link href="/contact" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-white/60 px-4 py-2 text-sm font-semibold text-white transition hover:bg-white/10">
                <MessageCircle className="size-4" aria-hidden />{a('final.team')}
              </Link>
            </div>
          </section>
        </Reveal>
      </div>
    </div>
  );
}
