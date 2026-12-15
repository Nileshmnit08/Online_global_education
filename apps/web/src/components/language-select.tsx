'use client';

import { Check, Globe, Languages, Loader2, Search, Star, X } from 'lucide-react';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  getLanguageEntry,
  LANGUAGE_REGIONS,
  searchLanguages,
  type LanguageEntry,
  type LanguageRegion,
} from '@/i18n/catalogue';
import { useLocale, useT } from '@/i18n/client';
import { cx } from './ui';

const RECENT_KEY = 'goe-recent-locales';
const FAVORITE_KEY = 'goe-favorite-locales';
const MAX_RECENT = 5;
const INITIAL_VISIBLE = 60;

function readStoredList(key: string): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function writeStoredList(key: string, values: string[]) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(values));
  } catch {
    // Ignore storage quota errors
  }
}

function StatusBadge({ status, t }: { status: LanguageEntry['status']; t: ReturnType<typeof useT> }) {
  if (status === 'published') {
    return (
      <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
        {t('language.statusPublished')}
      </span>
    );
  }
  if (status === 'in_translation') {
    return (
      <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700">
        {t('language.statusPartial')}
      </span>
    );
  }
  return (
    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
      {t('language.statusFallback')}
    </span>
  );
}

/**
 * Searchable worldwide language selector supporting 680+ ISO 639 / BCP 47 entries,
 * region filtering, recently used & favorite languages, native-script display, and keyboard navigation.
 */
export function LanguageSelect({ tone = 'light', className }: { tone?: 'light' | 'dark'; className?: string }) {
  const t = useT();
  const { locale, setLocale, changing } = useLocale();
  const id = useId();
  const listboxId = `${id}-listbox`;

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [region, setRegion] = useState<LanguageRegion | 'All'>('All');
  const [showAll, setShowAll] = useState(false);
  const [recentCodes, setRecentCodes] = useState<string[]>([]);
  const [favoriteCodes, setFavoriteCodes] = useState<string[]>([]);

  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setRecentCodes(readStoredList(RECENT_KEY));
    setFavoriteCodes(readStoredList(FAVORITE_KEY));
  }, []);

  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => searchRef.current?.focus(), 0);
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const currentEntry = useMemo(
    () => getLanguageEntry(locale) ?? getLanguageEntry('en')!,
    [locale],
  );

  const filtered = useMemo(() => searchLanguages(query, region), [query, region]);

  const visibleList = useMemo(() => {
    if (query.trim().length > 0 || region !== 'All') {
      return showAll || query.trim().length > 0 ? filtered : filtered.slice(0, INITIAL_VISIBLE);
    }
    const order = (s: LanguageEntry['status']) => (s === 'published' ? 0 : s === 'in_translation' ? 1 : 2);
    const prioritized = [...filtered].sort((a, b) => order(a.status) - order(b.status));
    return showAll ? prioritized : prioritized.slice(0, INITIAL_VISIBLE);
  }, [filtered, showAll, query, region]);

  const favorites = useMemo(
    () => favoriteCodes.map((c) => getLanguageEntry(c)).filter((x): x is LanguageEntry => !!x),
    [favoriteCodes],
  );

  const recents = useMemo(
    () =>
      recentCodes
        .filter((c) => !favoriteCodes.includes(c))
        .map((c) => getLanguageEntry(c))
        .filter((x): x is LanguageEntry => !!x),
    [recentCodes, favoriteCodes],
  );

  const choose = useCallback(
    (code: string) => {
      const nextRecent = [code, ...recentCodes.filter((c) => c !== code)].slice(0, MAX_RECENT);
      setRecentCodes(nextRecent);
      writeStoredList(RECENT_KEY, nextRecent);
      setOpen(false);
      setQuery('');
      setShowAll(false);
      triggerRef.current?.focus();
      if (code !== locale) setLocale(code);
    },
    [locale, recentCodes, setLocale],
  );

  const toggleFavorite = useCallback(
    (code: string) => {
      const next = favoriteCodes.includes(code)
        ? favoriteCodes.filter((c) => c !== code)
        : [code, ...favoriteCodes];
      setFavoriteCodes(next);
      writeStoredList(FAVORITE_KEY, next);
    },
    [favoriteCodes],
  );

  const Icon = changing ? Loader2 : Languages;
  const showQuickSections = !query.trim() && region === 'All' && (favorites.length > 0 || recents.length > 0);

  const renderRow = (entry: LanguageEntry) => {
    const selected = entry.code.toLowerCase() === locale.toLowerCase();
    const isFav = favoriteCodes.includes(entry.code);
    return (
      <div
        key={entry.code}
        className={cx(
          'flex items-center gap-1 rounded-lg px-2 py-1.5 text-sm transition-colors',
          selected ? 'bg-blue-50 text-blue-900' : 'hover:bg-slate-100 text-slate-800',
        )}
      >
        <button
          type="button"
          role="option"
          data-locale={entry.code}
          aria-selected={selected}
          onClick={() => choose(entry.code)}
          className="flex min-w-0 flex-1 items-center justify-between gap-2 text-start"
        >
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-1.5">
              <span lang={entry.code} dir={entry.dir} className="truncate font-semibold">
                {entry.native}
              </span>
              {selected && <Check className="size-3.5 shrink-0 text-blue-700" aria-hidden />}
            </span>
            <span className="block truncate text-xs text-slate-500">
              {entry.english} · <span className="font-mono">{entry.code}</span>
            </span>
          </span>
          <StatusBadge status={entry.status} t={t} />
        </button>
        <button
          type="button"
          onClick={() => toggleFavorite(entry.code)}
          aria-label={isFav ? t('language.unfavorite', { name: entry.english }) : t('language.favorite', { name: entry.english })}
          aria-pressed={isFav}
          className="flex size-8 shrink-0 items-center justify-center rounded-md text-slate-400 hover:bg-slate-200/70 hover:text-amber-500"
        >
          <Star className={cx('size-3.5', isFav && 'fill-amber-400 text-amber-500')} aria-hidden />
        </button>
      </div>
    );
  };

  return (
    <div ref={rootRef} className={cx('relative', className)}>
      <label htmlFor={id} className="sr-only">{t('language.choose')}</label>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-label={t('language.choose')}
        aria-busy={changing}
        onClick={() => setOpen((v) => !v)}
        className={cx(
          'flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm font-semibold transition-colors',
          tone === 'dark'
            ? 'border-white/30 bg-navy-800 text-white hover:bg-navy-700'
            : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50',
        )}
      >
        <span className="flex min-w-0 items-center gap-2">
          <Icon
            className={cx(
              'size-4 shrink-0',
              changing && 'motion-safe:animate-spin',
              tone === 'dark' ? 'text-slate-300' : 'text-slate-500',
            )}
            aria-hidden
          />
          <span lang={currentEntry.code} dir={currentEntry.dir} className="truncate">
            {currentEntry.native}
          </span>
        </span>
        <span aria-hidden className={cx('text-xs', tone === 'dark' ? 'text-slate-300' : 'text-slate-500')}>
          ▾
        </span>
      </button>

      <span className="sr-only" aria-live="polite">
        {changing ? t('language.changing') : ''}
      </span>

      {open && (
        <div
          className="absolute end-0 z-50 mt-2 w-[min(24rem,calc(100vw-2rem))] rounded-xl border border-slate-200 bg-white p-3 text-slate-900 shadow-xl"
          role="dialog"
          aria-label={t('language.choose')}
        >
          <div className="relative">
            <Search className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
            <input
              ref={searchRef}
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setShowAll(false);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && visibleList.length > 0) {
                  e.preventDefault();
                  choose(visibleList[0].code);
                }
              }}
              placeholder={t('language.searchPlaceholder')}
              aria-label={t('language.searchPlaceholder')}
              className="min-h-10 w-full rounded-lg border border-slate-300 bg-slate-50 pe-8 ps-8 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label={t('language.clearSearch')}
                className="absolute end-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-700"
              >
                <X className="size-3.5" aria-hidden />
              </button>
            )}
          </div>

          <div className="mt-2 flex gap-1 overflow-x-auto pb-1" role="tablist" aria-label={t('language.filterRegion')}>
            <button
              type="button"
              role="tab"
              aria-selected={region === 'All'}
              onClick={() => { setRegion('All'); setShowAll(false); }}
              className={cx(
                'shrink-0 rounded-full px-2.5 py-1 text-xs font-medium',
                region === 'All' ? 'bg-navy-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200',
              )}
            >
              {t('language.allRegions')}
            </button>
            {LANGUAGE_REGIONS.map((r) => (
              <button
                key={r}
                type="button"
                role="tab"
                aria-selected={region === r}
                onClick={() => { setRegion(r); setShowAll(false); }}
                className={cx(
                  'shrink-0 rounded-full px-2.5 py-1 text-xs font-medium',
                  region === r ? 'bg-navy-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200',
                )}
              >
                {r}
              </button>
            ))}
          </div>

          <div id={listboxId} role="listbox" aria-label={t('language.choose')} className="mt-2 max-h-72 overflow-y-auto pe-1">
            {showQuickSections && (
              <>
                {favorites.length > 0 && (
                  <div className="mb-2">
                    <div className="px-2 py-1 text-[11px] font-bold tracking-wide text-slate-500 uppercase">
                      {t('language.favorites')}
                    </div>
                    {favorites.map(renderRow)}
                  </div>
                )}
                {recents.length > 0 && (
                  <div className="mb-2">
                    <div className="px-2 py-1 text-[11px] font-bold tracking-wide text-slate-500 uppercase">
                      {t('language.recent')}
                    </div>
                    {recents.map(renderRow)}
                  </div>
                )}
                <div className="px-2 py-1 text-[11px] font-bold tracking-wide text-slate-500 uppercase">
                  {t('language.allLanguages')}
                </div>
              </>
            )}

            {visibleList.length === 0 ? (
              <div className="flex flex-col items-center gap-1 py-6 text-center text-xs text-slate-500">
                <Globe className="size-5 text-slate-400" aria-hidden />
                <p>{t('language.noResults')}</p>
              </div>
            ) : (
              visibleList.map(renderRow)
            )}

            {!showAll && !query.trim() && filtered.length > visibleList.length && (
              <button
                type="button"
                onClick={() => setShowAll(true)}
                className="mt-2 w-full rounded-lg border border-slate-200 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-50"
              >
                {t('language.showAll', { count: filtered.length })}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
