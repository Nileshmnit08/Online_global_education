// Pure logic behind the admin "Users & roles" tabs: tutor verification and the five moderation queues.
// Nothing here touches the network or React, so every rule can be tested on its own.

import { ApiError } from './api';

export const APPLICATION_PAGE_SIZES = [10, 25, 50, 100] as const;
export const DEFAULT_APPLICATION_PAGE_SIZE = 25;
/** The server refuses a decision reason shorter than this for reject and suspend. Keep in step with MIN_DECISION_REASON_LENGTH in the API. */
export const MIN_REASON_LENGTH = 5;
export const MAX_REASON_LENGTH = 1000;
/** The queues the API cannot page yet show this many rows and reveal more on request. */
export const QUEUE_VISIBLE_STEP = 25;

export type VerificationStatus =
  | 'DRAFT' | 'SUBMITTED' | 'UNDER_REVIEW' | 'ADDITIONAL_INFORMATION_REQUIRED' | 'APPROVED' | 'REJECTED' | 'SUSPENDED';

export interface ApplicationRow {
  id: string;
  userId: string;
  professionalDisplayName: string | null;
  headline: string | null;
  tutorEmail: string | null;
  verificationStatus: VerificationStatus;
  profileCompletionPercentage: number;
  submittedAt: string | null;
  updatedAt: string;
}

export interface ApplicationsPage {
  applications: ApplicationRow[];
  total: number;
  limit: number;
  offset: number;
  counts: Record<string, number>;
}

/** The tabs of the verification list. `''` is every application. */
export const VERIFICATION_FILTERS: { value: '' | VerificationStatus; label: string }[] = [
  { value: '', label: 'All' },
  { value: 'SUBMITTED', label: 'Submitted' },
  { value: 'UNDER_REVIEW', label: 'Under review' },
  { value: 'APPROVED', label: 'Approved' },
  { value: 'REJECTED', label: 'Rejected' },
  { value: 'SUSPENDED', label: 'Suspended' },
];

const LABELS: Record<string, string> = {
  DRAFT: 'Draft',
  SUBMITTED: 'Submitted',
  UNDER_REVIEW: 'Under review',
  ADDITIONAL_INFORMATION_REQUIRED: 'More information requested',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  SUSPENDED: 'Suspended',
  PENDING_APPROVAL: 'Waiting for approval',
  PENDING_REVIEW: 'Waiting for review',
  PENDING_MODERATION: 'Waiting for moderation',
  PUBLISHED: 'Published',
  UNPUBLISHED: 'Unpublished',
  HIDDEN: 'Hidden',
  REMOVED: 'Removed',
  PENDING: 'Pending',
  CANCELLED: 'Cancelled',
  OPEN: 'Open',
  RESOLVED: 'Resolved',
  RESTRICTED: 'Restricted',
};

/** A status or type as a person would say it. Unknown values are made readable instead of shown as codes. */
export function statusLabel(value: string | null | undefined): string {
  if (!value) return '—';
  if (LABELS[value]) return LABELS[value];
  const spaced = value.toLowerCase().replaceAll('_', ' ');
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

export function statusTone(status: string | null | undefined): 'neutral' | 'info' | 'good' | 'bad' {
  if (!status) return 'neutral';
  if (['APPROVED', 'PUBLISHED', 'RESOLVED'].includes(status)) return 'good';
  if (['REJECTED', 'SUSPENDED', 'HIDDEN', 'REMOVED', 'RESTRICTED'].includes(status)) return 'bad';
  if (status === 'SUBMITTED' || status === 'UNDER_REVIEW' || status.startsWith('PENDING') || status === 'ADDITIONAL_INFORMATION_REQUIRED') return 'info';
  return 'neutral';
}

/** Honest fallbacks: when a tutor has not written a name or headline yet, say so and still identify them by email. */
export function applicantName(row: Pick<ApplicationRow, 'professionalDisplayName' | 'tutorEmail'>): string {
  const name = row.professionalDisplayName?.trim();
  return name || row.tutorEmail || 'Name not provided yet';
}
export const applicantHeadline = (row: Pick<ApplicationRow, 'headline'>): string =>
  row.headline?.trim() || 'No headline written yet';

export function completion(row: Pick<ApplicationRow, 'profileCompletionPercentage'>): number {
  const v = Number(row.profileCompletionPercentage);
  return Number.isFinite(v) ? Math.min(100, Math.max(0, Math.round(v))) : 0;
}

export type Decision = 'approve' | 'reject' | 'suspend';

/** Which decisions make sense for an application in this status. Mirrors the rules the server enforces. */
export function decisionsFor(status: string): Decision[] {
  switch (status) {
    case 'SUBMITTED':
    case 'UNDER_REVIEW':
    case 'ADDITIONAL_INFORMATION_REQUIRED':
      return ['approve', 'reject'];
    case 'APPROVED':
      return ['suspend'];
    default:
      return [];
  }
}

export const DECISION_RESULT: Record<Decision, VerificationStatus> = {
  approve: 'APPROVED',
  reject: 'REJECTED',
  suspend: 'SUSPENDED',
};
export const DECISION_NEEDS_REASON: Record<Decision, boolean> = { approve: false, reject: true, suspend: true };

/** Returns the message to show beside the reason box, or null when the reason is acceptable. */
export function reasonProblem(reason: string, required: boolean): string | null {
  const text = reason.trim();
  if (!text) return required ? 'Write the reason. It is kept in the audit history.' : null;
  if (text.length < MIN_REASON_LENGTH) return `Write at least ${MIN_REASON_LENGTH} characters.`;
  if (text.length > MAX_REASON_LENGTH) return `Keep the reason under ${MAX_REASON_LENGTH} characters.`;
  return null;
}

export function applicationsPath(f: { status: string; query: string; page: number; pageSize: number }): string {
  const params = new URLSearchParams({ limit: String(f.pageSize), offset: String((f.page - 1) * f.pageSize) });
  if (f.status) params.set('status', f.status);
  if (f.query.trim()) params.set('query', f.query.trim());
  return `/admin/tutors/applications?${params}`;
}

export const pageCount = (total: number, pageSize: number) => Math.max(1, Math.ceil(total / pageSize));

/** The list key prefix, so a decision refreshes the verification lists and nothing else. */
export const APPLICATIONS_PREFIX = '/admin/tutors/applications';

/**
 * What the list looks like once one application has the new status, before the server has answered.
 * The row stays in view with its new status (it leaves the list on the refetch if the filter no longer matches),
 * and the counts move by one. The original is returned untouched for rollback.
 */
export function withDecision(page: ApplicationsPage, id: string, next: VerificationStatus): ApplicationsPage {
  const row = page.applications.find((a) => a.id === id);
  if (!row || row.verificationStatus === next) return page;
  const counts = { ...page.counts };
  counts[row.verificationStatus] = Math.max(0, (counts[row.verificationStatus] ?? 0) - 1);
  counts[next] = (counts[next] ?? 0) + 1;
  return {
    ...page,
    counts,
    applications: page.applications.map((a) => (a.id === id ? { ...a, verificationStatus: next } : a)),
  };
}

/** A message safe to put on screen: no endpoint paths, no stack traces, no raw server text. */
export function friendlyError(error: unknown, online: boolean = typeof navigator === 'undefined' || navigator.onLine): string {
  if (!online) return 'You are offline. Reconnect and try again.';
  if (error instanceof ApiError) {
    if (error.status === 401) return 'Your session has ended. Sign in again to continue.';
    if (error.status === 403) return 'Your role does not have access to this. Ask a super administrator if you need it.';
    if (error.code === 'TIMEOUT') return 'The server is taking too long to answer. Try again in a moment.';
    if (error.code === 'NETWORK') return 'Cannot reach the server. Check your connection and try again.';
    if (error.status === 409) return error.message;
    if (error.status === 404) return 'This item no longer exists. Refresh the list.';
    if (error.status >= 500) return 'Something went wrong on our side. Try again in a moment.';
    return looksTechnical(error.message) ? 'That did not work. Check what you entered and try again.' : error.message;
  }
  return 'Something went wrong. Try again.';
}

const looksTechnical = (text: string) => /\/api\/|https?:\/\/|\bat \S+\(|Prisma|ECONN|\bSQL\b|Unexpected token|Cannot (GET|POST)/i.test(text);

/** Retrying is only safe for a read. A decision is never sent twice automatically. */
export const isRetryable = (error: unknown) =>
  error instanceof ApiError && (error.code === 'NETWORK' || error.code === 'TIMEOUT' || error.status >= 500);

// ---- The five moderation queues -------------------------------------------------------------------------------

export interface QueueAction {
  /** The verb on the button. */
  label: string;
  /** Appended to the item's path: `${base}/${id}/${path}`. */
  path: string;
  /** The key the API reads the note from. Missing means the endpoint takes no note. */
  noteKey?: 'reviewNotes' | 'resolutionNotes';
  /** The person must write a note before the button works. */
  reason?: boolean;
  /** Confirmation sentence. */
  confirm: string;
  tone?: 'good' | 'warn' | 'bad';
  /** Statuses the button is shown for. Omit to show it for every status. */
  when?: string[];
  /** For an action that does not live under the queue's own path. */
  url?: (item: QueueItem) => string;
  /** The status the item has afterwards. Omit when the action leaves the status as it is. */
  result?: string;
}

/** The list with one item shown in its new status, or the same list when nothing changes. */
export function withItemStatus(cfg: QueueConfig, data: Record<string, unknown>, id: string, next: string): Record<string, unknown> {
  const items = data[cfg.listKey];
  if (!Array.isArray(items)) return data;
  return { ...data, [cfg.listKey]: (items as QueueItem[]).map((i) => (cfg.idOf(i) === id ? { ...i, [cfg.statusKey]: next } : i)) };
}

export const actionUrl = (cfg: QueueConfig, action: QueueAction, item: QueueItem): string =>
  action.url ? action.url(item) : `${cfg.actionBase}/${cfg.idOf(item)}/${action.path}`;

export interface QueueConfig {
  id: 'services' | 'publications' | 'reviews' | 'leave' | 'moderation';
  title: string;
  /** What the person is looking at, for headings and empty states. */
  noun: string;
  path: string;
  /** The key of the array in the response. */
  listKey: string;
  /** Where an item's id comes from. */
  idOf: (item: QueueItem) => string;
  /** Path of the action endpoints. */
  actionBase: string;
  /** Filter values. Empty when the endpoint takes no filter. */
  statuses: string[];
  /** The field of an item that holds its status. */
  statusKey: string;
  actions: QueueAction[];
  /** Reports the contract is missing: shown to the admin plainly instead of a button that cannot work. */
  limitations?: string;
}

export type QueueItem = Record<string, unknown> & { id?: string };

const str = (v: unknown) => (typeof v === 'string' ? v : '');

export const QUEUES: Record<QueueConfig['id'], QueueConfig> = {
  services: {
    id: 'services',
    title: 'Tutor services',
    noun: 'service',
    path: '/admin/tutor-services',
    listKey: 'services',
    idOf: (i) => str(i.id),
    actionBase: '/admin/tutor-services',
    statuses: ['PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'SUSPENDED', 'DRAFT'],
    statusKey: 'publicationStatus',
    actions: [
      { label: 'Approve', result: 'APPROVED', path: 'approve', noteKey: 'reviewNotes', confirm: 'Approve this service so it can be offered to students?', tone: 'good', when: ['PENDING_APPROVAL'] },
      { label: 'Reject', result: 'REJECTED', path: 'reject', noteKey: 'reviewNotes', reason: true, confirm: 'Reject this service?', tone: 'bad', when: ['PENDING_APPROVAL'] },
      { label: 'Suspend', result: 'SUSPENDED', path: 'suspend', noteKey: 'reviewNotes', reason: true, confirm: 'Suspend this approved service?', tone: 'warn', when: ['APPROVED'] },
    ],
  },
  publications: {
    id: 'publications',
    title: 'Publications',
    noun: 'profile publication',
    path: '/admin/tutor-publications',
    listKey: 'publications',
    idOf: (i) => str(i.tutorId) || str(i.id),
    actionBase: '/admin/tutor-publications',
    statuses: ['PENDING_REVIEW', 'APPROVED', 'PUBLISHED', 'UNPUBLISHED', 'REJECTED', 'SUSPENDED', 'DRAFT'],
    statusKey: 'publicationStatus',
    actions: [
      { label: 'Approve', result: 'APPROVED', path: 'approve', noteKey: 'reviewNotes', confirm: 'Approve this tutor profile for publication?', tone: 'good', when: ['PENDING_REVIEW'] },
      { label: 'Reject', result: 'REJECTED', path: 'reject', noteKey: 'reviewNotes', reason: true, confirm: 'Reject this profile?', tone: 'bad', when: ['PENDING_REVIEW'] },
      { label: 'Suspend', result: 'SUSPENDED', path: 'suspend', noteKey: 'reviewNotes', reason: true, confirm: 'Take this profile off the public site?', tone: 'warn', when: ['APPROVED', 'PUBLISHED'] },
    ],
  },
  reviews: {
    id: 'reviews',
    title: 'Reviews',
    noun: 'review',
    path: '/admin/tutor-reviews',
    listKey: 'reviews',
    idOf: (i) => str(i.id),
    actionBase: '/admin/tutor-reviews',
    statuses: ['PENDING_MODERATION', 'PUBLISHED', 'HIDDEN', 'REJECTED', 'SUBMITTED'],
    statusKey: 'reviewStatus',
    actions: [
      { label: 'Publish', result: 'PUBLISHED', path: 'publish', confirm: 'Publish this review on the tutor’s public profile?', tone: 'good', when: ['PENDING_MODERATION', 'SUBMITTED', 'HIDDEN'] },
      { label: 'Hide', result: 'HIDDEN', path: 'hide', confirm: 'Hide this review from the public?', tone: 'warn', when: ['PUBLISHED'] },
      { label: 'Reject', result: 'REJECTED', path: 'reject', confirm: 'Reject this review?', tone: 'bad', when: ['PENDING_MODERATION', 'SUBMITTED'] },
    ],
    limitations: 'The review endpoints take no note, so a moderation reason cannot be recorded yet.',
  },
  leave: {
    id: 'leave',
    title: 'Leave',
    noun: 'leave request',
    path: '/admin/tutors/leave-requests',
    listKey: 'leaveRequests',
    idOf: (i) => str(i.id),
    actionBase: '/admin/tutors/leave-requests',
    statuses: ['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'],
    statusKey: 'leaveStatus',
    actions: [
      { label: 'Approve', result: 'APPROVED', path: 'approve', noteKey: 'reviewNotes', confirm: 'Approve this leave?', tone: 'good', when: ['PENDING'] },
      { label: 'Reject', result: 'REJECTED', path: 'reject', noteKey: 'reviewNotes', confirm: 'Reject this leave?', tone: 'bad', when: ['PENDING'] },
    ],
  },
  moderation: {
    id: 'moderation',
    title: 'Message reports',
    noun: 'reported conversation',
    path: '/admin/tutor-communication/reports',
    listKey: 'reports',
    idOf: (i) => str(i.id),
    actionBase: '/admin/tutor-communication/reports',
    statuses: [],
    statusKey: 'moderationStatus',
    actions: [
      { label: 'Resolve', result: 'RESOLVED', path: 'resolve', noteKey: 'resolutionNotes', confirm: 'Mark this report as resolved?', tone: 'good', when: ['OPEN', 'UNDER_REVIEW'] },
      {
        label: 'Restrict conversation',
        path: 'restrict',
        url: (item) => `/admin/tutor-communication/conversations/${str(item.conversationId)}/restrict`,
        confirm: 'Block further messages in this conversation? Both people will no longer be able to write in it.',
        tone: 'bad',
        when: ['OPEN', 'UNDER_REVIEW'],
      },
    ],
    limitations: 'The report list cannot be filtered by status yet, and restricting a conversation records no reason.',
  },
};

export const QUEUE_TABS = ['services', 'publications', 'reviews', 'leave', 'moderation'] as const;

/** The actions that apply to an item in its current status. */
export const actionsForItem = (cfg: QueueConfig, status: string): QueueAction[] =>
  cfg.actions.filter((a) => !a.when || a.when.includes(status));

export const queueListPath = (cfg: QueueConfig, status: string) =>
  status && cfg.statuses.length ? `${cfg.path}?status=${encodeURIComponent(status)}` : cfg.path;

/** The body of a decision. Reviews take none; others take the note under the key the API reads. */
export function actionBody(action: QueueAction, note: string): string | undefined {
  const text = note.trim();
  if (!action.noteKey) return undefined;
  return JSON.stringify(text ? { [action.noteKey]: text } : {});
}

// ---- The tab strip --------------------------------------------------------------------------------------------

export const ADMIN_TABS = ['users', 'verification', 'services', 'publications', 'reviews', 'leave', 'moderation'] as const;
export type AdminTab = (typeof ADMIN_TABS)[number];
export const parseTab = (value: string | null): AdminTab =>
  (ADMIN_TABS as readonly string[]).includes(value ?? '') ? (value as AdminTab) : 'users';
