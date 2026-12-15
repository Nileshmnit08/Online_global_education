'use client';

import { Languages, Loader2 } from 'lucide-react';
import { useId } from 'react';
import { useLocale, useT } from '@/i18n/client';
import { isLocale, LANGUAGE_NAMES, LOCALES } from '@/i18n/config';
import { cx } from './ui';

/**
 * The language picker. A native select: it works with keyboard, touch and screen readers everywhere, and
 * each option is named in its own language and marked with that language for correct pronunciation.
 */
export function LanguageSelect({ tone = 'light', className }: { tone?: 'light' | 'dark'; className?: string }) {
  const t = useT();
  const { locale, setLocale, changing } = useLocale();
  const id = useId();
  const Icon = changing ? Loader2 : Languages;
  return (
    <div className={cx('relative', className)}>
      {/* "Choose language", not "Language": the course catalogue has its own "Language" filter on the same page. */}
      <label htmlFor={id} className="sr-only">{t('language.choose')}</label>
      <Icon className={cx('pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2', changing && 'motion-safe:animate-spin', tone === 'dark' ? 'text-slate-300' : 'text-slate-500')} aria-hidden />
      <select
        id={id}
        value={locale}
        aria-busy={changing}
        onChange={(e) => isLocale(e.target.value) && setLocale(e.target.value)}
        className={cx(
          'min-h-11 w-full cursor-pointer appearance-none rounded-lg border py-2 pr-8 pl-8 text-sm font-semibold',
          tone === 'dark' ? 'border-white/30 bg-navy-800 text-white' : 'border-slate-300 bg-white text-slate-800',
        )}
      >
        {LOCALES.map((code) => (
          <option key={code} value={code} lang={code}>{LANGUAGE_NAMES[code].native}</option>
        ))}
      </select>
      <span aria-hidden className={cx('pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs', tone === 'dark' ? 'text-slate-300' : 'text-slate-500')}>▾</span>
      <span className="sr-only" aria-live="polite">{changing ? t('language.changing') : ''}</span>
    </div>
  );
}
