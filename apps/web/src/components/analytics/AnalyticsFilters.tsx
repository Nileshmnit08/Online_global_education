'use client';

import { NO_FILTERS, type RangeKey } from '@/lib/analytics';
import { useAnalytics } from './data';

const select = 'min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm';

/** Filters for the whole analytics area. Every page reads the same values, so they always agree. */
export function AnalyticsFilters() {
  const { filters, setFilters, period, courseOptions, subjectNames } = useAnalytics();
  const set = (patch: Partial<typeof filters>) => setFilters({ ...filters, ...patch });
  const dirty = JSON.stringify(filters) !== JSON.stringify(NO_FILTERS);
  return (
    <form aria-label="Analytics filters" className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm" onSubmit={(e) => e.preventDefault()}>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="text-sm font-semibold">
          <label htmlFor="f-range">Reporting period</label>
          <select id="f-range" className={`${select} mt-1 font-normal`} value={filters.range} onChange={(e) => set({ range: e.target.value as RangeKey })}>
            <option value="all">All recorded time</option>
            <option value="30">Last 30 days</option>
            <option value="90">Last 90 days</option>
            <option value="custom">Custom dates</option>
          </select>
        </div>
        <div className="text-sm font-semibold">
          <label htmlFor="f-course">Course</label>
          <select id="f-course" className={`${select} mt-1 font-normal`} value={filters.courseId} onChange={(e) => set({ courseId: e.target.value })}>
            <option value="">All courses</option>
            {courseOptions.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
        <div className="text-sm font-semibold">
          <label htmlFor="f-subject">Subject</label>
          <select id="f-subject" className={`${select} mt-1 font-normal`} value={filters.subject} onChange={(e) => set({ subject: e.target.value })}>
            <option value="">All subjects</option>
            {subjectNames.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
        {dirty && (
          <div className="flex items-end">
            <button type="button" onClick={() => setFilters(NO_FILTERS)} className="min-h-11 rounded-lg border border-slate-300 px-4 text-sm font-semibold hover:bg-slate-50">Clear filters</button>
          </div>
        )}
      </div>
      {filters.range === 'custom' && (
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="text-sm font-semibold">
            <label htmlFor="f-from">From</label>
            <input id="f-from" type="date" className={`${select} mt-1 font-normal`} value={filters.from} onChange={(e) => set({ from: e.target.value })} />
          </div>
          <div className="text-sm font-semibold">
            <label htmlFor="f-to">To</label>
            <input id="f-to" type="date" className={`${select} mt-1 font-normal`} value={filters.to} onChange={(e) => set({ to: e.target.value })} />
          </div>
        </div>
      )}
      {period.error && <p role="alert" className="mt-3 text-sm font-semibold text-red-700">{period.error} Figures that depend on the period are not shown until it is valid.</p>}
      <p className="mt-3 text-xs text-slate-500">
        Dates use this device’s time zone. Course progress is a current position and ignores the period. An academic-year filter is not offered because the platform does not give students an academic calendar.
      </p>
    </form>
  );
}
