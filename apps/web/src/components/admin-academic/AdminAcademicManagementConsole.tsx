'use client';

import {
  BookOpen,
  Calendar,
  CalendarDays,
  CheckCircle2,
  Layers,
  Library,
  Plus,
  RefreshCw,
  Search,
} from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState, type FormEvent } from 'react';
import { control, Labelled } from '@/components/admin-courses/shared';
import { useApi } from '@/components/query';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  StatCard,
  Table,
  cx,
} from '@/components/ui';
import { hasAdminPermission } from '@/lib/admin-rbac';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { useDebounced } from '@/lib/useDebounced';
import { State } from './shared';

type ConsoleTab = 'overview' | 'years-terms' | 'curricula' | 'subjects-courses' | 'events';

interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
}

interface CalendarRow {
  id: string;
  calendarCode: string;
  calendarName: string;
  calendarType: string;
  timezone: string;
  status: string;
}

interface AcademicYearRow {
  id: string;
  yearName: string;
  startDate: string;
  endDate: string;
  status: string;
  isCurrent: boolean;
}

interface CalendarDetail extends CalendarRow {
  years: AcademicYearRow[];
}

interface TermRow {
  id: string;
  termName: string;
  termType: string;
  sequenceOrder: number;
  startDate: string;
  endDate: string;
  status: string;
}

interface CurriculumRow {
  id: string;
  code: string;
  name: string;
  version: string;
  status: string;
  updatedAt: string;
}

interface SubjectRow {
  id: string;
  code: string;
  name: string;
  status: string;
}

interface CourseRow {
  id: string;
  title: string;
  code?: string | null;
  status: string;
  curriculumId?: string | null;
}

interface EventRow {
  id: string;
  eventName: string;
  eventType: string;
  startDatetime: string;
  endDatetime: string;
  status: string;
}

const TABS: Array<{ id: ConsoleTab; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'years-terms', label: 'Academic Years & Terms' },
  { id: 'curricula', label: 'Curricula' },
  { id: 'subjects-courses', label: 'Subjects & Course Mapping' },
  { id: 'events', label: 'Academic Calendar Events' },
];

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' });

export function AdminAcademicManagementConsole() {
  const { user } = useSession();
  const roles = user?.roles ?? [];
  const canManage = hasAdminPermission(roles, 'academic.manage');
  const canPublish = hasAdminPermission(roles, 'academic.publish');

  const [tab, setTab] = useState<ConsoleTab>('overview');
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounced(search, 250);
  const [page, setPage] = useState(1);
  const [selectedCalendarId, setSelectedCalendarId] = useState('');
  const [selectedYearId, setSelectedYearId] = useState('');
  const [curriculumFilter, setCurriculumFilter] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Create Year form state
  const [yearName, setYearName] = useState('');
  const [yearStart, setYearStart] = useState('');
  const [yearEnd, setYearEnd] = useState('');
  // Create Term form state
  const [termName, setTermName] = useState('');
  const [termType, setTermType] = useState<'TERM' | 'SEMESTER' | 'TRIMESTER' | 'QUARTER'>('TERM');
  const [termStart, setTermStart] = useState('');
  const [termEnd, setTermEnd] = useState('');
  // Create Curriculum form state
  const [currCode, setCurrCode] = useState('');
  const [currName, setCurrName] = useState('');
  const [currVersion, setCurrVersion] = useState('1.0');

  const calendars = useApi<Paged<CalendarRow>>('/academic/calendars?page=1&limit=50', { staleTime: 30_000 });
  const curriculaSummary = useApi<Paged<CurriculumRow>>('/academic/curricula?page=1&limit=50', { staleTime: 30_000 });
  const subjectsSummary = useApi<Paged<SubjectRow>>('/academic/subjects?page=1&limit=20', { staleTime: 30_000 });
  const coursesSummary = useApi<Paged<CourseRow>>('/academic/courses?page=1&limit=20', { staleTime: 30_000 });
  const eventsQuery = useApi<Paged<EventRow>>('/academic/events?page=1&limit=20', { staleTime: 30_000 });

  const activeCalendarId = selectedCalendarId || calendars.data?.items[0]?.id || '';
  const calendarDetail = useApi<CalendarDetail>(
    activeCalendarId ? `/academic/calendars/${activeCalendarId}` : null,
    { staleTime: 30_000 },
  );

  const activeYearId = selectedYearId || calendarDetail.data?.years?.[0]?.id || '';
  const termsQuery = useApi<{ items?: TermRow[] } | TermRow[]>(
    tab === 'years-terms' && activeYearId ? `/academic/years/${activeYearId}/terms` : null,
    { staleTime: 30_000 },
  );

  const curriculaPath = useMemo(() => {
    if (tab !== 'curricula') return null;
    const p = new URLSearchParams({ page: String(page), limit: '10' });
    if (debouncedSearch.trim()) p.set('search', debouncedSearch.trim());
    return `/academic/curricula?${p.toString()}`;
  }, [tab, page, debouncedSearch]);
  const curriculaList = useApi<Paged<CurriculumRow>>(curriculaPath, { keepPrevious: true });

  const coursesPath = useMemo(() => {
    if (tab !== 'subjects-courses') return null;
    const p = new URLSearchParams({ page: String(page), limit: '10' });
    if (debouncedSearch.trim()) p.set('search', debouncedSearch.trim());
    if (curriculumFilter) p.set('curriculumId', curriculumFilter);
    return `/academic/courses?${p.toString()}`;
  }, [tab, page, debouncedSearch, curriculumFilter]);
  const coursesList = useApi<Paged<CourseRow>>(coursesPath, { keepPrevious: true });

  const termsList: TermRow[] = Array.isArray(termsQuery.data)
    ? termsQuery.data
    : (termsQuery.data?.items ?? []);

  const draftCurriculaCount = useMemo(
    () => (curriculaSummary.data?.items ?? []).filter((c) => c.status === 'DRAFT').length,
    [curriculaSummary.data?.items],
  );

  const lastUpdated = Math.max(
    calendars.dataUpdatedAt || 0,
    curriculaSummary.dataUpdatedAt || 0,
    coursesSummary.dataUpdatedAt || 0,
  );
  const refreshing = calendars.isFetching || curriculaSummary.isFetching || coursesSummary.isFetching;

  function refreshAll() {
    void Promise.all([
      calendars.refetch(),
      curriculaSummary.refetch(),
      subjectsSummary.refetch(),
      coursesSummary.refetch(),
      eventsQuery.refetch(),
      ...(activeCalendarId ? [calendarDetail.refetch()] : []),
    ]);
  }

  async function handleCreateYear(e: FormEvent) {
    e.preventDefault();
    if (!activeCalendarId || busy) return;
    if (yearStart > yearEnd) {
      setActionError('Academic year start date must precede end date.');
      return;
    }
    setBusy('year');
    setActionError(null);
    setFeedback(null);
    try {
      await api(`/admin/academic/calendars/${activeCalendarId}/years`, {
        method: 'POST',
        body: JSON.stringify({ yearName: yearName.trim(), startDate: yearStart, endDate: yearEnd }),
      });
      setYearName('');
      setYearStart('');
      setYearEnd('');
      setFeedback('Academic year created.');
      await calendarDetail.refetch();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to create academic year');
    } finally {
      setBusy(null);
    }
  }

  async function handleActivateYear(year: AcademicYearRow) {
    if (busy) return;
    setBusy(year.id);
    setActionError(null);
    setFeedback(null);
    try {
      await api(`/admin/academic/years/${year.id}`, {
        method: 'PUT',
        body: JSON.stringify({ status: 'ACTIVE', isCurrent: true }),
      });
      setFeedback(`Academic year ${year.yearName} set to Active.`);
      await calendarDetail.refetch();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to activate academic year');
    } finally {
      setBusy(null);
    }
  }

  async function handleCreateTerm(e: FormEvent) {
    e.preventDefault();
    if (!activeYearId || busy) return;
    if (termStart > termEnd) {
      setActionError('Term start date must precede end date.');
      return;
    }
    setBusy('term');
    setActionError(null);
    setFeedback(null);
    try {
      await api(`/admin/academic/years/${activeYearId}/terms`, {
        method: 'POST',
        body: JSON.stringify({
          termName: termName.trim(),
          termType,
          startDate: termStart,
          endDate: termEnd,
        }),
      });
      setTermName('');
      setTermStart('');
      setTermEnd('');
      setFeedback('Academic term created.');
      await termsQuery.refetch();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to create term');
    } finally {
      setBusy(null);
    }
  }

  async function handleCreateCurriculum(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy('curriculum');
    setActionError(null);
    setFeedback(null);
    try {
      await api('/admin/academic/curricula', {
        method: 'POST',
        body: JSON.stringify({
          code: currCode.trim(),
          name: currName.trim(),
          version: currVersion.trim() || '1.0',
        }),
      });
      setCurrCode('');
      setCurrName('');
      setFeedback('Draft curriculum created.');
      await Promise.all([curriculaSummary.refetch(), curriculaList.refetch()]);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to create curriculum');
    } finally {
      setBusy(null);
    }
  }

  async function handlePublishCurriculum(id: string) {
    if (busy) return;
    setBusy(id);
    setActionError(null);
    setFeedback(null);
    try {
      await api(`/admin/academic/curricula/${id}/publish`, { method: 'PATCH' });
      setFeedback('Curriculum published.');
      await Promise.all([curriculaSummary.refetch(), curriculaList.refetch()]);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to publish curriculum');
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Academic Management</h1>
          <p className="text-sm text-slate-600">
            Manage academic structures, curriculum, academic years, and institutional academic governance.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {lastUpdated > 0 && (
            <span className="text-xs text-slate-500">
              Last updated: {new Date(lastUpdated).toLocaleTimeString()}
            </span>
          )}
          <Button variant="outline" busy={refreshing} onClick={refreshAll}>
            <RefreshCw className={cx('size-4', refreshing && 'animate-spin')} aria-hidden />
            Refresh
          </Button>
          <Link
            href="/admin/courses"
            className="inline-flex min-h-11 items-center rounded-lg bg-blue-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-blue-700"
          >
            Course Management
          </Link>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard
          icon={Calendar}
          label="Academic Calendars"
          value={calendars.data ? calendars.data.total : calendars.isError ? '—' : '…'}
        />
        <StatCard
          icon={Layers}
          label="Curricula"
          value={curriculaSummary.data ? curriculaSummary.data.total : curriculaSummary.isError ? '—' : '…'}
          note={curriculaSummary.data ? `${draftCurriculaCount} draft(s)` : undefined}
        />
        <StatCard
          icon={Library}
          label="Subjects"
          value={subjectsSummary.data ? subjectsSummary.data.total : subjectsSummary.isError ? '—' : '…'}
        />
        <StatCard
          icon={BookOpen}
          label="Courses"
          href="/admin/courses"
          value={coursesSummary.data ? coursesSummary.data.total : coursesSummary.isError ? '—' : '…'}
        />
        <StatCard
          icon={CalendarDays}
          label="Calendar Events"
          value={eventsQuery.data ? eventsQuery.data.total : eventsQuery.isError ? '—' : '…'}
        />
      </div>

      {feedback && (
        <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
          {feedback}
        </div>
      )}
      {actionError && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          {actionError}
        </div>
      )}

      {/* Tabs */}
      <div role="tablist" aria-label="Academic management sections" className="flex flex-wrap gap-2 border-b border-slate-200 pb-2">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => {
              setTab(t.id);
              setPage(1);
            }}
            className={cx(
              'min-h-10 rounded-lg px-3.5 py-1.5 text-sm font-semibold transition',
              tab === t.id ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Overview */}
      {tab === 'overview' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Card title="Academic Calendars & Active Years">
            {calendars.isError ? (
              <ErrorState message={calendars.error.message} onRetry={() => void calendars.refetch()} />
            ) : calendars.isLoading ? (
              <LoadingState label="Loading calendars..." />
            ) : !calendars.data?.items.length ? (
              <EmptyState title="No academic calendars configured" />
            ) : (
              <ul className="divide-y divide-slate-100 text-sm">
                {calendars.data.items.slice(0, 5).map((cal) => (
                  <li key={cal.id} className="flex items-center justify-between py-2.5">
                    <div>
                      <div className="font-semibold text-slate-900">{cal.calendarName}</div>
                      <div className="text-xs text-slate-500">
                        {cal.calendarCode} · {cal.calendarType} · {cal.timezone}
                      </div>
                    </div>
                    <State value={cal.status} />
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title="Curriculum Governance Status">
            {curriculaSummary.isError ? (
              <ErrorState message={curriculaSummary.error.message} onRetry={() => void curriculaSummary.refetch()} />
            ) : curriculaSummary.isLoading ? (
              <LoadingState label="Loading curricula..." />
            ) : !curriculaSummary.data?.items.length ? (
              <EmptyState title="No curricula created yet" />
            ) : (
              <ul className="divide-y divide-slate-100 text-sm">
                {curriculaSummary.data.items.slice(0, 5).map((cur) => (
                  <li key={cur.id} className="flex items-center justify-between py-2.5">
                    <div>
                      <div className="font-semibold text-slate-900">{cur.name}</div>
                      <div className="text-xs text-slate-500">
                        {cur.code} · v{cur.version}
                      </div>
                    </div>
                    <State value={cur.status} />
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}

      {/* Academic Years & Terms */}
      {tab === 'years-terms' && (
        <div className="space-y-6">
          <Card title="Select Academic Calendar">
            <Labelled label="Calendar" className="max-w-md">
              <select
                value={activeCalendarId}
                onChange={(e) => {
                  setSelectedCalendarId(e.target.value);
                  setSelectedYearId('');
                }}
                className={control}
              >
                {(calendars.data?.items ?? []).map((cal) => (
                  <option key={cal.id} value={cal.id}>
                    {cal.calendarName} ({cal.calendarCode})
                  </option>
                ))}
              </select>
            </Labelled>
          </Card>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card title="Academic Years">
              {calendarDetail.isError ? (
                <ErrorState message={calendarDetail.error.message} onRetry={() => void calendarDetail.refetch()} />
              ) : calendarDetail.isLoading ? (
                <LoadingState label="Loading academic years..." />
              ) : !calendarDetail.data?.years.length ? (
                <EmptyState title="No academic years in this calendar" />
              ) : (
                <Table
                  head={['Year', 'Dates', 'Status', 'Action']}
                  rows={calendarDetail.data.years.map((y) => [
                    <button
                      key="y"
                      type="button"
                      onClick={() => setSelectedYearId(y.id)}
                      className="font-semibold text-blue-700 hover:underline"
                    >
                      {y.yearName} {y.isCurrent ? '(Current)' : ''}
                    </button>,
                    `${fmtDate(y.startDate)} – ${fmtDate(y.endDate)}`,
                    <State key="s" value={y.status} />,
                    canManage && !y.isCurrent ? (
                      <Button key="a" variant="outline" busy={busy === y.id} onClick={() => void handleActivateYear(y)}>
                        Set Active
                      </Button>
                    ) : (
                      <CheckCircle2 key="c" className="size-4 text-emerald-600" aria-label="Current" />
                    ),
                  ])}
                />
              )}

              {canManage && activeCalendarId && (
                <form onSubmit={(e) => void handleCreateYear(e)} className="mt-4 grid grid-cols-1 gap-3 border-t border-slate-100 pt-4 sm:grid-cols-3">
                  <Labelled label="Year name">
                    <input type="text" required placeholder="2027-2028" value={yearName} onChange={(e) => setYearName(e.target.value)} className={control} />
                  </Labelled>
                  <Labelled label="Start date">
                    <input type="date" required value={yearStart} onChange={(e) => setYearStart(e.target.value)} className={control} />
                  </Labelled>
                  <Labelled label="End date">
                    <input type="date" required value={yearEnd} onChange={(e) => setYearEnd(e.target.value)} className={control} />
                  </Labelled>
                  <div className="sm:col-span-3">
                    <Button type="submit" busy={busy === 'year'}>
                      <Plus className="size-4" aria-hidden />
                      Add Academic Year
                    </Button>
                  </div>
                </form>
              )}
            </Card>

            <Card title="Terms & Semesters">
              {termsQuery.isError ? (
                <ErrorState message={termsQuery.error.message} onRetry={() => void termsQuery.refetch()} />
              ) : termsQuery.isLoading ? (
                <LoadingState label="Loading terms..." />
              ) : termsList.length === 0 ? (
                <EmptyState title="No terms for selected academic year" />
              ) : (
                <Table
                  head={['Term', 'Type', 'Dates', 'Status']}
                  rows={termsList.map((t) => [
                    t.termName,
                    t.termType,
                    `${fmtDate(t.startDate)} – ${fmtDate(t.endDate)}`,
                    <State key="s" value={t.status} />,
                  ])}
                />
              )}

              {canManage && activeYearId && (
                <form onSubmit={(e) => void handleCreateTerm(e)} className="mt-4 grid grid-cols-1 gap-3 border-t border-slate-100 pt-4 sm:grid-cols-2">
                  <Labelled label="Term name">
                    <input type="text" required placeholder="Term 1" value={termName} onChange={(e) => setTermName(e.target.value)} className={control} />
                  </Labelled>
                  <Labelled label="Term type">
                    <select value={termType} onChange={(e) => setTermType(e.target.value as typeof termType)} className={control}>
                      <option value="TERM">Term</option>
                      <option value="SEMESTER">Semester</option>
                      <option value="TRIMESTER">Trimester</option>
                      <option value="QUARTER">Quarter</option>
                    </select>
                  </Labelled>
                  <Labelled label="Start date">
                    <input type="date" required value={termStart} onChange={(e) => setTermStart(e.target.value)} className={control} />
                  </Labelled>
                  <Labelled label="End date">
                    <input type="date" required value={termEnd} onChange={(e) => setTermEnd(e.target.value)} className={control} />
                  </Labelled>
                  <div className="sm:col-span-2">
                    <Button type="submit" busy={busy === 'term'}>
                      <Plus className="size-4" aria-hidden />
                      Add Term
                    </Button>
                  </div>
                </form>
              )}
            </Card>
          </div>
        </div>
      )}

      {/* Curricula */}
      {tab === 'curricula' && (
        <div className="space-y-6">
          {canManage && (
            <Card title="Create Draft Curriculum">
              <form onSubmit={(e) => void handleCreateCurriculum(e)} className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                <Labelled label="Code">
                  <input type="text" required placeholder="CBSE" value={currCode} onChange={(e) => setCurrCode(e.target.value)} className={control} />
                </Labelled>
                <Labelled label="Curriculum name" className="sm:col-span-2">
                  <input type="text" required placeholder="Central Board of Secondary Education" value={currName} onChange={(e) => setCurrName(e.target.value)} className={control} />
                </Labelled>
                <Labelled label="Version">
                  <input type="text" value={currVersion} onChange={(e) => setCurrVersion(e.target.value)} className={control} />
                </Labelled>
                <div className="sm:col-span-4">
                  <Button type="submit" busy={busy === 'curriculum'}>
                    <Plus className="size-4" aria-hidden />
                    Create Draft
                  </Button>
                </div>
              </form>
            </Card>
          )}

          <Card title="Curriculum Library">
            <div className="mb-4 max-w-sm">
              <Labelled label="Search curricula">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-3.5 size-4 text-slate-400" aria-hidden />
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setPage(1);
                    }}
                    placeholder="Search by code or name..."
                    className={cx(control, 'pl-9')}
                  />
                </div>
              </Labelled>
            </div>
            {curriculaList.isError ? (
              <ErrorState message={curriculaList.error.message} onRetry={() => void curriculaList.refetch()} />
            ) : curriculaList.isLoading ? (
              <LoadingState label="Loading curricula..." />
            ) : !curriculaList.data?.items.length ? (
              <EmptyState title="No curricula found" />
            ) : (
              <Table
                head={['Name', 'Code', 'Version', 'Status', 'Action']}
                rows={curriculaList.data.items.map((c) => [
                  c.name,
                  c.code,
                  `v${c.version}`,
                  <State key="s" value={c.status} />,
                  canPublish && c.status === 'DRAFT' ? (
                    <Button key="p" variant="outline" busy={busy === c.id} onClick={() => void handlePublishCurriculum(c.id)}>
                      Publish
                    </Button>
                  ) : (
                    '—'
                  ),
                ])}
              />
            )}
          </Card>
        </div>
      )}

      {/* Subjects & Course Mapping */}
      {tab === 'subjects-courses' && (
        <Card title="Course & Curriculum Mapping">
          <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Labelled label="Search courses">
              <input
                type="search"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search course title..."
                className={control}
              />
            </Labelled>
            <Labelled label="Filter by curriculum">
              <select
                value={curriculumFilter}
                onChange={(e) => {
                  setCurriculumFilter(e.target.value);
                  setPage(1);
                }}
                className={control}
              >
                <option value="">All curricula</option>
                {(curriculaSummary.data?.items ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.code})
                  </option>
                ))}
              </select>
            </Labelled>
          </div>
          {coursesList.isError ? (
            <ErrorState message={coursesList.error.message} onRetry={() => void coursesList.refetch()} />
          ) : coursesList.isLoading ? (
            <LoadingState label="Loading courses..." />
          ) : !coursesList.data?.items.length ? (
            <EmptyState title="No courses found" />
          ) : (
            <Table
              head={['Course', 'Status', 'Curriculum Mapped', 'Manage']}
              rows={coursesList.data.items.map((c) => [
                c.title,
                <State key="s" value={c.status} />,
                c.curriculumId ? 'Mapped' : 'Unmapped',
                <Link key="m" href={`/admin/courses/${c.id}`} className="text-xs font-semibold text-blue-700 hover:underline">
                  Open Course
                </Link>,
              ])}
            />
          )}
        </Card>
      )}

      {/* Events */}
      {tab === 'events' && (
        <Card title="Published Academic Calendar Events">
          {eventsQuery.isError ? (
            <ErrorState message={eventsQuery.error.message} onRetry={() => void eventsQuery.refetch()} />
          ) : eventsQuery.isLoading ? (
            <LoadingState label="Loading calendar events..." />
          ) : !eventsQuery.data?.items.length ? (
            <EmptyState title="No published calendar events" />
          ) : (
            <Table
              head={['Event', 'Type', 'Start', 'End', 'Status']}
              rows={eventsQuery.data.items.map((ev) => [
                ev.eventName,
                ev.eventType,
                fmtDate(ev.startDatetime),
                fmtDate(ev.endDatetime),
                <State key="s" value={ev.status} />,
              ])}
            />
          )}
        </Card>
      )}
    </div>
  );
}
