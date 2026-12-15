import { BookOpen, GraduationCap, MessageCircle, Presentation } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { EnquiryForm, Faq, WhatsAppLink } from '@/components/contact';
import { buttonClass } from '@/components/ui';
import { getT } from '@/i18n/server';
import { WHATSAPP_DISPLAY } from '@/lib/whatsapp';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: { absolute: t('meta.contactTitle') }, description: t('meta.contactDescription') };
}

const link = 'font-semibold text-blue-700 underline-offset-2 hover:underline';

export default async function Contact() {
  const t = await getT();
  const opens = (label: string) => t('contact.opensWhatsApp', { label });

  const options = [
    {
      icon: MessageCircle,
      title: t('contact.whatsappTitle'),
      body: <><p className="font-semibold text-slate-900">{WHATSAPP_DISPLAY}</p><p>{t('contact.whatsappText')}</p></>,
      cta: t('contact.whatsappCta'),
      label: opens(t('contact.whatsappLabel')),
      message: t('whatsapp.general'),
    },
    {
      icon: BookOpen,
      title: t('contact.courseTitle'),
      body: <ul className="list-disc space-y-1 ps-5"><li>{t('contact.course1')}</li><li>{t('contact.course2')}</li><li>{t('contact.course3')}</li></ul>,
      cta: t('contact.courseCta'),
      label: opens(t('contact.courseLabel')),
      message: t('whatsapp.course'),
    },
    {
      icon: Presentation,
      title: t('contact.tutorTitle'),
      body: <ul className="list-disc space-y-1 ps-5"><li>{t('contact.tutor1')}</li><li>{t('contact.tutor2')}</li><li>{t('contact.tutor3')}</li></ul>,
      cta: t('contact.tutorCta'),
      label: opens(t('contact.tutorLabel')),
      message: t('whatsapp.tutor'),
    },
  ];

  // Answers describe only what the platform does today; anything else is a question for the team.
  const faq = [
    { q: t('contact.faq.q1'), a: <p>{t('contact.faq.a1Before')} <Link href="/courses" className={link}>{t('contact.faq.a1Link')}</Link>{t('contact.faq.a1After')}</p> },
    {
      q: t('contact.faq.q2'),
      a: <p><Link href="/register" className={link}>{t('contact.faq.a2Register')}</Link>{t('contact.faq.a2Middle')} <Link href="/courses" className={link}>{t('contact.faq.a2Link')}</Link>{t('contact.faq.a2After')}</p>,
    },
    { q: t('contact.faq.q3'), a: <p>{t('contact.faq.a3')}</p> },
    { q: t('contact.faq.q4'), a: <p><Link href="/register" className={link}>{t('contact.faq.a4Link')}</Link>{t('contact.faq.a4After')}</p> },
    { q: t('contact.faq.q5'), a: <p>{t('contact.faq.a5')}</p> },
    { q: t('contact.faq.q6'), a: <p>{t('contact.faq.a6Before')} <strong className="whitespace-nowrap">{WHATSAPP_DISPLAY}</strong>{t('contact.faq.a6After')}</p> },
  ];

  return (
    <div className="pb-24">
      <section aria-labelledby="contact-title" className="bg-linear-to-br from-blue-50 via-white to-green-50">
        <div className="mx-auto grid max-w-6xl items-center gap-8 px-4 py-14 md:grid-cols-[3fr_2fr] md:py-20">
          <div>
            <p className="mb-3 inline-flex items-center gap-2 rounded-full bg-white px-3 py-1 text-xs font-semibold text-blue-800 shadow-sm">
              <GraduationCap className="size-4" aria-hidden />{t('contact.badge')}
            </p>
            <h1 id="contact-title" className="text-4xl font-extrabold leading-tight text-navy-900 md:text-5xl">{t('contact.title')}</h1>
            <p className="mt-4 max-w-xl text-slate-700">{t('contact.intro')}</p>
            <div className="mt-6 flex flex-wrap gap-3">
              <WhatsAppLink message={t('whatsapp.general')} label={opens(t('contact.chat'))}><MessageCircle className="size-4" aria-hidden />{t('contact.chat')}</WhatsAppLink>
              <a href="#enquiry" className={buttonClass('outline')}>{t('contact.enquiry')}</a>
            </div>
          </div>
          <div aria-hidden className="hidden justify-center md:flex">
            <div className="relative size-64">
              <div className="absolute inset-0 rounded-[2.5rem] bg-white shadow-xl" />
              <BookOpen className="absolute top-10 left-10 size-16 text-blue-700" />
              <GraduationCap className="absolute right-10 bottom-10 size-16 text-violet-600" />
              <span className="absolute -top-4 -right-4 flex size-20 items-center justify-center rounded-3xl bg-green-700 text-white shadow-lg">
                <MessageCircle className="size-10" />
              </span>
            </div>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-6xl space-y-14 px-4 py-12">
        <section aria-labelledby="options">
          <h2 id="options" className="mb-4 text-2xl font-bold">{t('contact.helpTitle')}</h2>
          <div className="grid gap-4 md:grid-cols-3">
            {options.map(({ icon: Icon, title, body, cta, label, message }) => (
              <article key={title} className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition motion-safe:hover:-translate-y-0.5 hover:shadow-md">
                <span className="mb-3 flex size-11 items-center justify-center rounded-xl bg-blue-50"><Icon className="size-6 text-blue-700" aria-hidden /></span>
                <h3 className="text-lg font-bold">{title}</h3>
                <div className="mt-2 flex-1 space-y-1 text-sm text-slate-600">{body}</div>
                <WhatsAppLink message={message} label={label} className="mt-4 self-start">{cta}</WhatsAppLink>
              </article>
            ))}
          </div>
        </section>

        <section id="enquiry" aria-labelledby="enquiry-title" className="scroll-mt-20 grid gap-6 lg:grid-cols-[2fr_3fr]">
          <div>
            <h2 id="enquiry-title" className="text-2xl font-bold">{t('contact.formTitle')}</h2>
            <p className="mt-2 text-sm text-slate-700">{t('contact.formIntro')}</p>
            <ol className="mt-4 space-y-2 text-sm text-slate-700">
              {[t('contact.step1'), t('contact.step2'), t('contact.step3')].map((step, i) => (
                <li key={step} className="flex items-start gap-3">
                  <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-blue-600 text-xs font-bold text-white">{i + 1}</span>
                  {step}
                </li>
              ))}
            </ol>
          </div>
          <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
            <EnquiryForm />
          </div>
        </section>

        <section aria-labelledby="faq" className="mx-auto max-w-3xl">
          <h2 id="faq" className="mb-4 text-2xl font-bold">{t('contact.faqTitle')}</h2>
          <Faq items={faq} />
        </section>

        <section aria-labelledby="final-cta" className="rounded-3xl bg-navy-900 px-6 py-10 text-center text-white sm:px-10">
          <h2 id="final-cta" className="text-2xl font-bold md:text-3xl">{t('contact.finalTitle')}</h2>
          <p className="mx-auto mt-3 max-w-xl text-slate-200">{t('contact.finalText')}</p>
          <WhatsAppLink message={t('whatsapp.general')} label={opens(t('contact.finalCta'))} className="mt-6"><MessageCircle className="size-4" aria-hidden />{t('contact.finalCta')}</WhatsAppLink>
        </section>
      </div>
    </div>
  );
}
