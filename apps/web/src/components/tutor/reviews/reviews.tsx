'use client';

import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { Button, Card, EmptyState, ErrorState, LoadingState, Unavailable, cx } from '@/components/ui';
import { field, Labelled } from '@/components/tutor/course/shared';
import { Stars, RatingDistributionChart, AspectChart } from '@/components/tutor/reviews/charts';
import { useRespond, useReviews } from '@/hooks/reviews';
import {
  aspects, dimensionLabel, EMPTY_FILTER, filterReviews, hasResponse, PAGE_SIZE, ratingSummary, RESPONSE_MAX, validateResponse, validRange,
  type RatingSummary, type ReviewFilter, type ReviewSort, type TutorReview,
} from '@/lib/reviews';
import { wallClock } from '@/lib/schedule';

const TABS: [string, string][] = [['/tutor/reviews', 'Reviews'], ['/tutor/performance', 'Performance'], ['/tutor/performance/courses', 'Courses'], ['/tutor/performance/trends', 'Trends']];

export function ReviewTabs({ path }: { path: string }) {
  return (
    <nav aria-label="Reviews and performance sections" className="-mx-1 flex gap-1 overflow-x-auto px-1">
      {TABS.map(([href, label]) => {
        const active = href === '/tutor/reviews' ? path.startsWith('/tutor/reviews') : href === '/tutor/performance' ? path === href : path.startsWith(href);
        return <Link key={href} href={href} aria-current={active ? 'page' : undefined} className={cx('flex min-h-11 shrink-0 items-center rounded-lg px-3 text-sm font-semibold', active ? 'bg-(--accent) text-white' : 'text-slate-700 hover:bg-slate-100')}>{label}</Link>;
      })}
    </nav>
  );
}

export function ReviewsFrame({ title, path, children }: { title: string; path: string; children: ReactNode }) {
  return <div className="space-y-4"><h1 className="text-xl font-bold">{title}</h1><ReviewTabs path={path} />{children}</div>;
}

/** What every review page shows before data exists. The API refuses anyone without a tutor profile (404). */
export function GateStates({ loading, error, status, retry }: { loading: boolean; error: Error | null; status: number; retry: () => void }) {
  if (loading) return <LoadingState label="Loading reviews" />;
  if (status === 404) return <Unavailable title="No teaching profile yet">Reviews belong to a tutor profile, and this account does not have one.</Unavailable>;
  if (status === 403) return <div role="alert" className="rounded-2xl border border-slate-200 bg-white p-6 text-center"><h2 className="text-lg font-bold">You are not allowed to see this</h2><p className="mt-1 text-sm text-slate-600">{error?.message}</p></div>;
  return <ErrorState message={error?.message ?? 'We could not load your reviews.'} onRetry={retry} />;
}

export const when = (iso: string | null, tz: string) => (iso ? new Intl.DateTimeFormat(undefined, { timeZone: tz, dateStyle: 'medium' }).format(new Date(iso)) : 'Date not recorded');

export function TutorRatingCard({ summary, written }: { summary: RatingSummary; written?: number }) {
  return (
    <Card title="Overall rating">
      {summary.average === null || !summary.count ? (
        <EmptyState title="No published ratings yet">A rating appears once a student review has been published. A missing rating is never shown as 0.</EmptyState>
      ) : (
        <div className="flex flex-wrap items-center gap-4">
          <p className="text-4xl font-bold" aria-label={`Average rating ${summary.average} out of 5`}>{summary.average}<span className="text-lg font-normal text-slate-500"> / 5</span></p>
          <div><Stars value={Math.round(summary.average)} /><p className="text-sm text-slate-700">from {summary.count} published {summary.count === 1 ? 'review' : 'reviews'}{written !== undefined ? `, ${written} with written feedback` : ''}</p></div>
        </div>
      )}
      <p className="mt-3 text-xs text-slate-500">Only published reviews from students with a completed session count. Reviews awaiting moderation, rejected or hidden are not included and are not shown to tutors.{summary.calculatedAt ? ` Platform summary calculated ${new Date(summary.calculatedAt).toLocaleString()}.` : ''}</p>
      {summary.mismatch && <p role="status" className="mt-2 text-xs font-semibold text-amber-800">The platform’s summary and the list below disagree on the number of reviews; the summary may be out of date.</p>}
    </Card>
  );
}

export function PerformanceFilters({ f, set, children }: { f: ReviewFilter; set: (p: Partial<ReviewFilter>) => void; children?: ReactNode }) {
  const bad = !validRange(f.from, f.to);
  return (
    <form role="search" aria-label="Filter reviews" className="space-y-2" onSubmit={(e) => e.preventDefault()}>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Labelled id="rv-rating" label="Rating"><select id="rv-rating" className={field} value={f.rating} onChange={(e) => set({ rating: e.target.value as ReviewFilter['rating'] })}><option value="">All ratings</option>{[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} stars</option>)}</select></Labelled>
        <Labelled id="rv-from" label="Published from"><input id="rv-from" type="date" className={field} value={f.from} onChange={(e) => set({ from: e.target.value })} /></Labelled>
        <Labelled id="rv-to" label="Published to" error={bad ? 'The end date must be on or after the start date.' : ''}><input id="rv-to" type="date" className={field} value={f.to} onChange={(e) => set({ to: e.target.value })} /></Labelled>
        {children}
      </div>
    </form>
  );
}

export function TutorReviewCard({ r, tz }: { r: TutorReview; tz: string }) {
  const aspectList = r.dimensions ?? [];
  return (
    <li className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2"><Stars value={r.overallRating} /><span className="text-xs text-slate-600">{when(r.publishedAt, tz)}</span></div>
        <span className={cx('rounded px-2 py-0.5 text-xs font-semibold', hasResponse(r) ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-900')}>{hasResponse(r) ? 'You responded' : 'Awaiting your response'}</span>
      </div>
      {r.reviewTitle && <h3 className="font-bold">{r.reviewTitle}</h3>}
      {r.reviewText ? <p className="whitespace-pre-wrap text-sm text-slate-800">{r.reviewText}</p> : <p className="text-sm text-slate-500">No written feedback, rating only.</p>}
      {aspectList.length > 0 && <ul className="flex flex-wrap gap-1 text-xs">{aspectList.map((d) => <li key={d.dimensionCode} className="rounded bg-slate-100 px-2 py-1">{dimensionLabel(d.dimensionCode)}: {d.ratingValue}/5</li>)}</ul>}
      <p className="text-xs text-slate-500">Student: name not shown to tutors · Course: not recorded on reviews · Status: Published</p>
      <Link href={`/tutor/reviews/${r.id}`} className="relative inline-flex min-h-11 items-center font-semibold text-(--accent) underline">{hasResponse(r) ? 'View review and response' : 'View and respond'}<span className="sr-only"> ({r.overallRating} stars, {when(r.publishedAt, tz)})</span></Link>
    </li>
  );
}

export function TutorReviewList() {
  const d = useReviews();
  const [f, setF] = useState<ReviewFilter>(EMPTY_FILTER);
  const [shown, setShown] = useState(PAGE_SIZE);
  const set = (p: Partial<ReviewFilter>) => { setF((x) => ({ ...x, ...p })); setShown(PAGE_SIZE); };
  if (!d.reviews) return <GateStates loading={d.loading} error={d.error} status={d.status} retry={d.retry} />;
  const summary = ratingSummary(d.reviews, d.reputation);
  const list = validRange(f.from, f.to) ? filterReviews(d.reviews, f, d.tz) : [];
  return (
    <div className="space-y-4">
      <TutorRatingCard summary={summary} />
      {d.repFailed && <p role="alert" className="text-sm font-semibold text-red-700">The platform’s rating summary could not be loaded, so figures come from the list below. {d.repFailed.message}</p>}
      <Card title="Student reviews">
        {!d.reviews.length ? (
          <EmptyState title="No published reviews yet">Students can review you after a completed session. Reviews appear here once they have been moderated and published; none are made up.</EmptyState>
        ) : (
          <div className="space-y-4">
            <PerformanceFilters f={f} set={set}>
              <Labelled id="rv-response" label="Your response"><select id="rv-response" className={field} value={f.response} onChange={(e) => set({ response: e.target.value as ReviewFilter['response'] })}><option value="">All reviews</option><option value="AWAITING">Awaiting your response</option><option value="RESPONDED">You responded</option></select></Labelled>
              <Labelled id="rv-sort" label="Sort by"><select id="rv-sort" className={field} value={f.sort} onChange={(e) => set({ sort: e.target.value as ReviewSort })}><option value="NEWEST">Newest first</option><option value="OLDEST">Oldest first</option><option value="HIGHEST">Highest rating</option><option value="LOWEST">Lowest rating</option></select></Labelled>
            </PerformanceFilters>
            <p className="text-xs text-slate-500" aria-live="polite">Showing {Math.min(shown, list.length)} of {list.length} matching reviews ({d.reviews.length} published in all).</p>
            {list.length ? (
              <>
                <ul className="space-y-3">{list.slice(0, shown).map((r) => <TutorReviewCard key={r.id} r={r} tz={d.tz} />)}</ul>
                {shown < list.length && <Button variant="outline" onClick={() => setShown(shown + PAGE_SIZE)}>Load more reviews</Button>}
              </>
            ) : <EmptyState title="No reviews match these filters" />}
            <p className="text-xs text-slate-500">Filters cover rating, publication date and your response. Course and moderation status are not filters because the platform records neither on a review you can see; only published reviews are visible to tutors. Dates are in {d.tz}.</p>
          </div>
        )}
      </Card>
      {d.reviews.length > 0 && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card><RatingDistributionChart rows={summary.rows} total={summary.count} average={summary.average} /></Card>
          {aspects(d.reviews).length > 0 && <Card><AspectChart rows={aspects(d.reviews)} /></Card>}
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ details and response

export function TutorResponseForm({ review }: { review: TutorReview }) {
  const existing = review.response;
  const respond = useRespond(review.id, !!existing);
  const [text, setText] = useState(existing?.responseText ?? '');
  const [shown, setShown] = useState(false);
  const [done, setDone] = useState('');
  if (existing && existing.responseStatus !== 'PUBLISHED') {
    return <Unavailable title="Your response is not editable">Your earlier response was {existing.responseStatus.toLowerCase()} by moderation, so it cannot be changed here.</Unavailable>;
  }
  const error = validateResponse(text);
  const submit = async () => {
    setShown(true); setDone('');
    if (error) return;
    try { await respond.mutateAsync(text.trim()); setDone(existing ? 'Response updated.' : 'Response published.'); setShown(false); } catch { /* shown below */ }
  };
  return (
    <form noValidate aria-label="Respond to this review" onSubmit={(e) => { e.preventDefault(); void submit(); }} className="space-y-3">
      <Labelled id="rv-text" label={existing ? 'Edit your response' : 'Your response'} error={shown ? error : ''} hint={`Public reply under the student’s review. ${text.length} / ${RESPONSE_MAX} characters.`}>
        <textarea id="rv-text" rows={5} className={`${field} py-2`} value={text} maxLength={RESPONSE_MAX + 500} onChange={(e) => { setText(e.target.value); setDone(''); }} />
      </Labelled>
      {existing && <p className="text-xs text-slate-500">Saving replaces your earlier response. The platform keeps no earlier version.</p>}
      {respond.isError && <p role="alert" className="text-sm font-semibold text-red-700">{respond.error.message}</p>}
      {done && <p role="status" className="rounded-lg border border-emerald-300 bg-emerald-50 p-2 text-sm font-semibold text-emerald-900">{done}</p>}
      <Button type="submit" variant="primary" busy={respond.isPending}>{respond.isPending ? 'Saving…' : existing ? 'Update response' : 'Publish response'}</Button>
    </form>
  );
}

export function TutorReviewDetails({ reviewId }: { reviewId: string }) {
  const d = useReviews();
  const back = <Link href="/tutor/reviews" className="text-sm font-semibold text-(--accent) underline">Back to reviews</Link>;
  if (!d.reviews) return <div className="space-y-3">{back}<GateStates loading={d.loading} error={d.error} status={d.status} retry={d.retry} /></div>;
  const r = d.reviews.find((x) => x.id === reviewId);
  if (!r) {
    return (
      <div className="space-y-3">{back}
        <div role="alert" className="rounded-2xl border border-slate-200 bg-white p-6 text-center">
          <h2 className="text-lg font-bold">Review not found</h2>
          <p className="mt-1 text-sm text-slate-600">It is not one of your published reviews. It may not be published, or it may belong to someone else; the platform does not say which.</p>
        </div>
      </div>
    );
  }
  return (
    <div className="space-y-4">
      {back}
      <Card title={r.reviewTitle ?? 'Student review'}>
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-3"><Stars value={r.overallRating} /><span className="text-sm">{r.overallRating} out of 5</span></div>
          {r.reviewText ? <p className="whitespace-pre-wrap text-sm">{r.reviewText}</p> : <p className="text-sm text-slate-500">No written feedback, rating only.</p>}
          {r.dimensions.length > 0 && <ul className="flex flex-wrap gap-1 text-xs">{r.dimensions.map((x) => <li key={x.dimensionCode} className="rounded bg-slate-100 px-2 py-1">{dimensionLabel(x.dimensionCode)}: {x.ratingValue}/5</li>)}</ul>}
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <div><dt className="text-xs text-slate-500">Published</dt><dd className="font-semibold">{r.publishedAt ? `${when(r.publishedAt, d.tz)} (${wallClock(r.publishedAt, d.tz).time}, ${d.tz})` : 'Date not recorded'}</dd></div>
            <div><dt className="text-xs text-slate-500">Status</dt><dd className="font-semibold">Published</dd></div>
            <div><dt className="text-xs text-slate-500">Course</dt><dd className="font-semibold">Not recorded on reviews</dd></div>
            <div><dt className="text-xs text-slate-500">Student</dt><dd className="font-semibold">Name not shown to tutors</dd></div>
          </dl>
          <p className="text-xs text-slate-500">You cannot change a student’s review or rating. Concerns about a review go through platform moderation.</p>
        </div>
      </Card>
      {r.response && (
        <Card title="Your response">
          <p className="whitespace-pre-wrap text-sm">{r.response.responseText}</p>
          <p className="mt-2 text-xs text-slate-500">Status: {r.response.responseStatus.toLowerCase()}{r.response.updatedAt ? ` · last saved ${new Date(r.response.updatedAt).toLocaleString()}` : ''}</p>
        </Card>
      )}
      <Card title={r.response ? 'Change your response' : 'Respond to this review'}><TutorResponseForm key={r.id} review={r} /></Card>
    </div>
  );
}
