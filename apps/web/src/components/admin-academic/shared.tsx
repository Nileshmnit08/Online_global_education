'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { control, Labelled } from '@/components/admin-courses/shared';
import { useApi } from '@/components/query';
import { Badge } from '@/components/student/badge';
import { Button, EmptyState, ErrorState, LoadingState, Table } from '@/components/ui';
import { words } from '@/lib/discovery';
import { query, stateLabel, type Page } from '@/lib/oversight';

export const State = ({ value }: { value: string }) => (
  <Badge
    label={stateLabel(value)}
    tone={['ACTIVE', 'COMPLETED', 'RELEASED', 'PUBLISHED', 'ISSUED', 'VERIFIED', 'PASS'].includes(value) ? 'good' : ['DROPPED', 'SUSPENDED', 'LOCKED', 'CLOSED', 'REVOKED', 'ARCHIVED'].includes(value) ? 'neutral' : 'info'}
  />
);

export function Select({ label, value, onChange, options, all }: { label: string; value: string; onChange: (v: string) => void; options: string[]; all: string }) {
  return (
    <Labelled label={label}>
      <select className={control} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{all}</option>
        {options.map((o) => <option key={o} value={o}>{words(o)}</option>)}
      </select>
    </Labelled>
  );
}

/** A searchable, filtered, paged table of one oversight list. Changing a filter goes back to the first page. */
export function PagedList<T>({ path, noun, searchLabel, filters = {}, controls, head, row }: {
  path: string; noun: string; searchLabel: string; filters?: Record<string, string>; controls?: ReactNode;
  head: string[]; row: (item: T) => ReactNode[];
}) {
  const [text, setText] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  useEffect(() => {
    const t = setTimeout(() => { setSearch(text.trim()); setPage(1); }, 300);
    return () => clearTimeout(t);
  }, [text]);
  const key = JSON.stringify(filters);
  useEffect(() => setPage(1), [key]);
  const list = useApi<Page<T>>(query(path, { ...filters, search, page }));
  const pages = list.data ? Math.max(1, Math.ceil(list.data.total / list.data.limit)) : 1;

  return (
    <div className="space-y-3">
      <form role="search" aria-label={`Filter ${noun}`} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" onSubmit={(e) => e.preventDefault()}>
        <Labelled label={searchLabel}><input type="search" className={control} value={text} maxLength={100} onChange={(e) => setText(e.target.value)} /></Labelled>
        {controls}
      </form>
      {list.isError ? <ErrorState message={list.error.message} onRetry={() => void list.refetch()} />
        : !list.data ? <LoadingState label={`Loading ${noun}`} />
        : !list.data.items.length ? <EmptyState title={`No ${noun} found`} />
        : <Table head={head} rows={list.data.items.map(row)} />}
      {list.data && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <p aria-live="polite">{list.data.total} {noun} · page {page} of {pages}</p>
          <span className="flex gap-2">
            <Button variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</Button>
            <Button variant="outline" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>Next</Button>
          </span>
        </div>
      )}
    </div>
  );
}

export const Fact = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="min-w-0"><dt className="text-xs text-slate-500">{label}</dt><dd className="break-words text-sm font-semibold">{children}</dd></div>
);
