'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  Clock,
  Eye,
  FileText,
  HeartHandshake,
  Info,
  RefreshCw,
  Search,
  ShieldCheck,
  Users,
  XCircle,
} from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useApi } from '@/components/query';
import { Button, Card, EmptyState, ErrorState, LoadingState, Table, cx } from '@/components/ui';
import { api } from '@/lib/api';
import { words } from '@/lib/discovery';
import { ACCOUNT_STATUSES, day } from '@/lib/oversight';
import { useDebounced } from '@/lib/useDebounced';
import { State } from '@/components/admin-academic/shared';

type ParentTab = 'all' | 'pending' | 'verified' | 'rejected' | 'requests';

interface ParentSummary {
  totalParents: number;
  verifiedRelationships: number;
  pendingVerification: number;
  rejectedRelationships: number;
}

interface ParentListResponse {
  items: Array<{
    id: string;
    email: string | null;
    name: string | null;
    accountStatus: string;
    guardianStatus: string;
    linkedStudentsCount: number;
    pendingVerificationCount: number;
    registeredAt: string;
  }>;
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

interface RelationshipListResponse {
  items: Array<{
    id: string;
    parentId: string;
    parentName: string | null;
    parentEmail: string | null;
    studentId: string;
    studentName: string | null;
    studentCode: string | null;
    relationshipType: string;
    isPrimaryGuardian: boolean;
    accessStatus: string;
    verifiedAt: string | null;
    revokedAt: string | null;
    revocationReason: string | null;
    createdAt: string;
  }>;
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

interface ParentRequestListResponse {
  items: Array<{
    id: string;
    studentId: string;
    studentName: string | null;
    studentCode: string | null;
    parentId: string | null;
    parentName: string | null;
    guardianEmail: string | null;
    relationshipType: string;
    invitationDirection: string;
    invitationStatus: string;
    expiresAt: string;
    acceptedAt: string | null;
    createdAt: string;
  }>;
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

const AVATAR_TONES = [
  'bg-violet-100 text-violet-700',
  'bg-sky-100 text-sky-700',
  'bg-emerald-100 text-emerald-700',
  'bg-amber-100 text-amber-700',
  'bg-rose-100 text-rose-700',
];

function avatarTone(seed: string) {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  return AVATAR_TONES[Math.abs(hash) % AVATAR_TONES.length];
}

function initials(name: string | null | undefined, email: string | null | undefined) {
  const source = name?.trim() || email?.split('@')[0] || 'PA';
  const parts = source.split(/\s+/);
  return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase().slice(0, 2) || 'PA';
}

function verificationSummaryBadge(linkedCount: number, pendingCount: number, guardianStatus: string) {
  if (linkedCount > 0) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
        Verified ({linkedCount})
      </span>
    );
  }
  if (pendingCount > 0) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800">
        Pending ({pendingCount})
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
      {guardianStatus === 'VERIFIED' ? 'Verified' : 'Not Verified'}
    </span>
  );
}

export function AdminParentsDirectory() {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<ParentTab>('all');
  const [searchInput, setSearchInput] = useState('');
  const debouncedSearch = useDebounced(searchInput.trim(), 300);
  const [status, setStatus] = useState('');
  const [relationshipStatus, setRelationshipStatus] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);

  const [relSearchInput, setRelSearchInput] = useState('');
  const debouncedRelSearch = useDebounced(relSearchInput.trim(), 300);
  const [relPage, setRelPage] = useState(1);
  const [reqStatus, setReqStatus] = useState('');
  const [reqPage, setReqPage] = useState(1);

  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const summary = useApi<ParentSummary>('/admin/parents/summary', { staleTime: 30_000 });

  const parentsUrl = useMemo(() => {
    if (tab !== 'all') return null;
    const p = new URLSearchParams({ page: String(page), limit: String(limit) });
    if (debouncedSearch) p.set('search', debouncedSearch);
    if (status) p.set('status', status);
    if (relationshipStatus) p.set('relationshipStatus', relationshipStatus);
    if (fromDate) p.set('fromDate', fromDate);
    if (toDate) p.set('toDate', toDate);
    return `/admin/parents?${p.toString()}`;
  }, [tab, page, limit, debouncedSearch, status, relationshipStatus, fromDate, toDate]);

  const relAccessStatus =
    tab === 'pending'
      ? 'PENDING_VERIFICATION'
      : tab === 'verified'
        ? 'ACTIVE'
        : tab === 'rejected'
          ? 'REJECTED'
          : null;

  const relationshipsUrl = useMemo(() => {
    if (!relAccessStatus) return null;
    const p = new URLSearchParams({
      accessStatus: relAccessStatus,
      page: String(relPage),
      limit: String(limit),
    });
    if (debouncedRelSearch) p.set('search', debouncedRelSearch);
    return `/admin/parents/relationships?${p.toString()}`;
  }, [relAccessStatus, relPage, limit, debouncedRelSearch]);

  const requestsUrl = useMemo(() => {
    if (tab !== 'requests') return null;
    const p = new URLSearchParams({ page: String(reqPage), limit: String(limit) });
    if (reqStatus) p.set('status', reqStatus);
    return `/admin/parents/requests?${p.toString()}`;
  }, [tab, reqPage, limit, reqStatus]);

  const parents = useApi<ParentListResponse>(parentsUrl, { keepPrevious: true });
  const relationships = useApi<RelationshipListResponse>(relationshipsUrl, { keepPrevious: true });
  const requests = useApi<ParentRequestListResponse>(requestsUrl, { keepPrevious: true });

  const verifyMutation = useMutation({
    mutationFn: ({
      parentId,
      relationshipId,
      decision,
      reason,
    }: {
      parentId: string;
      relationshipId: string;
      decision: 'APPROVE' | 'REJECT';
      reason?: string;
    }) =>
      api(`/admin/parents/${parentId}/relationships/${relationshipId}/verify`, {
        method: 'POST',
        body: JSON.stringify({ decision, ...(reason ? { reason } : {}) }),
      }),
    onSuccess: (_data, vars) => {
      setRejectingId(null);
      setRejectReason('');
      setActionNotice(
        vars.decision === 'APPROVE'
          ? 'Parent-student relationship approved.'
          : 'Parent-student relationship rejected with recorded reason.',
      );
      void queryClient.invalidateQueries();
    },
  });

  const switchTab = (next: ParentTab) => {
    setTab(next);
    setPage(1);
    setRelPage(1);
    setReqPage(1);
    setRejectingId(null);
    setRejectReason('');
  };

  const clearParentFilters = () => {
    setSearchInput('');
    setStatus('');
    setRelationshipStatus('');
    setFromDate('');
    setToDate('');
    setPage(1);
  };

  const hasParentFilters = Boolean(searchInput || status || relationshipStatus || fromDate || toDate);

  const totalRelationships =
    (summary.data?.verifiedRelationships ?? 0) +
    (summary.data?.pendingVerification ?? 0) +
    (summary.data?.rejectedRelationships ?? 0);

  const kpis = [
    {
      key: 'total',
      label: 'Total Parents',
      value: summary.data?.totalParents ?? 0,
      hint: 'Parent accounts in directory',
      icon: Users,
      tint: 'bg-violet-50 border-violet-200/70',
      iconTone: 'bg-violet-100 text-violet-700',
      targetTab: 'all' as ParentTab,
    },
    {
      key: 'verified',
      label: 'Verified Relationships',
      value: summary.data?.verifiedRelationships ?? 0,
      hint:
        totalRelationships > 0
          ? `${Math.round(((summary.data?.verifiedRelationships ?? 0) / totalRelationships) * 100)}% of relationships`
          : 'Active parent-student links',
      icon: ShieldCheck,
      tint: 'bg-emerald-50 border-emerald-200/70',
      iconTone: 'bg-emerald-100 text-emerald-700',
      targetTab: 'verified' as ParentTab,
    },
    {
      key: 'pending',
      label: 'Pending Verification',
      value: summary.data?.pendingVerification ?? 0,
      hint: (summary.data?.pendingVerification ?? 0) > 0 ? 'Requires review' : 'No action required',
      icon: Clock,
      tint: 'bg-amber-50 border-amber-200/70',
      iconTone: 'bg-amber-100 text-amber-700',
      targetTab: 'pending' as ParentTab,
    },
    {
      key: 'rejected',
      label: 'Rejected Relationships',
      value: summary.data?.rejectedRelationships ?? 0,
      hint:
        totalRelationships > 0
          ? `${Math.round(((summary.data?.rejectedRelationships ?? 0) / totalRelationships) * 100)}% of relationships`
          : 'Preserved audit records',
      icon: XCircle,
      tint: 'bg-rose-50 border-rose-200/70',
      iconTone: 'bg-rose-100 text-rose-700',
      targetTab: 'rejected' as ParentTab,
    },
  ];

  const tabs: Array<{ id: ParentTab; label: string; icon: typeof Users; badge?: number }> = [
    { id: 'all', label: 'All Parents', icon: Users },
    { id: 'pending', label: 'Pending Verification', icon: Clock, badge: summary.data?.pendingVerification ?? 0 },
    { id: 'verified', label: 'Verified Relationships', icon: CheckCircle2 },
    { id: 'rejected', label: 'Rejected', icon: XCircle },
    { id: 'requests', label: 'Parent Requests', icon: FileText },
  ];

  const renderPager = (
    total: number,
    currentPage: number,
    totalPages: number,
    onPageChange: (next: number) => void,
  ) => {
    const start = total === 0 ? 0 : (currentPage - 1) * limit + 1;
    const end = Math.min(total, currentPage * limit);
    return (
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 text-sm text-slate-600">
        <p aria-live="polite">
          Showing {start} – {end} of {total} records
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
            Rows per page
            <select
              aria-label="Rows per page"
              value={limit}
              onChange={(e) => {
                setLimit(Number(e.target.value));
                setPage(1);
                setRelPage(1);
                setReqPage(1);
              }}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-800"
            >
              {[10, 20, 50].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <div className="flex items-center gap-1.5">
            <Button variant="outline" disabled={currentPage <= 1} onClick={() => onPageChange(currentPage - 1)}>
              Previous
            </Button>
            <span className="px-2 text-xs font-medium text-slate-700">
              Page {currentPage} of {totalPages}
            </span>
            <Button variant="outline" disabled={currentPage >= totalPages} onClick={() => onPageChange(currentPage + 1)}>
              Next
            </Button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-violet-100 text-violet-700">
            <HeartHandshake className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">Parent Management</h1>
            <p className="text-sm text-slate-600">
              Manage parent accounts, verify student relationships and monitor access.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700">
            <ShieldCheck className="h-3.5 w-3.5 text-violet-600" />
            Relationship verification enforced
          </span>
          <Button
            variant="outline"
            onClick={() => {
              void summary.refetch();
              if (tab === 'all') void parents.refetch();
              if (relAccessStatus) void relationships.refetch();
              if (tab === 'requests') void requests.refetch();
            }}
          >
            <RefreshCw className="h-4 w-4" /> Refresh
          </Button>
        </div>
      </div>

      {/* 5 Navigation Tabs */}
      <nav aria-label="Parent management sections" className="flex flex-wrap gap-1 border-b border-slate-200">
        {tabs.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => switchTab(item.id)}
              aria-current={active ? 'page' : undefined}
              className={cx(
                'inline-flex items-center gap-2 border-b-2 px-3.5 py-2.5 text-sm font-medium transition-colors',
                active
                  ? 'border-violet-600 text-violet-700'
                  : 'border-transparent text-slate-600 hover:border-slate-300 hover:text-slate-900',
              )}
            >
              <Icon className="h-4 w-4" />
              <span>{item.label}</span>
              {typeof item.badge === 'number' && (
                <span
                  className={cx(
                    'rounded-full px-2 py-0.5 text-xs font-semibold',
                    item.badge > 0 ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-600',
                  )}
                >
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* 4 Real-Data KPI Cards */}
      {summary.isError ? (
        <ErrorState message={summary.error.message} onRetry={() => void summary.refetch()} />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {kpis.map((kpi) => {
            const Icon = kpi.icon;
            return (
              <button
                key={kpi.key}
                type="button"
                onClick={() => switchTab(kpi.targetTab)}
                className={cx(
                  'flex flex-col justify-between rounded-2xl border p-4 text-left transition-all hover:shadow-sm',
                  kpi.tint,
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-700">{kpi.label}</span>
                  <span className={cx('flex h-8 w-8 items-center justify-center rounded-lg', kpi.iconTone)}>
                    <Icon className="h-4 w-4" />
                  </span>
                </div>
                <div className="mt-3">
                  <p className="text-2xl font-bold tracking-tight text-slate-900">
                    {summary.data ? kpi.value.toLocaleString() : '—'}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-600">{kpi.hint}</p>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {actionNotice && (
        <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800">
          <span>{actionNotice}</span>
          <button type="button" onClick={() => setActionNotice(null)} className="text-xs font-semibold underline">
            Dismiss
          </button>
        </div>
      )}

      {verifyMutation.isError && (
        <ErrorState message={verifyMutation.error.message} onRetry={() => verifyMutation.reset()} />
      )}

      {/* Tab 1: All Parents Directory */}
      {tab === 'all' && (
        <>
          <Card
            title="Parent Directory"
            action={
              hasParentFilters ? (
                <Button variant="outline" onClick={clearParentFilters}>
                  Clear Filters
                </Button>
              ) : undefined
            }
          >
            <form
              role="search"
              aria-label="Filter parent accounts"
              onSubmit={(e) => e.preventDefault()}
              className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5"
            >
              <div className="relative lg:col-span-2">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={searchInput}
                  onChange={(e) => {
                    setSearchInput(e.target.value);
                    setPage(1);
                  }}
                  maxLength={100}
                  placeholder="Search by parent name or email..."
                  aria-label="Search parents"
                  className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-violet-500 focus:outline-none"
                />
              </div>

              <select
                aria-label="Account status filter"
                value={status}
                onChange={(e) => {
                  setStatus(e.target.value);
                  setPage(1);
                }}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-violet-500 focus:outline-none"
              >
                <option value="">All Account Statuses</option>
                {ACCOUNT_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {words(s)}
                  </option>
                ))}
              </select>

              <select
                aria-label="Relationship verification filter"
                value={relationshipStatus}
                onChange={(e) => {
                  setRelationshipStatus(e.target.value);
                  setPage(1);
                }}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-violet-500 focus:outline-none"
              >
                <option value="">All Verifications</option>
                <option value="ACTIVE">Verified</option>
                <option value="PENDING_VERIFICATION">Pending verification</option>
                <option value="REJECTED">Rejected</option>
                <option value="REVOKED">Revoked</option>
              </select>

              <div className="grid grid-cols-2 gap-2">
                <input
                  type="date"
                  aria-label="Registered from date"
                  value={fromDate}
                  onChange={(e) => {
                    setFromDate(e.target.value);
                    setPage(1);
                  }}
                  className="rounded-xl border border-slate-200 bg-white px-2 py-2 text-xs text-slate-900 focus:border-violet-500 focus:outline-none"
                />
                <input
                  type="date"
                  aria-label="Registered to date"
                  value={toDate}
                  onChange={(e) => {
                    setToDate(e.target.value);
                    setPage(1);
                  }}
                  className="rounded-xl border border-slate-200 bg-white px-2 py-2 text-xs text-slate-900 focus:border-violet-500 focus:outline-none"
                />
              </div>
            </form>

            <div aria-busy={parents.isPlaceholderData} className={parents.isPlaceholderData ? 'opacity-60 transition-opacity' : undefined}>
              {parents.isError ? (
                <ErrorState message={parents.error.message} onRetry={() => void parents.refetch()} />
              ) : !parents.data ? (
                <LoadingState label="Loading parent accounts" />
              ) : parents.data.items.length === 0 ? (
                <EmptyState title="No parent accounts found">
                  {hasParentFilters
                    ? 'Try adjusting your search or filter criteria.'
                    : 'No parent accounts have registered yet.'}
                </EmptyState>
              ) : (
                <>
                  <Table
                    head={['Parent', 'Email', 'Account Status', 'Linked Students', 'Verification', 'Registered', 'Actions']}
                    rows={parents.data.items.map((p) => [
                      <div key="name" className="flex items-center gap-2.5">
                        <span
                          className={cx(
                            'flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold',
                            avatarTone(p.id),
                          )}
                          aria-hidden="true"
                        >
                          {initials(p.name, p.email)}
                        </span>
                        <Link href={`/admin/parents/${p.id}`} className="font-semibold text-slate-900 hover:text-(--accent) hover:underline">
                          {p.name ?? 'Name not provided'}
                        </Link>
                      </div>,
                      <span key="email" className="text-sm text-slate-700">
                        {p.email ?? '—'}
                      </span>,
                      <State key="acct" value={p.accountStatus} />,
                      <span key="linked" className="font-medium text-slate-800">
                        {p.linkedStudentsCount}
                      </span>,
                      verificationSummaryBadge(p.linkedStudentsCount, p.pendingVerificationCount, p.guardianStatus),
                      <span key="reg" className="text-sm text-slate-700">
                        {day(p.registeredAt)}
                      </span>,
                      <Link
                        key="view"
                        href={`/admin/parents/${p.id}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <Eye className="h-3.5 w-3.5" /> View
                      </Link>,
                    ])}
                  />
                  {renderPager(parents.data.total, parents.data.page, parents.data.totalPages, setPage)}
                </>
              )}
            </div>
          </Card>

          <div className="flex items-start gap-3 rounded-2xl border border-violet-200/70 bg-violet-50/50 p-4 text-sm text-slate-700">
            <Info className="mt-0.5 h-5 w-5 shrink-0 text-violet-600" />
            <div>
              <p className="font-semibold text-slate-900">About Parent Accounts</p>
              <p className="mt-0.5 text-xs text-slate-600">
                Parents create accounts via self-registration and link to students through verified guardian invitations or administrative review.
                An active parent account does not grant student access until the parent-student relationship is explicitly verified.
              </p>
            </div>
          </div>
        </>
      )}

      {/* Tabs 2, 3, 4: Pending Verification / Verified Relationships / Rejected */}
      {relAccessStatus && (
        <Card
          title={
            tab === 'pending'
              ? 'Pending Relationship Verification Queue'
              : tab === 'verified'
                ? 'Verified Parent-Student Relationships'
                : 'Rejected Relationship Requests'
          }
        >
          <div className="mb-4 max-w-md">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={relSearchInput}
                onChange={(e) => {
                  setRelSearchInput(e.target.value);
                  setRelPage(1);
                }}
                placeholder="Search by parent or student name/email..."
                aria-label="Search relationships"
                className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-violet-500 focus:outline-none"
              />
            </div>
          </div>

          <div aria-busy={relationships.isPlaceholderData} className={relationships.isPlaceholderData ? 'opacity-60 transition-opacity' : undefined}>
            {relationships.isError ? (
              <ErrorState message={relationships.error.message} onRetry={() => void relationships.refetch()} />
            ) : !relationships.data ? (
              <LoadingState label="Loading relationships" />
            ) : relationships.data.items.length === 0 ? (
              <EmptyState
                title={
                  tab === 'pending'
                    ? 'No relationships are awaiting verification'
                    : tab === 'verified'
                      ? 'No verified relationships found'
                      : 'No rejected relationships found'
                }
              >
                {tab === 'pending'
                  ? 'All parent-student relationship requests have been reviewed.'
                  : 'Records matching this status will appear here.'}
              </EmptyState>
            ) : (
              <>
                <Table
                  head={
                    tab === 'pending'
                      ? ['Parent', 'Student', 'Relationship', 'Requested', 'Status', 'Actions']
                      : tab === 'verified'
                        ? ['Parent', 'Student', 'Relationship', 'Verified Date', 'Status', 'Actions']
                        : ['Parent', 'Student', 'Relationship', 'Requested', 'Reason', 'Status', 'Actions']
                  }
                  rows={relationships.data.items.map((r) => {
                    const parentCell = (
                      <div key="p">
                        <Link href={`/admin/parents/${r.parentId}`} className="font-semibold text-slate-900 hover:text-(--accent) hover:underline">
                          {r.parentName ?? 'Name not provided'}
                        </Link>
                        {r.parentEmail && <p className="text-xs text-slate-500">{r.parentEmail}</p>}
                      </div>
                    );
                    const studentCell = (
                      <div key="s">
                        <Link href={`/admin/students/${r.studentId}`} className="font-medium text-slate-800 hover:text-(--accent) hover:underline">
                          {r.studentName ?? 'Unnamed student'}
                        </Link>
                        {r.studentCode && <p className="text-xs text-slate-500">{r.studentCode}</p>}
                      </div>
                    );
                    const relType = (
                      <span key="rt" className="text-xs text-slate-700">
                        {words(r.relationshipType)}
                        {r.isPrimaryGuardian ? ' · Primary' : ''}
                      </span>
                    );

                    if (tab === 'pending') {
                      return [
                        parentCell,
                        studentCell,
                        relType,
                        day(r.createdAt),
                        <State key="st" value={r.accessStatus} />,
                        <div key="act" className="space-y-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Button
                              variant="primary"
                              disabled={verifyMutation.isPending}
                              onClick={() =>
                                verifyMutation.mutate({
                                  parentId: r.parentId,
                                  relationshipId: r.id,
                                  decision: 'APPROVE',
                                })
                              }
                            >
                              Approve
                            </Button>
                            <Button
                              variant="outline"
                              disabled={verifyMutation.isPending}
                              onClick={() => {
                                setRejectingId(rejectingId === r.id ? null : r.id);
                                setRejectReason('');
                              }}
                            >
                              Reject
                            </Button>
                            <Link
                              href={`/admin/parents/${r.parentId}`}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            >
                              Inspect
                            </Link>
                          </div>
                          {rejectingId === r.id && (
                            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 p-2">
                              <input
                                type="text"
                                value={rejectReason}
                                onChange={(e) => setRejectReason(e.target.value)}
                                placeholder="Mandatory rejection reason..."
                                aria-label="Rejection reason"
                                className="min-w-44 flex-1 rounded border border-rose-300 bg-white px-2 py-1 text-xs"
                              />
                              <Button
                                variant="outline"
                                disabled={verifyMutation.isPending || !rejectReason.trim()}
                                onClick={() =>
                                  verifyMutation.mutate({
                                    parentId: r.parentId,
                                    relationshipId: r.id,
                                    decision: 'REJECT',
                                    reason: rejectReason.trim(),
                                  })
                                }
                              >
                                Confirm Reject
                              </Button>
                            </div>
                          )}
                        </div>,
                      ];
                    }

                    if (tab === 'verified') {
                      return [
                        parentCell,
                        studentCell,
                        relType,
                        day(r.verifiedAt),
                        <State key="st" value={r.accessStatus} />,
                        <Link
                          key="view"
                          href={`/admin/parents/${r.parentId}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <Eye className="h-3.5 w-3.5" /> View
                        </Link>,
                      ];
                    }

                    return [
                      parentCell,
                      studentCell,
                      relType,
                      day(r.createdAt),
                      <span key="rsn" className="text-xs text-slate-700">
                        {r.revocationReason ?? '—'}
                      </span>,
                      <State key="st" value={r.accessStatus} />,
                      <Link
                        key="view"
                        href={`/admin/parents/${r.parentId}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <Eye className="h-3.5 w-3.5" /> View
                      </Link>,
                    ];
                  })}
                />
                {renderPager(
                  relationships.data.total,
                  relationships.data.page,
                  relationships.data.totalPages,
                  setRelPage,
                )}
              </>
            )}
          </div>
        </Card>
      )}

      {/* Tab 5: Parent Requests (Guardian Invitations) */}
      {tab === 'requests' && (
        <Card title="Parent Linking Requests & Invitations">
          <div className="mb-4 max-w-xs">
            <select
              aria-label="Filter requests by status"
              value={reqStatus}
              onChange={(e) => {
                setReqStatus(e.target.value);
                setReqPage(1);
              }}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-violet-500 focus:outline-none"
            >
              <option value="">All Request Statuses</option>
              <option value="PENDING">Pending</option>
              <option value="ACCEPTED">Accepted</option>
              <option value="EXPIRED">Expired</option>
              <option value="REVOKED">Revoked</option>
            </select>
          </div>

          <div aria-busy={requests.isPlaceholderData} className={requests.isPlaceholderData ? 'opacity-60 transition-opacity' : undefined}>
            {requests.isError ? (
              <ErrorState message={requests.error.message} onRetry={() => void requests.refetch()} />
            ) : !requests.data ? (
              <LoadingState label="Loading parent requests" />
            ) : requests.data.items.length === 0 ? (
              <EmptyState title="No parent requests found">
                Guardian linking invitations created by parents or students will appear here.
              </EmptyState>
            ) : (
              <>
                <Table
                  head={['Student', 'Parent / Guardian', 'Direction', 'Relationship', 'Requested', 'Expires / Accepted', 'Status']}
                  rows={requests.data.items.map((req) => [
                    <div key="s">
                      <Link href={`/admin/students/${req.studentId}`} className="font-semibold text-slate-900 hover:text-(--accent) hover:underline">
                        {req.studentName ?? 'Unnamed student'}
                      </Link>
                      {req.studentCode && <p className="text-xs text-slate-500">{req.studentCode}</p>}
                    </div>,
                    <div key="g">
                      {req.parentId ? (
                        <Link href={`/admin/parents/${req.parentId}`} className="font-medium text-(--accent) hover:underline">
                          {req.parentName ?? req.guardianEmail ?? 'Parent account'}
                        </Link>
                      ) : (
                        <span className="text-sm text-slate-700">{req.guardianEmail ?? '—'}</span>
                      )}
                    </div>,
                    <span key="dir" className="text-xs text-slate-600">
                      {words(req.invitationDirection)}
                    </span>,
                    <span key="rt" className="text-xs text-slate-700">
                      {words(req.relationshipType)}
                    </span>,
                    day(req.createdAt),
                    req.acceptedAt ? `Accepted ${day(req.acceptedAt)}` : `Expires ${day(req.expiresAt)}`,
                    <State key="st" value={req.invitationStatus} />,
                  ])}
                />
                {renderPager(requests.data.total, requests.data.page, requests.data.totalPages, setReqPage)}
              </>
            )}
          </div>
        </Card>
      )}
    </div>
  );
}
