// Teaching services (EDU-WEB-026): shapes, labels and the checks on what the API returns.

export const SERVICE_TYPES = {
  ONE_TO_ONE: 'One-to-one', SMALL_GROUP: 'Small group', GROUP_SESSION: 'Group session', COURSE_BASED: 'Course based',
  DOUBT_SOLVING: 'Doubt solving', EXAM_PREPARATION: 'Exam preparation', WORKSHOP: 'Workshop', CONSULTATION: 'Consultation',
} as const;
export const FORMATS = { LIVE_ONLINE: 'Live online', RECORDED: 'Recorded', HYBRID: 'Hybrid', ASYNCHRONOUS: 'Self-paced' } as const;
export const PRICING = { PER_SESSION: 'per session', PER_STUDENT: 'per student', PACKAGE: 'per package', COURSE_FEE: 'course fee' } as const;
export const CURRENCIES = ['INR', 'USD', 'GBP', 'CAD', 'AUD', 'EUR', 'SGD', 'AED'] as const;

export interface TeachingService {
  id: string; serviceTitle: string; serviceDescription: string | null;
  serviceType: keyof typeof SERVICE_TYPES; teachingFormat: keyof typeof FORMATS;
  academicPathwayId: string; subjectId: string; courseId: string | null; educationLevelId: string | null;
  serviceStatus: string; publicationStatus: string;
  activePricing?: { pricingModel: keyof typeof PRICING; amountMinor: number; currencyCode: string } | null;
}
export interface Expertise { id: string; educationPathwayId: string; subjectId: string; courseId: string | null; educationLevelId: string | null }

/** A response of the wrong shape is a failure, not an empty list. */
export function listOf<T>(data: unknown, key: string): T[] {
  const list = (data as Record<string, unknown> | null | undefined)?.[key];
  if (!Array.isArray(list)) throw new Error('The server sent an unexpected response.');
  return list as T[];
}

export type ServiceState = 'Live' | 'Deactivated' | 'Waiting for approval' | 'Draft' | 'Rejected' | 'Suspended';

export function serviceState(s: Pick<TeachingService, 'serviceStatus' | 'publicationStatus'>): ServiceState {
  if (s.publicationStatus === 'SUSPENDED') return 'Suspended';
  if (s.publicationStatus === 'APPROVED') return s.serviceStatus === 'ACTIVE' ? 'Live' : 'Deactivated';
  if (s.publicationStatus === 'PENDING_APPROVAL') return 'Waiting for approval';
  return s.publicationStatus === 'REJECTED' ? 'Rejected' : 'Draft';
}

/** What the tutor may do next. The API checks every one of these again. */
export function serviceActions(s: Pick<TeachingService, 'serviceStatus' | 'publicationStatus'>) {
  const state = serviceState(s);
  const unpublished = state === 'Draft' || state === 'Rejected';
  return {
    edit: unpublished,
    price: state !== 'Suspended',
    submit: unpublished,
    archive: unpublished || state === 'Waiting for approval',
    deactivate: state === 'Live',
    activate: state === 'Deactivated',
  };
}

/** "500" or "499.50" to minor units; null for anything that is not a positive amount with at most two decimals. */
export function toMinor(text: string): number | null {
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(text.trim())) return null;
  const minor = Math.round(Number(text) * 100);
  return minor > 0 ? minor : null;
}

export const money = (minor: number, currency: string) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency }).format(minor / 100);

/** Average share of required lessons completed, from enrolment records. Null when there is nothing to average. */
export function averageProgress(records: { courseId: string; completedLessons: number; totalLessons: number }[], courseId?: string): number | null {
  const shares = records
    .filter((r) => (!courseId || r.courseId === courseId) && r.totalLessons > 0)
    .map((r) => r.completedLessons / r.totalLessons);
  return shares.length ? Math.round((shares.reduce((a, b) => a + b, 0) / shares.length) * 100) : null;
}
