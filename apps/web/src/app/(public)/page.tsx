import {
  ArrowRight, BarChart3, BookOpen, Brain, Globe, GraduationCap, Headset, Landmark, Laptop, Layers, MessageCircle, Phone, Presentation, Target,
  UserCheck, Users, type LucideIcon,
} from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ConnectedGlobe } from '@/components/about-art';
import { CourseGrid } from '@/components/catalogue';
import { buttonClass, cx } from '@/components/ui';
import { getT } from '@/i18n/server';
import type { MessageKey, T } from '@/i18n/translate';
import { HELPLINE_TEL, WHATSAPP_DISPLAY, whatsappUrl } from '@/lib/whatsapp';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  const title = t('meta.homeTitle');
  const description = t('meta.homeDescription');
  return { title: { absolute: title }, description, openGraph: { title, description, type: 'website', locale: t.locale } };
}

const FEATURES: [LucideIcon, MessageKey][] = [
  [Globe, 'home.features.global'], [Laptop, 'home.features.flexible'], [UserCheck, 'home.features.tutors'], [Layers, 'home.features.progress'],
];

// The audience cards are linked from the footer (/#students …); every call to action goes to a page that exists.
const AUDIENCES = [
  { id: 'students', icon: GraduationCap, href: '/courses', tone: 'from-blue-100 to-blue-50 text-blue-700', link: 'text-blue-700' },
  { id: 'tutors', icon: Presentation, href: '/register', tone: 'from-orange-100 to-amber-50 text-orange-600', link: 'text-orange-700' },
  { id: 'parents', icon: Users, href: '/register', tone: 'from-green-100 to-emerald-50 text-green-700', link: 'text-green-700' },
  { id: 'institutions', icon: Landmark, href: '/contact', tone: 'from-violet-100 to-indigo-50 text-violet-700', link: 'text-violet-700' },
] as const;

// Only what the platform does today: approved tutors, structured courses, assignments, examinations and progress.
const WHY: [LucideIcon, string, string][] = [
  [Target, 'boundaries', 'bg-blue-50 text-blue-700'],
  [Users, 'tutors', 'bg-sky-50 text-sky-700'],
  [Layers, 'structured', 'bg-amber-50 text-amber-700'],
  [Brain, 'knowledge', 'bg-violet-50 text-violet-700'],
];

function Chip({ icon: Icon, title, text, tone, className }: { icon: LucideIcon; title: string; text: string; tone: string; className: string }) {
  return (
    <div className={cx('absolute z-10 flex max-w-[46%] items-center gap-2 rounded-2xl border border-white bg-white/90 p-2.5 shadow-lg backdrop-blur sm:gap-3 sm:p-3', className)}>
      <span className={cx('flex size-9 shrink-0 items-center justify-center rounded-xl sm:size-11', tone)}><Icon className="size-5 sm:size-6" aria-hidden /></span>
      <span className="min-w-0 text-start leading-tight">
        <span className="block text-sm font-bold text-navy-900">{title}</span>
        <span className="block text-[11px] text-slate-600 sm:text-xs">{text}</span>
      </span>
    </div>
  );
}

/** The hero picture: the connected globe, with learning, education and community floating around it. */
function HeroArt({ t }: { t: T }) {
  // The floating tiles are decoration: on phones they would crowd the four chips, so they appear from 640px.
  const tile = 'absolute max-sm:hidden flex items-center justify-center rounded-3xl bg-white shadow-xl ring-1 ring-slate-100 motion-safe:animate-float';
  return (
    <div className="relative mx-auto aspect-[6/5] w-full max-w-xl">
      <div aria-hidden className="absolute inset-[6%] rounded-full bg-blue-200/40 blur-3xl" />
      <ConnectedGlobe className="absolute top-[8%] left-1/2 w-[70%] -translate-x-1/2" label={t('home.art.label')} />
      {/* The three floating education cards: learning, education and community. */}
      <span aria-hidden className={cx(tile, 'top-[38%] left-[6%] size-16 sm:size-20')}><BookOpen className="size-8 text-blue-700 sm:size-10" /></span>
      <span aria-hidden className={cx(tile, 'top-[2%] left-1/2 size-14 -translate-x-1/2 [animation-delay:1.2s] sm:size-16')}><GraduationCap className="size-7 text-blue-700 sm:size-9" /></span>
      <span aria-hidden className={cx(tile, 'top-[40%] right-[6%] size-16 [animation-delay:2.4s] sm:size-20')}><Users className="size-8 text-blue-700 sm:size-10" /></span>
      <Chip icon={BookOpen} title={t('home.art.learnTitle')} text={t('home.art.learnText')} tone="bg-blue-50 text-blue-700" className="top-[8%] left-0" />
      <Chip icon={GraduationCap} title={t('home.art.growTitle')} text={t('home.art.growText')} tone="bg-violet-50 text-violet-700" className="top-[8%] right-0" />
      <Chip icon={Users} title={t('home.art.connectTitle')} text={t('home.art.connectText')} tone="bg-amber-50 text-amber-600" className="bottom-[4%] left-0" />
      <Chip icon={BarChart3} title={t('home.art.achieveTitle')} text={t('home.art.achieveText')} tone="bg-green-50 text-green-700" className="right-0 bottom-[4%]" />
    </div>
  );
}

const heading = 'text-2xl font-extrabold text-navy-900 md:text-3xl';

function SectionTitle({ id, children, text }: { id: string; children: string; text?: string }) {
  return (
    <div className="mb-8 text-center">
      <div className="flex items-center justify-center gap-4">
        <span aria-hidden className="hidden h-px w-16 bg-blue-200 sm:block" />
        <h2 id={id} className={heading}>{children}</h2>
        <span aria-hidden className="hidden h-px w-16 bg-blue-200 sm:block" />
      </div>
      {text && <p className="mt-2 text-slate-600">{text}</p>}
    </div>
  );
}

export default async function Home() {
  const t = await getT();
  return (
    <>
      {/* Hero */}
      <section aria-labelledby="home-title" className="overflow-hidden bg-linear-to-br from-blue-50 via-white to-indigo-100">
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 py-12 md:py-16 lg:grid-cols-[1fr_1.05fr]">
          <div>
            <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-blue-100 bg-white px-3 py-1.5 text-sm font-semibold text-navy-900 shadow-sm">
              <Globe className="size-4 text-blue-700" aria-hidden />{t('home.badge')}
            </p>
            <h1 id="home-title" className="text-4xl leading-[1.08] font-extrabold text-navy-900 sm:text-5xl xl:text-6xl">{t('home.title')}</h1>
            <p className="mt-5 max-w-xl text-lg text-slate-700">{t('home.subtitle')}</p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link href="/register" className={cx(buttonClass(), 'px-6 text-base')}>{t('home.getStarted')}<ArrowRight className="size-4 rtl:rotate-180" aria-hidden /></Link>
              <Link href="/courses" className={cx(buttonClass('outline'), 'border-blue-600 px-6 text-base text-navy-900')}>{t('home.exploreCourses')}</Link>
            </div>
            <ul className="mt-10 grid max-w-xl grid-cols-2 gap-4 sm:grid-cols-4">
              {FEATURES.map(([Icon, key]) => (
                <li key={key} className="flex flex-col items-center gap-2 text-center text-sm font-medium text-slate-700">
                  <Icon className="size-7 text-blue-700" aria-hidden />{t(key)}
                </li>
              ))}
            </ul>
          </div>
          <HeroArt t={t} />
        </div>
      </section>

      <div className="mx-auto max-w-7xl space-y-16 px-4 py-14 md:space-y-20">
        {/* Learning for everyone */}
        <section aria-labelledby="everyone">
          <SectionTitle id="everyone" text={t('home.everyone.text')}>{t('home.everyone.title')}</SectionTitle>
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {AUDIENCES.map(({ id, icon: Icon, href, tone, link }) => (
              <li key={id} id={id} className="scroll-mt-24">
                <article className="group flex h-full gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:shadow-md motion-safe:hover:-translate-y-0.5">
                  <span className={cx('flex size-16 shrink-0 items-center justify-center rounded-2xl bg-linear-to-br', tone)}><Icon className="size-8" aria-hidden /></span>
                  <div className="flex min-w-0 flex-col">
                    <h3 className="text-lg font-bold text-navy-900">{t(`home.everyone.${id}Title`)}</h3>
                    <p className="mt-1 flex-1 text-sm text-slate-600">{t(`home.everyone.${id}Text`)}</p>
                    <Link href={href} className={cx('mt-3 inline-flex min-h-11 items-center gap-1 self-start text-sm font-semibold hover:underline', link)}>
                      {t(`home.everyone.${id}Cta`)}<ArrowRight className="size-4 rtl:rotate-180 motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5" aria-hidden />
                    </Link>
                  </div>
                </article>
              </li>
            ))}
          </ul>
        </section>

        {/* Featured courses: live from the catalogue */}
        <section aria-labelledby="featured">
          <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
            <h2 id="featured" className={heading}>{t('home.featured')}</h2>
            <Link href="/courses" className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-blue-700 hover:underline">
              {t('common.viewAll')}<ArrowRight className="size-4 rtl:rotate-180" aria-hidden />
            </Link>
          </div>
          <CourseGrid limit={6} />
        </section>

        {/* Why */}
        <section aria-labelledby="why">
          <SectionTitle id="why">{t('home.why.title')}</SectionTitle>
          <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4 lg:divide-x lg:divide-slate-200 rtl:lg:divide-x-reverse">
            {WHY.map(([Icon, key, tone]) => (
              <li key={key} className="flex gap-4 lg:px-5">
                <span className={cx('flex size-14 shrink-0 items-center justify-center rounded-full', tone)}><Icon className="size-7" aria-hidden /></span>
                <div>
                  <h3 className="font-bold text-navy-900">{t(`home.why.${key}Title` as MessageKey)}</h3>
                  <p className="mt-1 text-sm text-slate-600">{t(`home.why.${key}Text` as MessageKey)}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        {/* Helpline and WhatsApp */}
        <section aria-labelledby="help" className="grid items-center gap-6 rounded-3xl border border-blue-100 bg-white p-6 shadow-sm sm:p-8 sm:grid-cols-[auto_1fr] lg:grid-cols-[auto_1fr_auto]">
          <span className="flex size-16 items-center justify-center rounded-2xl bg-blue-50 text-blue-700"><Headset className="size-9" aria-hidden /></span>
          <div>
            <h2 id="help" className="text-xl font-extrabold text-navy-900 md:text-2xl">{t('support.title')}</h2>
            <p className="mt-1 text-slate-600">{t('support.text')}</p>
            <p className="mt-1 text-xs text-slate-500">{t('support.note')}</p>
          </div>
          <div className="flex flex-wrap gap-3 sm:col-span-2 lg:col-span-1">
            <a href={HELPLINE_TEL} aria-label={t('support.callAria', { number: WHATSAPP_DISPLAY })} className={buttonClass('outline')}>
              <Phone className="size-4" aria-hidden />{t('support.call')}<span className="font-normal whitespace-nowrap text-slate-600">{WHATSAPP_DISPLAY}</span>
            </a>
            <a href={whatsappUrl(t('whatsapp.platform'))} target="_blank" rel="noopener noreferrer" aria-label={t('support.whatsappAria')}
              className={cx(buttonClass(), 'bg-green-700 hover:bg-green-800')}>
              <MessageCircle className="size-4" aria-hidden />{t('support.whatsapp')}
            </a>
          </div>
        </section>

        {/* Final call to action */}
        <section aria-labelledby="start" className="relative overflow-hidden rounded-3xl bg-linear-to-r from-blue-700 via-blue-600 to-indigo-600 px-6 py-10 text-white sm:px-10">
          <div aria-hidden className="absolute -top-16 -left-10 size-56 rounded-full bg-white/10 blur-2xl" />
          <div className="relative grid items-center gap-6 lg:grid-cols-[auto_1fr_auto]">
            <span aria-hidden className="hidden size-24 items-center justify-center rounded-3xl bg-white/15 lg:flex"><GraduationCap className="size-14" /></span>
            <div className="text-center lg:text-start">
              <h2 id="start" className="text-2xl font-extrabold md:text-3xl">{t('home.final.title')}</h2>
              <p className="mt-2 text-blue-50">{t('home.final.text')}</p>
            </div>
            <div className="flex flex-wrap justify-center gap-3">
              <Link href="/courses" className="inline-flex min-h-11 items-center rounded-lg bg-white px-5 py-2 text-sm font-semibold text-navy-900 transition hover:bg-blue-50">{t('home.exploreCourses')}</Link>
              <Link href="/register" className="inline-flex min-h-11 items-center gap-2 rounded-lg border-2 border-white px-5 py-2 text-sm font-semibold text-white transition hover:bg-white/10">
                {t('home.getStarted')}<ArrowRight className="size-4 rtl:rotate-180" aria-hidden />
              </Link>
            </div>
          </div>
        </section>
      </div>
    </>
  );
}
