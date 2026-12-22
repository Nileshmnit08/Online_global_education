/**
 * EDU-TUTOR-DASHBOARD-OPTIMIZATION-001: the pieces of the tutor dashboard that are not React.
 * Kept here so they can be tested without a browser.
 */
import type { ClassItem } from '@/lib/classes';

export const CARD_IDS = ['courses', 'students', 'performance', 'enrolments', 'activity', 'notifications', 'calendar'] as const;
export type CardId = (typeof CARD_IDS)[number];

/** Every detail card starts collapsed; nothing is requested until one is opened. */
export const DEFAULT_OPEN: Record<CardId, boolean> = {
  courses: false, students: false, performance: false, enrolments: false, activity: false, notifications: false, calendar: false,
};

const storageKey = (userId: string) => `tutor-dashboard:cards:${userId}`;

/**
 * The remembered open/closed state, per signed-in user (a shared computer never shows one tutor's layout to another).
 * Anything unreadable, unknown or of the wrong type falls back to the default: storage is a convenience, not a source of truth.
 */
export function readCardPrefs(userId: string | undefined, storage: Pick<Storage, 'getItem'> | null): Record<CardId, boolean> {
  const base = { ...DEFAULT_OPEN };
  if (!userId || !storage) return base;
  try {
    const raw = JSON.parse(storage.getItem(storageKey(userId)) ?? '{}') as unknown;
    if (raw && typeof raw === 'object') {
      for (const id of CARD_IDS) {
        const v = (raw as Record<string, unknown>)[id];
        if (typeof v === 'boolean') base[id] = v;
      }
    }
  } catch { /* corrupt value: start from the defaults */ }
  return base;
}

export function writeCardPrefs(userId: string | undefined, storage: Pick<Storage, 'setItem'> | null, prefs: Record<CardId, boolean>) {
  if (!userId || !storage) return;
  try { storage.setItem(storageKey(userId), JSON.stringify(prefs)); } catch { /* private mode or full: the preference is simply not kept */ }
}

export const WEEK_MS = 7 * 86_400_000;

/** Classes that start from now until seven days ahead (a class already under way counts). */
export function thisWeek(items: ClassItem[], now: number): ClassItem[] {
  return items
    .filter((c) => c.status === 'SCHEDULED' && Date.parse(c.endAt) > now && Date.parse(c.startAt) <= now + WEEK_MS)
    .sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt));
}

export interface TodoInput {
  pendingEvaluations: number | null; classesToReview: number | null; classesToday: number | null; unread: number | null;
}
export interface TodoItem { key: string; label: string; count: number; href: string }

/** Actionable items only: a count that is zero or unknown is left out rather than shown as "0". */
export function todoItems(i: TodoInput): TodoItem[] {
  const out: TodoItem[] = [];
  if (i.pendingEvaluations) out.push({ key: 'evaluations', label: 'Assignments waiting for evaluation', count: i.pendingEvaluations, href: '/tutor/assignments' });
  if (i.classesToReview) out.push({ key: 'review', label: 'Completed classes to confirm', count: i.classesToReview, href: '/tutor/classes?tab=review' });
  if (i.classesToday) out.push({ key: 'today', label: 'Classes today', count: i.classesToday, href: '/tutor/classes' });
  if (i.unread) out.push({ key: 'unread', label: 'Unread notifications', count: i.unread, href: '/tutor/notifications' });
  return out;
}

/** A figure for a card: loading and failure are never shown as zero. */
export const figureText = (state: { loading: boolean; failed: boolean }, value: number | null | undefined) =>
  state.failed ? '—' : state.loading || value === null || value === undefined ? '…' : String(value);

// --- Communication centre -------------------------------------------------------------------------------------

export const COMMS_BASE = '/tutors/me/communications';
export const COMMS_TEMPLATES = `${COMMS_BASE}/templates`;
export const COMMS_RECIPIENTS = `${COMMS_BASE}/recipients`;
export const COMMS_HISTORY = `${COMMS_BASE}/history`;
export const COMMS_SEND = `${COMMS_BASE}/send`;
export const commsRecipientsPath = (q: string, page: number) => {
  const p = new URLSearchParams({ page: String(page), pageSize: '10' });
  if (q.trim()) p.set('q', q.trim());
  return `${COMMS_RECIPIENTS}?${p.toString()}`;
};
export const commsExamsPath = (studentId: string) => `${COMMS_BASE}/published-results?studentId=${encodeURIComponent(studentId)}`;
export const commsHistoryPath = (page: number) => `${COMMS_HISTORY}?page=${page}&pageSize=10`;

export type CommsType = 'FEE_REMINDER' | 'ASSESSMENT_REPORT' | 'CUSTOM';
export const COMMS_LABEL: Record<CommsType, string> = { FEE_REMINDER: 'Fee reminder', ASSESSMENT_REPORT: 'Assessment report', CUSTOM: 'Custom notification' };
export type DeliveryStatus = 'DELIVERED' | 'ALREADY_SENT' | 'SUPPRESSED_BY_PREFERENCE' | 'SKIPPED_NO_ELIGIBLE_PARENT' | 'SKIPPED_NO_PUBLISHED_RESULT' | 'FAILED';
export const STATUS_LABEL: Record<DeliveryStatus, string> = {
  DELIVERED: 'Delivered to the parent’s inbox',
  ALREADY_SENT: 'Already sent earlier',
  SUPPRESSED_BY_PREFERENCE: 'Not shown: the parent turned this category off',
  SKIPPED_NO_ELIGIBLE_PARENT: 'Not sent: no parent with an active, consented link',
  SKIPPED_NO_PUBLISHED_RESULT: 'Not sent: no published result',
  FAILED: 'Failed',
};

export interface CommsTemplates {
  feeTemplates: { id: string; label: string; title: string; message: string }[];
  limits: { maxStudents: number; titleMax: number; messageMax: number; dailyLimit: number };
  fees: { amountsAvailable: boolean; reason: string };
  channels: { inApp: boolean; push: string; email: string };
}
export interface CommsRecipient { studentId: string; name: string | null; eligibleParents: number }
export interface CommsRecipientPage { items: CommsRecipient[]; total: number; page: number; pageSize: number }
export interface CommsExam { examinationId: string; title: string; publishedAt: string; marksObtained: number; totalMarks: number; percentage: number }
export interface CommsResult { studentId: string; guardianUserId: string | null; status: DeliveryStatus; failureReason: string | null }
export interface CommsSendResponse {
  requestId: string;
  summary: { recipients: number; delivered: number; alreadySent: number; suppressed: number; failed: number; skipped: number };
  results: CommsResult[];
}
export interface CommsHistoryItem {
  id: string; sentAt: string; category: CommsType; channel: string; studentId: string; studentName: string;
  guardianUserId: string | null; relatedReference: string | null; status: DeliveryStatus; failureReason: string | null;
}
export interface CommsHistoryPage { items: CommsHistoryItem[]; total: number; page: number; pageSize: number }

/** The text a fee reminder is previewed with: the same substitution the server makes. */
export const fillStudent = (text: string, name: string | null) => text.replace(/\{student\}/g, name ?? 'your child');

/** Mirrors the server's refusal so the tutor is told before sending. The server remains the authority. */
export const statesAmount = (text: string) => /[$€£₹]\s*\d|\d+\s*(usd|inr|eur|gbp|rs\b|rupees)/i.test(text);
