/**
 * Locale-aware formatting for dates, times, numbers, percentages, and currencies.
 * Language (locale) is kept independent from timezone and currency so e.g. a French-speaking
 * learner in India can format dates in French while keeping Asia/Kolkata and INR.
 */

function toDate(value: Date | string | number): Date | null {
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function formatDate(
  value: Date | string | number,
  locale: string,
  options: Intl.DateTimeFormatOptions = { dateStyle: 'medium' },
  timeZone?: string,
): string {
  const d = toDate(value);
  if (!d) return '';
  try {
    return new Intl.DateTimeFormat(locale, timeZone ? { ...options, timeZone } : options).format(d);
  } catch {
    return new Intl.DateTimeFormat('en', options).format(d);
  }
}

export function formatTime(
  value: Date | string | number,
  locale: string,
  options: Intl.DateTimeFormatOptions = { timeStyle: 'short' },
  timeZone?: string,
): string {
  const d = toDate(value);
  if (!d) return '';
  try {
    return new Intl.DateTimeFormat(locale, timeZone ? { ...options, timeZone } : options).format(d);
  } catch {
    return new Intl.DateTimeFormat('en', options).format(d);
  }
}

export function formatDateTime(
  value: Date | string | number,
  locale: string,
  options: Intl.DateTimeFormatOptions = { dateStyle: 'medium', timeStyle: 'short' },
  timeZone?: string,
): string {
  const d = toDate(value);
  if (!d) return '';
  try {
    return new Intl.DateTimeFormat(locale, timeZone ? { ...options, timeZone } : options).format(d);
  } catch {
    return new Intl.DateTimeFormat('en', options).format(d);
  }
}

export function formatNumber(
  value: number,
  locale: string,
  options?: Intl.NumberFormatOptions,
): string {
  if (!Number.isFinite(value)) return '';
  try {
    return new Intl.NumberFormat(locale, options).format(value);
  } catch {
    return new Intl.NumberFormat('en', options).format(value);
  }
}

export function formatPercent(value: number, locale: string, maximumFractionDigits = 0): string {
  if (!Number.isFinite(value)) return '';
  try {
    return new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits }).format(value);
  } catch {
    return new Intl.NumberFormat('en', { style: 'percent', maximumFractionDigits }).format(value);
  }
}

export function formatCurrency(
  amount: number,
  currency: string,
  locale: string,
  options?: Intl.NumberFormatOptions,
): string {
  if (!Number.isFinite(amount)) return '';
  try {
    return new Intl.NumberFormat(locale, { style: 'currency', currency, ...options }).format(amount);
  } catch {
    return new Intl.NumberFormat('en', { style: 'currency', currency, ...options }).format(amount);
  }
}
