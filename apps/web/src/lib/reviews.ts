// Pure rules for the tutor's reviews and teaching-performance pages (EDU-WEB-013). The platform gives a tutor their
// PUBLISHED reviews (no student, no course, no moderation state), a reputation snapshot, and responses. It has no
// class sessions or attendance, so those figures are unavailable. Every number here is computed from records the
// API returned; a value with no data behind it is null and the screens say so, never zero.
import { wallClock } from '@/lib/schedule';
import { isSubmitted, publishedEvaluation } from '@/lib/students';
import type { SubmissionRow } from '@/lib/tutor';

export interface ReviewDimension { id?: string; dimensionCode: string; ratingValue: number }
export interface ReviewResponse { id?: string; responseText: string; responseStatus: 'PUBLISHED' | 'HIDDEN' | 'REMOVED'; submittedAt?: string; publishedAt: string | null; updatedAt?: string }
export interface TutorReview {
  id: string; tutorId: string; overallRating: number; reviewTitle: string | null; reviewText: string | null; reviewLanguage: string;
  anonymousPublicDisplay: boolean; publishedAt: string | null; dimensions: ReviewDimension[]; response: ReviewResponse | null;
}
export interface Reputation {
  averageRating: number | null; totalPublishedReviews: number; ratingDistribution: Record<string, number>;
  dimensionSummary: Record<string, { average: number; count: number }>; calculatedAt: string;
}

export const STARS = [5, 4, 3, 2, 1] as const;
export const RESPONSE_MAX = 2000;
export const PAGE_SIZE = 10;
const round2 = (n: number) => Math.round(n * 100) / 100;
const ms = (iso: string | null | undefined) => (iso ? Date.parse(iso) : 0);

export const dimensionLabel = (code: string) => code.replace(/_/g, ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase());
export const hasResponse = (r: TutorReview) => !!r.response && r.response.responseStatus === 'PUBLISHED';

// ------------------------------------------------------------------ aggregation

/** Mean of published ratings, or null when there are none. Missing ratings are never counted as zero. */
export function averageRating(reviews: TutorReview[]): number | null {
  const rated = reviews.filter((r) => Number.isInteger(r.overallRating) && r.overallRating >= 1 && r.overallRating <= 5);
  return rated.length ? round2(rated.reduce((s, r) => s + r.overallRating, 0) / rated.length) : null;
}
export interface DistributionRow { stars: number; count: number; percent: number | null }
export function distribution(reviews: TutorReview[]): DistributionRow[] {
  const total = reviews.length;
  return STARS.map((stars) => {
    const count = reviews.filter((r) => r.overallRating === stars).length;
    return { stars, count, percent: total ? round2((count / total) * 100) : null };
  });
}
export function distributionFromSnapshot(rep: Reputation): DistributionRow[] {
  const total = rep.totalPublishedReviews;
  return STARS.map((stars) => {
    const count = rep.ratingDistribution[String(stars)] ?? 0;
    return { stars, count, percent: total ? round2((count / total) * 100) : null };
  });
}
export interface AspectRow { code: string; label: string; average: number; count: number }
export function aspects(reviews: TutorReview[]): AspectRow[] {
  const by = new Map<string, number[]>();
  for (const r of reviews) for (const d of r.dimensions ?? []) by.set(d.dimensionCode, [...(by.get(d.dimensionCode) ?? []), d.ratingValue]);
  return [...by].map(([code, v]) => ({ code, label: dimensionLabel(code), average: round2(v.reduce((a, b) => a + b, 0) / v.length), count: v.length })).sort((a, b) => a.label.localeCompare(b.label));
}
export interface RatingSummary { average: number | null; count: number; rows: DistributionRow[]; calculatedAt: string | null; mismatch: boolean }
/** The platform's reputation snapshot is the official figure; without one the published list is used. A disagreement is reported, not hidden. */
export function ratingSummary(reviews: TutorReview[], rep: Reputation | undefined): RatingSummary {
  if (rep) return { average: rep.averageRating, count: rep.totalPublishedReviews, rows: distributionFromSnapshot(rep), calculatedAt: rep.calculatedAt, mismatch: rep.totalPublishedReviews !== reviews.length };
  return { average: averageRating(reviews), count: reviews.length, rows: distribution(reviews), calculatedAt: null, mismatch: false };
}
export const writtenCount = (reviews: TutorReview[]) => reviews.filter((r) => (r.reviewText ?? '').trim() || (r.reviewTitle ?? '').trim()).length;

// ------------------------------------------------------------------ list: filter, sort, page

export type ReviewSort = 'NEWEST' | 'OLDEST' | 'HIGHEST' | 'LOWEST';
export interface ReviewFilter { rating: '' | '1' | '2' | '3' | '4' | '5'; from: string; to: string; response: '' | 'RESPONDED' | 'AWAITING'; sort: ReviewSort }
export const EMPTY_FILTER: ReviewFilter = { rating: '', from: '', to: '', response: '', sort: 'NEWEST' };

export function filterReviews(reviews: TutorReview[], f: ReviewFilter, tz: string): TutorReview[] {
  const day = (r: TutorReview) => (r.publishedAt ? wallClock(r.publishedAt, tz).date : '');
  const list = reviews.filter((r) => {
    if (f.rating && r.overallRating !== Number(f.rating)) return false;
    if (f.from && (!day(r) || day(r) < f.from)) return false;
    if (f.to && (!day(r) || day(r) > f.to)) return false;
    if (f.response === 'RESPONDED' && !hasResponse(r)) return false;
    if (f.response === 'AWAITING' && hasResponse(r)) return false;
    return true;
  });
  const byDate = (a: TutorReview, b: TutorReview) => ms(b.publishedAt) - ms(a.publishedAt) || a.id.localeCompare(b.id);
  return list.sort((a, b) => {
    if (f.sort === 'OLDEST') return -byDate(a, b);
    if (f.sort === 'HIGHEST') return b.overallRating - a.overallRating || byDate(a, b);
    if (f.sort === 'LOWEST') return a.overallRating - b.overallRating || byDate(a, b);
    return byDate(a, b);
  });
}
export const validRange = (from: string, to: string) => !from || !to || from <= to;

// ------------------------------------------------------------------ response form

/** The API caps a response at 2000 characters and accepts nothing else; a blank response is refused here as well. */
export function validateResponse(text: string): string {
  if (!text.trim()) return 'Write a response before sending it.';
  if (text.trim().length > RESPONSE_MAX) return `Use at most ${RESPONSE_MAX} characters.`;
  return '';
}

// ------------------------------------------------------------------ trends (calendar months in one stated time zone)

export interface MonthPoint { month: string; count: number; average: number | null }
const monthOf = (iso: string, tz: string) => wallClock(iso, tz).date.slice(0, 7);
function monthsBetween(first: string, last: string): string[] {
  const out: string[] = [];
  let [y, m] = first.split('-').map(Number);
  const [ly, lm] = last.split('-').map(Number);
  while (y < ly || (y === ly && m <= lm)) { out.push(`${y}-${String(m).padStart(2, '0')}`); m += 1; if (m > 12) { m = 1; y += 1; } }
  return out;
}
/** Review volume and average rating per month, published reviews only. Months with no review have count 0 and no average. */
export function monthlyReviews(reviews: TutorReview[], tz: string): MonthPoint[] {
  const dated = reviews.filter((r) => r.publishedAt);
  if (!dated.length) return [];
  const keys = dated.map((r) => monthOf(r.publishedAt!, tz)).sort();
  return monthsBetween(keys[0], keys[keys.length - 1]).map((month) => {
    const inMonth = dated.filter((r) => monthOf(r.publishedAt!, tz) === month);
    return { month, count: inMonth.length, average: inMonth.length ? round2(inMonth.reduce((s, r) => s + r.overallRating, 0) / inMonth.length) : null };
  });
}
/** A trend needs at least two different months that each hold a review; fewer says nothing about direction. */
export const MIN_TREND_MONTHS = 2;
export const FEW_REVIEWS = 3;
export const hasTrend = (points: MonthPoint[]) => points.filter((p) => p.count > 0).length >= MIN_TREND_MONTHS;
export const monthLabel = (m: string) => new Intl.DateTimeFormat(undefined, { month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${m}-01T12:00:00Z`));

// ------------------------------------------------------------------ evaluation quality (the tutor's own evaluations)

export interface EvaluationQuality {
  submitted: number; eligible: number; completed: number; pending: number; completionRate: number | null;
  turnaroundCount: number; medianHours: number | null; oldestPendingHours: number | null;
}
const evaluatedAt = (s: SubmissionRow['submission']) => { const e = publishedEvaluation(s); return e ? (e.evaluatedAt ?? e.publishedAt ?? null) : null; };
/**
 * Completion = submissions with a published evaluation / submissions awaiting or having an evaluation. Work returned
 * for revision is left out (it waits on the student). Turnaround = published-evaluation time minus submission time.
 */
export function evaluationQuality(rows: SubmissionRow[], now: number): EvaluationQuality {
  const submitted = rows.filter((r) => isSubmitted(r.submission));
  const eligible = submitted.filter((r) => r.submission.submissionStatus !== 'RETURNED_FOR_REVISION');
  const completed = eligible.filter((r) => publishedEvaluation(r.submission));
  const pending = eligible.filter((r) => !publishedEvaluation(r.submission));
  const hours = completed
    .map((r) => { const e = evaluatedAt(r.submission); return e && r.submission.submittedAt ? (Date.parse(e) - Date.parse(r.submission.submittedAt)) / 3600000 : null; })
    .filter((h): h is number => h !== null && h >= 0).sort((a, b) => a - b);
  const mid = Math.floor(hours.length / 2);
  const waits = pending.map((r) => (now - Date.parse(r.submission.submittedAt!)) / 3600000);
  return {
    submitted: submitted.length, eligible: eligible.length, completed: completed.length, pending: pending.length,
    completionRate: eligible.length ? round2((completed.length / eligible.length) * 100) : null,
    turnaroundCount: hours.length, medianHours: hours.length ? round2(hours.length % 2 ? hours[mid] : (hours[mid - 1] + hours[mid]) / 2) : null,
    oldestPendingHours: waits.length ? Math.max(...waits) : null,
  };
}
export const duration = (hours: number | null) => (hours === null ? 'Not available' : hours < 1 ? `${Math.round(hours * 60)} min` : hours < 48 ? `${Number(hours.toFixed(1))} h` : `${Number((hours / 24).toFixed(1))} days`);

export function monthlyEvaluations(rows: SubmissionRow[], tz: string): { month: string; count: number }[] {
  const times = rows.map((r) => evaluatedAt(r.submission)).filter((t): t is string => !!t);
  if (!times.length) return [];
  const keys = times.map((t) => monthOf(t, tz)).sort();
  return monthsBetween(keys[0], keys[keys.length - 1]).map((month) => ({ month, count: times.filter((t) => monthOf(t, tz) === month).length }));
}

export interface CourseActivity { courseId: string; assignments: number; submitted: number; completed: number; pending: number; medianHours: number | null; turnaroundCount: number }
export function courseActivity(courseId: string, assignmentCount: number, rows: SubmissionRow[], now: number): CourseActivity {
  const q = evaluationQuality(rows.filter((r) => r.assignment.courseId === courseId), now);
  return { courseId, assignments: assignmentCount, submitted: q.submitted, completed: q.completed, pending: q.pending, medianHours: q.medianHours, turnaroundCount: q.turnaroundCount };
}

// ------------------------------------------------------------------ insights (rules stated, evidence listed)

export interface Insight { id: string; text: string; basis: string; evidence: { text: string; href?: string }[] }
export const PERIOD_DAYS = 90;
export const PERIOD_MIN_REVIEWS = 3;
export const PERIOD_GAP = 0.3;
export const ASPECT_MIN = 3;
export const ASPECT_GAP = 0.5;

export function insights(reviews: TutorReview[], work: SubmissionRow[] | null, now: number, tz: string): Insight[] {
  const out: Insight[] = [];
  const link = (r: TutorReview) => `/tutor/reviews/${r.id}`;
  const when = (r: TutorReview) => (r.publishedAt ? wallClock(r.publishedAt, tz).date : 'undated');

  const awaiting = reviews.filter((r) => !hasResponse(r));
  if (awaiting.length) out.push({ id: 'RESPONSES', text: `${awaiting.length} published ${awaiting.length === 1 ? 'review has' : 'reviews have'} no response from you.`, basis: 'Counted from your published reviews that carry no published response.', evidence: awaiting.slice(0, 5).map((r) => ({ text: `${r.overallRating} ${r.overallRating === 1 ? 'star' : 'stars'}, ${when(r)}`, href: link(r) })) });

  const low = reviews.filter((r) => r.overallRating <= 2);
  if (low.length) out.push({ id: 'LOW', text: `${low.length} published ${low.length === 1 ? 'review is' : 'reviews are'} rated 1 or 2 stars. Reading what ${low.length === 1 ? 'it says' : 'they say'} may show something to work on.`, basis: 'Reviews with an overall rating of 1 or 2. This says nothing about how common the issue is.', evidence: low.slice(0, 5).map((r) => ({ text: `${r.overallRating} ${r.overallRating === 1 ? 'star' : 'stars'}, ${when(r)}${r.reviewTitle ? `: ${r.reviewTitle}` : ''}`, href: link(r) })) });

  const recent = reviews.filter((r) => r.publishedAt && now - ms(r.publishedAt) <= PERIOD_DAYS * 86400000 && ms(r.publishedAt) <= now);
  const before = reviews.filter((r) => r.publishedAt && now - ms(r.publishedAt) > PERIOD_DAYS * 86400000 && now - ms(r.publishedAt) <= 2 * PERIOD_DAYS * 86400000);
  if (recent.length >= PERIOD_MIN_REVIEWS && before.length >= PERIOD_MIN_REVIEWS) {
    const a = averageRating(recent)!; const b = averageRating(before)!;
    const diff = round2(a - b);
    const direction = Math.abs(diff) < PERIOD_GAP ? 'is similar to' : diff > 0 ? 'is higher than' : 'is lower than';
    out.push({ id: 'PERIOD', text: `The average of reviews published in the last ${PERIOD_DAYS} days (${a}) ${direction} the ${PERIOD_DAYS} days before (${b}).`, basis: `Needs ${PERIOD_MIN_REVIEWS} or more reviews in each period; a difference under ${PERIOD_GAP} is called similar.`, evidence: [{ text: `Last ${PERIOD_DAYS} days: ${a} from ${recent.length} reviews` }, { text: `Previous ${PERIOD_DAYS} days: ${b} from ${before.length} reviews` }] });
  }

  const rows = aspects(reviews).filter((x) => x.count >= ASPECT_MIN);
  if (rows.length >= 2) {
    const sorted = [...rows].sort((x, y) => x.average - y.average);
    const lo = sorted[0]; const hi = sorted[sorted.length - 1];
    if (hi.average - lo.average >= ASPECT_GAP) out.push({ id: 'ASPECT', text: `Students rate “${lo.label}” lower than “${hi.label}”.`, basis: `Compares average aspect ratings that have ${ASPECT_MIN} or more ratings; flagged when they differ by ${ASPECT_GAP} or more.`, evidence: [{ text: `${lo.label}: ${lo.average} from ${lo.count} ratings` }, { text: `${hi.label}: ${hi.average} from ${hi.count} ratings` }] });
  }

  if (work) {
    const q = evaluationQuality(work, now);
    if (q.pending > 0) out.push({ id: 'BACKLOG', text: `${q.pending} submitted ${q.pending === 1 ? 'assignment is' : 'assignments are'} waiting for your evaluation; the oldest has waited ${duration(q.oldestPendingHours)}.`, basis: 'Submissions on your assignments with no published evaluation. Work returned for revision is not counted.', evidence: [{ text: 'Open the evaluation queue', href: '/tutor/assignments/pending' }] });
  }
  return out;
}


