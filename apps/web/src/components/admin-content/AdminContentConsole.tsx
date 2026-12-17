'use client';

import {
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Edit3,
  Eye,
  FileText,
  History,
  Layers,
  LayoutDashboard,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { control, Labelled } from '@/components/admin-courses/shared';
import { useApi } from '@/components/query';
import {
  Button,
  buttonClass,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  StatCard,
  Table,
  cx,
} from '@/components/ui';
import { api } from '@/lib/api';
import { useDebounced } from '@/lib/useDebounced';

type ContentTab = 'overview' | 'courses' | 'library' | 'reviews' | 'published' | 'audit';

interface CourseSummary {
  courses: { total: number; published: number; draft: number };
  pendingReview: number;
}

interface AdminCourseRow {
  id: string;
  title: string;
  code?: string | null;
  status: string;
  subject?: { name?: string } | string | null;
  tutorName?: string | null;
  updatedAt: string;
}

interface ResourceRow {
  id: string;
  title: string;
  resourceType: string;
  mimeType?: string | null;
  scanStatus?: string | null;
  status?: string | null;
  createdAt: string;
}

interface PublicationReviewItem {
  id: string;
  contentType: string;
  contentId: string;
  courseVersionId: string | null;
  submittedBy: string;
  decision: string;
  reviewNotes: string | null;
  submittedAt: string;
}

interface AuditLogItem {
  id: string;
  actorUserId: string;
  actionType: string;
  entityType: string;
  entityId: string;
  createdAt: string;
}

const ACTION_META: Record<string, { label: string; detail: string; cls: string }> = {
  COURSE_PUBLISHED: {
    label: 'Published',
    detail: 'Course published',
    cls: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  },
  APPROVE_CONTENT: {
    label: 'Approved',
    detail: 'Content version approved',
    cls: 'border-blue-200 bg-blue-50 text-blue-800',
  },
  REJECT_CONTENT: {
    label: 'Rejected',
    detail: 'Content submission rejected',
    cls: 'border-red-200 bg-red-50 text-red-800',
  },
  SUBMIT_CONTENT_REVIEW: {
    label: 'Review Submitted',
    detail: 'Content submitted for review',
    cls: 'border-purple-200 bg-purple-50 text-purple-800',
  },
  TUTOR_COURSE_CREATED: {
    label: 'Created',
    detail: 'Course created by tutor',
    cls: 'border-slate-200 bg-slate-100 text-slate-800',
  },
};

export function formatAuditAction(actionType: string): { label: string; detail: string; cls: string } {
  if (ACTION_META[actionType]) return ACTION_META[actionType];
  const readable = actionType
    .toLowerCase()
    .split('_')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
  return {
    label: readable,
    detail: readable,
    cls: 'border-slate-200 bg-slate-100 text-slate-800',
  };
}

export function AdminContentConsole() {
  const [tab, setTab] = useState<ContentTab>('overview');
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounced(search, 250);
  const [courseStatus, setCourseStatus] = useState('');
  const [reviewDecision, setReviewDecision] = useState('PENDING');
  const [auditActionFilter, setAuditActionFilter] = useState('');
  const [page, setPage] = useState(1);

  const [selectedReview, setSelectedReview] = useState<PublicationReviewItem | null>(null);
  const [reviewNotes, setReviewNotes] = useState('');
  const [selectedAudit, setSelectedAudit] = useState<AuditLogItem | null>(null);
  const [confirmAction, setConfirmAction] = useState<{ id: string; title: string; type: 'unpublish' | 'archive' } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const summary = useApi<CourseSummary>('/admin/courses/summary', { staleTime: 30_000 });
  const reviews = useApi<PublicationReviewItem[]>(
    `/content/reviews${reviewDecision && reviewDecision !== 'ALL' ? `?decision=${encodeURIComponent(reviewDecision)}` : ''}`,
    { staleTime: 15_000 },
  );
  const auditLogs = useApi<AuditLogItem[]>('/content/audit-logs', { staleTime: 15_000 });

  const coursesPath = useMemo(() => {
    if (tab !== 'courses' && tab !== 'published') return null;
    const p = new URLSearchParams({ page: String(page), limit: '20' });
    if (debouncedSearch.trim()) p.set('q', debouncedSearch.trim());
    if (tab === 'published') p.set('status', 'PUBLISHED');
    else if (courseStatus) p.set('status', courseStatus);
    return `/admin/courses?${p.toString()}`;
  }, [tab, page, debouncedSearch, courseStatus]);
  const courses = useApi<{ items?: AdminCourseRow[]; courses?: AdminCourseRow[]; total?: number }>(
    coursesPath,
    { keepPrevious: true },
  );

  const resourcesPath = useMemo(() => {
    const p = new URLSearchParams({ page: String(tab === 'library' ? page : 1), limit: tab === 'library' ? '20' : '5' });
    if (tab === 'library' && debouncedSearch.trim()) p.set('q', debouncedSearch.trim());
    return `/resources?${p.toString()}`;
  }, [tab, page, debouncedSearch]);
  const resources = useApi<{ items?: ResourceRow[]; total?: number } | ResourceRow[]>(
    resourcesPath,
    { keepPrevious: true, staleTime: 30_000 },
  );

  const pendingReviews = reviews.data ?? [];
  const allAudit = auditLogs.data ?? [];
  const resourceItems: ResourceRow[] = Array.isArray(resources.data)
    ? resources.data
    : (resources.data?.items ?? []);
  const resourceTotal = Array.isArray(resources.data)
    ? resources.data.length
    : (resources.data?.total ?? resourceItems.length);
  const courseItems = courses.data?.items ?? courses.data?.courses ?? [];

  const filteredAudit = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return allAudit.filter((a) => {
      if (auditActionFilter && a.actionType !== auditActionFilter) return false;
      if (!q) return true;
      return (
        a.actionType.toLowerCase().includes(q) ||
        a.entityType.toLowerCase().includes(q) ||
        a.entityId.toLowerCase().includes(q) ||
        a.actorUserId.toLowerCase().includes(q)
      );
    });
  }, [allAudit, auditActionFilter, debouncedSearch]);

  const auditActionOptions = useMemo(
    () => Array.from(new Set(allAudit.map((a) => a.actionType))).sort(),
    [allAudit],
  );

  const refreshing = summary.isFetching || reviews.isFetching || auditLogs.isFetching || courses.isFetching;

  function refreshAll() {
    void Promise.all([
      summary.refetch(),
      reviews.refetch(),
      auditLogs.refetch(),
      ...(coursesPath ? [courses.refetch()] : []),
      resources.refetch(),
    ]);
  }

  async function decideReview(contentId: string, action: 'approve' | 'reject') {
    if (busy) return;
    if (action === 'reject' && !reviewNotes.trim()) {
      setActionError('Please enter a review note explaining why the submission is rejected.');
      return;
    }
    setBusy(contentId);
    setActionError(null);
    setFeedback(null);
    try {
      await api(`/content/${contentId}/${action}`, {
        method: 'POST',
        body: JSON.stringify({ reviewNotes: reviewNotes.trim() || undefined }),
      });
      setReviewNotes('');
      setSelectedReview(null);
      setFeedback(`Submission ${action === 'approve' ? 'approved' : 'rejected'} and logged.`);
      await Promise.all([summary.refetch(), reviews.refetch(), auditLogs.refetch()]);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : `Failed to ${action} content`);
    } finally {
      setBusy(null);
    }
  }

  async function runCourseLifecycle(id: string, action: 'publish' | 'unpublish' | 'archive') {
    if (busy) return;
    setBusy(id);
    setActionError(null);
    setFeedback(null);
    try {
      await api(`/admin/courses/${id}/${action}`, { method: 'POST', body: '{}' });
      setConfirmAction(null);
      setFeedback(`Course ${action}ed successfully.`);
      await Promise.all([summary.refetch(), courses.refetch(), auditLogs.refetch()]);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : `Failed to ${action} course`);
    } finally {
      setBusy(null);
    }
  }

  const tabs: Array<{ id: ContentTab; label: string; icon: typeof LayoutDashboard; badge?: number }> = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'courses', label: 'Courses', icon: BookOpen },
    { id: 'library', label: 'Content Library', icon: Layers },
    { id: 'reviews', label: 'Review & Approvals', icon: ClipboardCheck, badge: pendingReviews.length },
    { id: 'published', label: 'Published', icon: CheckCircle2 },
    { id: 'audit', label: 'Audit Logs', icon: History },
  ];

  const totalCourses = summary.data?.courses.total ?? 0;
  const publishedCourses = summary.data?.courses.published ?? 0;
  const publishedPct = totalCourses > 0 ? Math.round((publishedCourses / totalCourses) * 100) : 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Courses &amp; Content Management</h1>
          <p className="text-sm text-slate-600">
            Create, review, approve, publish and manage learning content across courses.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" busy={refreshing} onClick={refreshAll}>
            <RefreshCw className={cx('size-4', refreshing && 'animate-spin')} aria-hidden />
            Refresh
          </Button>
          <Link
            href="/admin/courses/new"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            <Plus className="size-4" aria-hidden />
            Create Course
          </Link>
        </div>
      </div>

      {/* 6 Navigation Tabs */}
      <nav className="flex flex-wrap gap-2 border-b border-slate-200 pb-2" role="tablist" aria-label="Content management tabs">
        {tabs.map((t) => {
          const Icon = t.icon;
          return (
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
                'inline-flex min-h-10 items-center gap-2 rounded-lg px-3.5 py-1.5 text-sm font-semibold transition',
                tab === t.id
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
              )}
            >
              <Icon className="size-4" aria-hidden />
              <span>{t.label}</span>
              {typeof t.badge === 'number' && t.badge > 0 && (
                <span className="rounded-full bg-rose-500 px-1.5 py-0.5 text-[11px] font-bold text-white">
                  {t.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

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

      {confirmAction && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
          <span>
            Confirm {confirmAction.type} for <strong>{confirmAction.title}</strong>? Historical enrolments and audit logs are preserved.
          </span>
          <div className="flex gap-2">
            <Button
              busy={busy === confirmAction.id}
              onClick={() => void runCourseLifecycle(confirmAction.id, confirmAction.type)}
            >
              Confirm
            </Button>
            <Button variant="outline" onClick={() => setConfirmAction(null)}>
              Cancel
            </Button>
          </div>
        </div>
      )}

      {/* TAB 1: OVERVIEW */}
      {tab === 'overview' && (
        <div className="space-y-6">
          {/* 5 KPI Cards */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <button type="button" onClick={() => setTab('courses')} className="text-left">
              <StatCard
                icon={BookOpen}
                label="Total Courses"
                value={summary.data ? totalCourses.toLocaleString() : summary.isError ? '—' : '…'}
                note="Available to administer"
              />
            </button>
            <button type="button" onClick={() => setTab('published')} className="text-left">
              <StatCard
                icon={CheckCircle2}
                label="Published Courses"
                value={summary.data ? publishedCourses.toLocaleString() : summary.isError ? '—' : '…'}
                note={summary.data ? `${publishedPct}% of total` : undefined}
              />
            </button>
            <button type="button" onClick={() => setTab('reviews')} className="text-left">
              <StatCard
                icon={Clock}
                label="Pending Review"
                value={reviews.data ? pendingReviews.length.toLocaleString() : reviews.isError ? '—' : '…'}
                note={pendingReviews.length > 0 ? 'Requires action' : 'Queue clear'}
              />
            </button>
            <button type="button" onClick={() => { setCourseStatus('DRAFT'); setTab('courses'); }} className="text-left">
              <StatCard
                icon={Edit3}
                label="Drafts"
                value={summary.data ? summary.data.courses.draft.toLocaleString() : summary.isError ? '—' : '…'}
                note="Unpublished drafts"
              />
            </button>
            <button type="button" onClick={() => setTab('library')} className="text-left">
              <StatCard
                icon={Layers}
                label="Total Content Items"
                value={resources.data ? resourceTotal.toLocaleString() : resources.isError ? '—' : '…'}
                note="Videos, documents, resources"
              />
            </button>
          </div>

          {/* Review Queue + Create & Manage Learning Content */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Card
              title="Content Review Queue"
              action={
                <button
                  type="button"
                  onClick={() => setTab('reviews')}
                  className="text-xs font-semibold text-indigo-700 hover:underline"
                >
                  View All →
                </button>
              }
            >
              {reviews.isError ? (
                <ErrorState message={reviews.error.message} onRetry={() => void reviews.refetch()} />
              ) : reviews.isLoading ? (
                <LoadingState label="Loading pending reviews..." />
              ) : pendingReviews.length === 0 ? (
                <EmptyState title="No pending content submissions" />
              ) : (
                <ul className="divide-y divide-slate-100 text-sm">
                  {pendingReviews.slice(0, 4).map((rev) => (
                    <li key={rev.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                      <div>
                        <div className="font-semibold text-slate-900">
                          {rev.contentType} · {rev.contentId.slice(0, 8)}…
                        </div>
                        <div className="text-xs text-slate-500">
                          Submitted {new Date(rev.submittedAt).toLocaleDateString()}
                        </div>
                      </div>
                      <Button
                        variant="outline"
                        onClick={() => {
                          setSelectedReview(rev);
                          setTab('reviews');
                        }}
                      >
                        Review
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card title="Create &amp; Manage Learning Content">
              <div className="space-y-4 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 p-5 text-white">
                <ul className="space-y-1.5 text-xs text-indigo-100">
                  <li>• Create courses and curriculum structures</li>
                  <li>• Upload videos, PDFs, and learning resources</li>
                  <li>• Manage assignments and examinations</li>
                  <li>• Review submissions and publish safely</li>
                </ul>
                <div className="flex flex-wrap gap-2">
                  <Link
                    href="/admin/courses/new"
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-white px-3.5 py-2 text-xs font-bold text-indigo-700 hover:bg-indigo-50"
                  >
                    <Plus className="size-4" aria-hidden />
                    Create Course
                  </Link>
                  <Link
                    href="/admin/assignments"
                    className="inline-flex min-h-10 items-center rounded-lg border border-white/40 px-3 py-2 text-xs font-semibold text-white hover:bg-white/10"
                  >
                    Assignments
                  </Link>
                  <Link
                    href="/admin/examinations"
                    className="inline-flex min-h-10 items-center rounded-lg border border-white/40 px-3 py-2 text-xs font-semibold text-white hover:bg-white/10"
                  >
                    Examinations
                  </Link>
                </div>
              </div>
            </Card>
          </div>

          {/* Recent Audit Logs Preview */}
          <Card
            title="Recent Content Audit Logs"
            action={
              <button
                type="button"
                onClick={() => setTab('audit')}
                className="text-xs font-semibold text-indigo-700 hover:underline"
              >
                View All →
              </button>
            }
          >
            {auditLogs.isError ? (
              <ErrorState message={auditLogs.error.message} onRetry={() => void auditLogs.refetch()} />
            ) : auditLogs.isLoading ? (
              <LoadingState label="Loading audit logs..." />
            ) : allAudit.length === 0 ? (
              <EmptyState title="No audit logs recorded" />
            ) : (
              <Table
                head={['Action', 'Details', 'Entity', 'Actor', 'Date & Time']}
                rows={allAudit.slice(0, 6).map((log) => {
                  const meta = formatAuditAction(log.actionType);
                  return [
                    <span key="act" className={cx('inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold', meta.cls)}>
                      {meta.label}
                    </span>,
                    meta.detail,
                    `${log.entityType} (${log.entityId.slice(0, 8)}…)`,
                    log.actorUserId.slice(0, 8),
                    new Date(log.createdAt).toLocaleString(),
                  ];
                })}
              />
            )}
          </Card>
        </div>
      )}

      {/* TAB 2 & 5: COURSES / PUBLISHED */}
      {(tab === 'courses' || tab === 'published') && (
        <Card title={tab === 'published' ? 'Published Courses' : 'Courses Directory'}>
          <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Labelled label="Search courses" className="sm:col-span-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-3.5 size-4 text-slate-400" aria-hidden />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Search by course title..."
                  className={cx(control, 'pl-9')}
                />
              </div>
            </Labelled>
            {tab === 'courses' && (
              <Labelled label="Course status">
                <select
                  value={courseStatus}
                  onChange={(e) => {
                    setCourseStatus(e.target.value);
                    setPage(1);
                  }}
                  className={control}
                >
                  <option value="">All statuses</option>
                  <option value="PUBLISHED">Published</option>
                  <option value="DRAFT">Draft</option>
                  <option value="ARCHIVED">Archived</option>
                </select>
              </Labelled>
            )}
          </div>

          {courses.isError ? (
            <ErrorState message={courses.error.message} onRetry={() => void courses.refetch()} />
          ) : courses.isLoading ? (
            <LoadingState label="Loading courses..." />
          ) : courseItems.length === 0 ? (
            <EmptyState title="No courses found" />
          ) : (
            <Table
              head={['Course', 'Status', 'Last Updated', 'Actions']}
              rows={courseItems.map((c) => [
                <Link key="t" href={`/admin/courses/${c.id}`} className="font-semibold text-indigo-700 hover:underline">
                  {c.title}
                </Link>,
                c.status,
                new Date(c.updatedAt).toLocaleDateString(),
                <div key="a" className="flex flex-wrap gap-2">
                  <Link href={`/admin/courses/${c.id}/edit`} className={buttonClass('outline')}>
                    Edit
                  </Link>
                  {c.status === 'PUBLISHED' ? (
                    <Button
                      variant="outline"
                      busy={busy === c.id}
                      onClick={() => setConfirmAction({ id: c.id, title: c.title, type: 'unpublish' })}
                    >
                      Unpublish
                    </Button>
                  ) : c.status === 'DRAFT' ? (
                    <Button
                      variant="outline"
                      busy={busy === c.id}
                      onClick={() => void runCourseLifecycle(c.id, 'publish')}
                    >
                      Publish
                    </Button>
                  ) : null}
                  {c.status !== 'ARCHIVED' && (
                    <Button
                      variant="outline"
                      busy={busy === c.id}
                      onClick={() => setConfirmAction({ id: c.id, title: c.title, type: 'archive' })}
                    >
                      Archive
                    </Button>
                  )}
                </div>,
              ])}
            />
          )}
        </Card>
      )}

      {/* TAB 3: CONTENT LIBRARY */}
      {tab === 'library' && (
        <Card title="Learning Content Library">
          <div className="mb-4 max-w-sm">
            <Labelled label="Search resources">
              <input
                type="search"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search title or resource..."
                className={control}
              />
            </Labelled>
          </div>
          {resources.isError ? (
            <ErrorState message={resources.error.message} onRetry={() => void resources.refetch()} />
          ) : resources.isLoading ? (
            <LoadingState label="Loading content library..." />
          ) : resourceItems.length === 0 ? (
            <EmptyState title="No learning resources found" />
          ) : (
            <Table
              head={['Title', 'Type', 'Scan Status', 'Created']}
              rows={resourceItems.map((r) => [
                <span key="t" className="inline-flex items-center gap-1.5 font-semibold text-slate-900">
                  <FileText className="size-4 text-indigo-600" aria-hidden />
                  {r.title}
                </span>,
                r.resourceType,
                r.scanStatus ?? r.status ?? '—',
                new Date(r.createdAt).toLocaleDateString(),
              ])}
            />
          )}
        </Card>
      )}

      {/* TAB 4: REVIEW & APPROVALS */}
      {tab === 'reviews' && (
        <Card title="Review &amp; Approvals Queue">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <Labelled label="Decision filter" className="w-56">
              <select value={reviewDecision} onChange={(e) => setReviewDecision(e.target.value)} className={control}>
                <option value="PENDING">Pending Review</option>
                <option value="APPROVED">Approved</option>
                <option value="REJECTED">Rejected</option>
                <option value="ALL">All Decisions</option>
              </select>
            </Labelled>
            <Labelled label="Reviewer notes (required for rejection)" className="min-w-72 flex-1">
              <input
                type="text"
                value={reviewNotes}
                onChange={(e) => setReviewNotes(e.target.value)}
                placeholder="Optional approval note or required rejection reason..."
                className={control}
              />
            </Labelled>
          </div>

          {selectedReview && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-indigo-200 bg-indigo-50/70 p-3 text-xs">
              <span>
                Inspecting <strong>{selectedReview.contentType}</strong> ({selectedReview.contentId}) · Submitted by{' '}
                {selectedReview.submittedBy}
              </span>
              <Button variant="outline" onClick={() => setSelectedReview(null)}>
                <X className="size-3.5" aria-hidden />
                Close
              </Button>
            </div>
          )}

          {reviews.isError ? (
            <ErrorState message={reviews.error.message} onRetry={() => void reviews.refetch()} />
          ) : reviews.isLoading ? (
            <LoadingState label="Loading submissions..." />
          ) : pendingReviews.length === 0 ? (
            <EmptyState title="No content submissions match this filter" />
          ) : (
            <Table
              head={['Type', 'Content ID', 'Submitted By', 'Submitted At', 'Decision', 'Actions']}
              rows={pendingReviews.map((rev) => [
                rev.contentType,
                rev.contentId,
                rev.submittedBy.slice(0, 8),
                new Date(rev.submittedAt).toLocaleString(),
                rev.decision,
                rev.decision === 'PENDING' ? (
                  <div key="a" className="flex gap-2">
                    <Button busy={busy === rev.contentId} onClick={() => void decideReview(rev.contentId, 'approve')}>
                      Approve
                    </Button>
                    <Button variant="outline" busy={busy === rev.contentId} onClick={() => void decideReview(rev.contentId, 'reject')}>
                      Reject
                    </Button>
                  </div>
                ) : (
                  <span key="d" className="text-xs text-slate-500">
                    {rev.reviewNotes ?? '—'}
                  </span>
                ),
              ])}
            />
          )}
        </Card>
      )}

      {/* TAB 6: AUDIT LOGS */}
      {tab === 'audit' && (
        <Card title="Content Audit Logs (Immutable)">
          {selectedAudit && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
              <div>
                <strong>{formatAuditAction(selectedAudit.actionType).label}</strong> ({selectedAudit.actionType}) ·{' '}
                Entity: <code>{selectedAudit.entityType}:{selectedAudit.entityId}</code> · Actor:{' '}
                <code>{selectedAudit.actorUserId}</code> · {new Date(selectedAudit.createdAt).toLocaleString()}
              </div>
              <Button variant="outline" onClick={() => setSelectedAudit(null)}>
                Close
              </Button>
            </div>
          )}

          <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Labelled label="Search audit logs">
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search action, entity, or actor ID..."
                className={control}
              />
            </Labelled>
            <Labelled label="Action type">
              <select value={auditActionFilter} onChange={(e) => setAuditActionFilter(e.target.value)} className={control}>
                <option value="">All Actions</option>
                {auditActionOptions.map((a) => (
                  <option key={a} value={a}>
                    {formatAuditAction(a).label} ({a})
                  </option>
                ))}
              </select>
            </Labelled>
          </div>

          {auditLogs.isError ? (
            <ErrorState message={auditLogs.error.message} onRetry={() => void auditLogs.refetch()} />
          ) : auditLogs.isLoading ? (
            <LoadingState label="Loading audit logs..." />
          ) : filteredAudit.length === 0 ? (
            <EmptyState title="No audit logs match your filters" />
          ) : (
            <Table
              head={['Action', 'Details', 'Course / Content', 'Actor', 'Date & Time', 'Details']}
              rows={filteredAudit.map((log) => {
                const meta = formatAuditAction(log.actionType);
                return [
                  <span key="a" className={cx('inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold', meta.cls)}>
                    {meta.label}
                  </span>,
                  meta.detail,
                  `${log.entityType} (${log.entityId.slice(0, 8)}…)`,
                  log.actorUserId.slice(0, 8),
                  new Date(log.createdAt).toLocaleString(),
                  <Button key="v" variant="outline" onClick={() => setSelectedAudit(log)}>
                    <Eye className="size-4" aria-hidden />
                    View
                  </Button>,
                ];
              })}
            />
          )}
        </Card>
      )}
    </div>
  );
}
