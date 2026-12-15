'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { Check, ChevronDown, Copy, ExternalLink, MessageCircle, Send } from 'lucide-react';
import { useId, useRef, useState, type ReactNode, type Ref } from 'react';
import { useForm } from 'react-hook-form';
import { Button, cx, Field } from '@/components/ui';
import { useT } from '@/i18n/client';
import {
  CATEGORY_KEYS, ENQUIRY_CATEGORIES, enquiryMessage, enquirySchema, LIMITS, WHATSAPP_DISPLAY, whatsappUrl,
  type EnquiryCategory, type EnquiryLabels, type EnquiryValues,
} from '@/lib/whatsapp';

export const whatsappButton =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-green-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-green-800';

/** A link that opens WhatsApp in a new tab, or the WhatsApp app on a phone. `label` already names the new tab. */
export function WhatsAppLink({ message, children, className, label }: { message?: string; children: ReactNode; className?: string; label?: string }) {
  return (
    <a href={whatsappUrl(message)} target="_blank" rel="noopener noreferrer" aria-label={label} className={cx(whatsappButton, className)}>
      {children}
    </a>
  );
}

/** The WhatsApp button that stays in the corner of every public page. */
export function FloatingWhatsApp() {
  const t = useT();
  return (
    <a
      href={whatsappUrl()}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={t('support.floating')}
      className="fixed right-4 bottom-4 z-40 flex size-14 items-center justify-center rounded-full bg-green-700 text-white shadow-lg ring-4 ring-white transition hover:bg-green-800 motion-safe:hover:scale-105 sm:right-6 sm:bottom-6"
    >
      <MessageCircle className="size-7" aria-hidden />
    </a>
  );
}

// ------------------------------------------------------------------ form controls

const control = (error?: string) => cx('w-full rounded-lg border bg-white px-3 text-sm', error ? 'border-red-500' : 'border-slate-300');

function FieldShell({ id, label, error, hint, children }: { id: string; label: string; error?: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-semibold">{label}</label>
      {children}
      {error ? <p id={`${id}-error`} className="mt-1 text-xs text-red-600">{error}</p> : hint && <p id={`${id}-hint`} className="mt-1 text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

const described = (id: string, error?: string, hint?: boolean) => (error ? `${id}-error` : hint ? `${id}-hint` : undefined);

// ------------------------------------------------------------------ enquiry form

const EMPTY: EnquiryValues = { fullName: '', email: '', mobile: '', category: '' as EnquiryCategory, subject: '', message: '' };

export function EnquiryForm() {
  const t = useT();
  const { register, handleSubmit, watch, formState: { errors } } = useForm<EnquiryValues>({
    resolver: zodResolver(enquirySchema),
    defaultValues: EMPTY,
    mode: 'onTouched',
  });
  const [prepared, setPrepared] = useState<string | null>(null);
  const handoff = useRef<HTMLDivElement>(null);
  const messageLength = watch('message')?.length ?? 0;
  const categoryName = (c: EnquiryCategory) => t(`contact.categories.${CATEGORY_KEYS[c]}`);
  const err = (message?: string) => t.maybe(message);

  const submit = handleSubmit((values) => {
    // The message is written in the visitor's language, as they will see it in WhatsApp before sending.
    const labels: EnquiryLabels = {
      greeting: t('whatsapp.enquiry.greeting'), intro: t('whatsapp.enquiry.intro'), name: t('whatsapp.enquiry.name'),
      email: t('whatsapp.enquiry.email'), mobile: t('whatsapp.enquiry.mobile'), category: t('whatsapp.enquiry.category'),
      subject: t('whatsapp.enquiry.subject'), message: t('whatsapp.enquiry.message'), closing: t('whatsapp.enquiry.closing'),
    };
    const text = enquiryMessage(values, labels, categoryName(values.category));
    setPrepared(text);
    // Opened straight from the click, so pop-up blockers allow it. Whether WhatsApp actually opened cannot
    // be known from here, so the next steps and a fallback are always shown.
    window.open(whatsappUrl(text), '_blank', 'noopener,noreferrer');
    requestAnimationFrame(() => handoff.current?.focus());
  }, () => setPrepared(null));

  return (
    <div className="space-y-5">
      <form onSubmit={submit} noValidate aria-label={t('contact.form.label')} className="space-y-4">
        <p className="text-xs text-slate-600">{t('contact.form.required')}</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('contact.form.fullName')} autoComplete="name" maxLength={LIMITS.name} aria-required error={err(errors.fullName?.message)} {...register('fullName')} />
          <div>
            <FieldShell id="category" label={t('contact.form.category')} error={err(errors.category?.message)}>
              <select id="category" aria-required aria-invalid={!!errors.category} aria-describedby={described('category', errors.category?.message)} className={cx(control(errors.category?.message), 'min-h-11')} {...register('category')}>
                <option value="">{t('contact.form.chooseCategory')}</option>
                {ENQUIRY_CATEGORIES.map((c) => <option key={c} value={c}>{categoryName(c)}</option>)}
              </select>
            </FieldShell>
          </div>
          <Field label={t('contact.form.email')} type="email" autoComplete="email" inputMode="email" maxLength={LIMITS.email} error={err(errors.email?.message)} {...register('email')} />
          <Field label={t('contact.form.mobile')} type="tel" autoComplete="tel" inputMode="tel" maxLength={LIMITS.mobile} error={err(errors.mobile?.message)} {...register('mobile')} />
        </div>
        <Field label={t('contact.form.subject')} maxLength={LIMITS.subject} aria-required error={err(errors.subject?.message)} {...register('subject')} />
        <FieldShell id="message" label={t('contact.form.message')} error={err(errors.message?.message)} hint={t('contact.form.characters', { count: messageLength, max: LIMITS.message })}>
          <textarea id="message" rows={6} maxLength={LIMITS.message} aria-required aria-invalid={!!errors.message} aria-describedby={described('message', errors.message?.message, true)}
            className={cx(control(errors.message?.message), 'py-2')} {...register('message')} />
        </FieldShell>
        <p className="text-xs text-slate-600">{t('contact.form.nothingSent', { number: WHATSAPP_DISPLAY })}</p>
        <Button type="submit" className="w-full bg-green-700 hover:bg-green-800 sm:w-auto"><Send className="size-4" aria-hidden />{t('contact.form.submit')}</Button>
      </form>
      {prepared && <Handoff ref={handoff} message={prepared} />}
    </div>
  );
}

// ------------------------------------------------------------------ after the form: next steps and fallback

function Handoff({ message, ref }: { message: string; ref: Ref<HTMLDivElement> }) {
  const t = useT();
  const [copy, setCopy] = useState<'idle' | 'copied' | 'manual'>('idle');
  const box = useId();
  async function copyMessage() {
    try {
      await navigator.clipboard.writeText(message);
      setCopy('copied');
    } catch {
      setCopy('manual');
      requestAnimationFrame(() => (document.getElementById(box) as HTMLTextAreaElement | null)?.select());
    }
  }
  return (
    <div ref={ref} tabIndex={-1} role="status" aria-labelledby={`${box}-title`} className="space-y-3 rounded-2xl border border-green-200 bg-green-50 p-4 text-sm outline-none sm:p-5">
      <h3 id={`${box}-title`} className="text-base font-bold text-green-900">{t('contact.handoff.title')}</h3>
      <p className="text-slate-800">
        {t('contact.handoff.opened')} <strong>{t('contact.handoff.notSent')}</strong>
      </p>
      <p className="text-slate-700">{t('contact.handoff.fallback', { number: WHATSAPP_DISPLAY })}</p>
      <div className="flex flex-wrap gap-2">
        <WhatsAppLink message={message}><ExternalLink className="size-4" aria-hidden />{t('contact.handoff.again')}</WhatsAppLink>
        <Button type="button" variant="outline" onClick={copyMessage}>
          {copy === 'copied' ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
          {t(copy === 'copied' ? 'contact.handoff.copied' : 'contact.handoff.copy')}
        </Button>
      </div>
      <p aria-live="polite" className="text-xs text-slate-700">
        {copy === 'copied' ? t('contact.handoff.copiedNote') : copy === 'manual' ? t('contact.handoff.manualNote') : ''}
      </p>
      {copy === 'manual' && (
        <>
          <label htmlFor={box} className="block text-xs font-semibold">{t('contact.handoff.yourMessage')}</label>
          <textarea id={box} readOnly rows={8} value={message} className="w-full rounded-lg border border-slate-300 bg-white p-2 text-xs" />
        </>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ FAQ

export function Faq({ items }: { items: { q: string; a: ReactNode }[] }) {
  const [open, setOpen] = useState<number | null>(null);
  const base = useId();
  return (
    <div className="divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white">
      {items.map(({ q, a }, i) => {
        const expanded = open === i;
        return (
          <div key={q}>
            <h3>
              <button type="button" id={`${base}-q${i}`} aria-expanded={expanded} aria-controls={`${base}-a${i}`} onClick={() => setOpen(expanded ? null : i)}
                className="flex min-h-12 w-full items-center justify-between gap-3 px-4 py-3 text-left text-sm font-semibold hover:bg-slate-50 sm:px-5">
                {q}
                <ChevronDown className={cx('size-4 shrink-0 text-slate-500 motion-safe:transition-transform', expanded && 'rotate-180')} aria-hidden />
              </button>
            </h3>
            <div id={`${base}-a${i}`} role="region" aria-labelledby={`${base}-q${i}`} hidden={!expanded} className="px-4 pb-4 text-sm text-slate-700 sm:px-5">
              {a}
            </div>
          </div>
        );
      })}
    </div>
  );
}
