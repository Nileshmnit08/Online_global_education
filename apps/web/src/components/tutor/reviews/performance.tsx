'use client';

import Link from 'next/link';
import { useState } from 'react';
import { BookOpen, CheckCircle2, ClipboardCheck, MessageSquare, Star, ThumbsUp, Users } from 'lucide-react';
import { Card, EmptyState, ErrorState, LoadingState, StatCard, Table, Unavailable } from '@/components/ui';
import { field, Labelled } from '@/components/tutor/course/shared';
import { PerformanceTrendChart, RatingDistributionChart, TeachingActivityChart } from '@/components/tutor/reviews/charts';
import { GateStates, TutorRatingCard } from '@/components/tutor/reviews/reviews';
import { usePerformance } from '@/hooks/reviews';
import {
  courseActivity, duration, evaluationQuality, FEW_REVIEWS, hasTrend, insights, MIN_TREND_MONTHS, monthlyEvaluations, monthlyReviews, ratingSummary,
  validRange, writtenCount, type Insight, type TutorReview,
} from '@/lib/reviews';
import { wallClock } from '@/lib/schedule';
import { useClassSummary } from '@/components/classes/dashboard';
import { figure } from '@/components/query';

const DASH = '—';

export function TeachingInsights({ items, waiting }: { items: Insight[]; waiting?: boolean }) {
  return (
    <Card title="Improvement insights">
      <p className="mb-3 text-xs text-slate-500">Plain rules applied to your own published reviews and evaluations. Each shows what it counted. They are prompts to look closer, not a verdict on your teaching, and nothing here reads or interprets review text.</p>
      {!items.length ? (
        <EmptyState title={waiting ? 'Insights are still loading' : 'Nothing stands out'}>{waiting ? 'Waiting for your evaluation records.' : 'None of the rules found anything to flag with the data available.'}</EmptyState>
      ) : (
        <ul className="space-y-3">
          {items.map((i) => (
            <li key={i.id} className="rounded-xl border border-slate-200 p-3">
              <p className="font-semibold">{i.text}</p>
              <p className="mt-1 text-xs text-slate-600">Basis: {i.basis}</p>
              {i.evidence.length > 0 && <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">{i.evidence.map((e, n) => <li key={n}>{e.href ? <Link href={e.href} className="font-semibold text-(--accent) underline">{e.text}</Link> : e.text}</li>)}</ul>}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/** Attendance is not recorded. Said plainly rather than charted. */
export function AttendanceTrendChart() {
  return <Unavailable title="Attendance trend is not available">The platform does not record who attended a class. Nothing is estimated in its place.</Unavailable>;
}

export function TutorPerformanceOverview() {
  const d = usePerformance();
  const classes = useClassSummary('tutor');
  if (!d.reviews) return <GateStates loading={d.loading} error={d.error} status={d.status} retry={d.retry} />;
  const summary = ratingSummary(d.reviews, d.reputation);
  const five = summary.rows.find((r) => r.stars === 5)?.count ?? 0;
  const written = writtenCount(d.reviews);
  const rows: TutorReview[] = d.reviews;
  const q = d.workRows ? evaluationQuality(d.workRows, Date.now()) : null;
  const list = insights(rows, d.workRows, Date.now(), d.tz);
  const means = [...d.courses.learnersByCourse.values()].flat();
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <StatCard label="Overall rating" icon={Star} value={summary.average === null ? DASH : `${summary.average} / 5`} note={summary.count ? `${summary.count} published ${summary.count === 1 ? 'review' : 'reviews'}` : 'No published ratings yet'} />
        <StatCard label="Total reviews" icon={MessageSquare} value={summary.count} note="Published only" />
        <StatCard label="Five-star reviews" icon={ThumbsUp} value={summary.count ? five : DASH} note={summary.count ? `${Math.round((five / summary.count) * 100)}% of published reviews` : 'No published ratings yet'} />
        <StatCard label="Average class attendance" icon={Users} value={DASH} note="Not available: no attendance records" />
        <StatCard label="Completed classes" icon={CheckCircle2} value={figure(classes, (c) => c.completed)} note="Classes you marked completed" />
        <StatCard label="Student feedback" icon={BookOpen} value={written} note={written ? 'Published reviews with written feedback' : 'No written feedback yet'} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <TutorRatingCard summary={summary} written={written} />
        <Card><RatingDistributionChart rows={summary.rows} total={summary.count} average={summary.average} /></Card>
      </div>
      <Card title="Evaluation quality">
        {d.work.failed ? <ErrorState message={d.work.failed} onRetry={d.work.retry} /> : d.work.loading ? <LoadingState label="Loading evaluations" /> : q && q.eligible ? (
          <div className="space-y-2">
            <div className="grid gap-3 sm:grid-cols-3">
              <StatCard label="Evaluations completed" icon={ClipboardCheck} value={q.completionRate === null ? DASH : `${q.completionRate}%`} note={`${q.completed} of ${q.eligible} submissions`} />
              <StatCard label="Median turnaround" icon={ClipboardCheck} value={duration(q.medianHours)} note={q.turnaroundCount ? `From ${q.turnaroundCount} evaluated submissions` : 'No evaluated submissions yet'} />
              <StatCard label="Waiting for evaluation" icon={ClipboardCheck} value={q.pending} note={q.oldestPendingHours === null ? 'Nothing waiting' : `Oldest waiting ${duration(q.oldestPendingHours)}`} />
            </div>
            <p className="text-xs text-slate-500">Counts submissions on your own assignments. Work returned for revision is left out because it waits on the student. Turnaround is submission time to published evaluation.{d.work.truncated ? ' Only your 30 newest assignments are counted.' : ''}</p>
          </div>
        ) : <EmptyState title="No submissions to evaluate yet">Evaluation completion and turnaround appear once students submit work on your assignments.</EmptyState>}
      </Card>
      <Card title="Engagement">
        {d.courses.failed ? <p role="alert" className="text-sm text-red-700">{d.courses.failed}</p> : d.courses.loading ? <LoadingState label="Loading courses" /> : (
          <p className="text-sm">{d.courses.rows.length ? `${d.courses.rows.length} ${d.courses.rows.length === 1 ? 'course' : 'courses'} linked to your profile with ${new Set(means).size} distinct ${new Set(means).size === 1 ? 'student' : 'students'}. ` : 'No courses are linked to your profile yet. '}Class participation and engagement scores are not available because attendance is not recorded.</p>
        )}
      </Card>
      <Card title="Feedback themes"><Unavailable title="Themes are not generated">The platform does not analyse review text, and none is inferred here. Read the reviews directly.</Unavailable></Card>
      <TeachingInsights items={list} waiting={d.work.loading} />
    </div>
  );
}

export function CoursePerformanceTable() {
  const d = usePerformance();
  if (d.courses.loading || d.loading) return <LoadingState label="Loading courses" />;
  if (d.courses.failed) return <ErrorState message={d.courses.failed} onRetry={d.courses.retry} />;
  if (!d.courses.rows.length) return <EmptyState title="No courses linked to your profile">Course performance covers courses listed in your declared expertise. You see only your own.</EmptyState>;
  const perCourse = d.courses.rows.map((c) => {
    const count = d.work.assignments.filter((a) => a.courseId === c.courseId).length;
    return { c, act: d.workRows ? courseActivity(c.courseId, count, d.workRows, Date.now()) : null };
  });
  return (
    <div className="space-y-3">
      <Table
        head={['Course', 'Students', 'Rating', 'Reviews', 'Classes', 'Attendance', 'Assignments', 'Submissions', 'Evaluated', 'Waiting', 'Median turnaround']}
        rows={perCourse.map(({ c, act }) => [
          <Link key="n" href={`/tutor/courses/${c.courseId}`} className="relative font-semibold text-(--accent) underline">{c.detail?.courseName ?? 'Course'}</Link>,
          c.learnerCount ?? DASH, DASH, DASH, DASH, DASH,
          act ? act.assignments : DASH, act ? act.submitted : DASH, act ? act.completed : DASH, act ? act.pending : DASH, act ? duration(act.medianHours) : DASH,
        ])}
      />
      <p className="text-xs text-slate-500">
        “—” means the platform has no data for that cell, not zero. Ratings and reviews are not tied to a course, so a course rating cannot be worked out. Classes are not broken down by course here, and attendance is not recorded. Assignment figures come from your own assignments. Only your courses are listed, and no one else’s are compared.
        {d.work.failed ? ` ${d.work.failed}` : ''}{d.work.truncated ? ' Only your 30 newest assignments are counted.' : ''}
      </p>
    </div>
  );
}

export function TutorTrends() {
  const d = usePerformance();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  if (!d.reviews) return <GateStates loading={d.loading} error={d.error} status={d.status} retry={d.retry} />;
  const ok = validRange(from, to);
  const inRange = ok ? d.reviews.filter((r) => { if (!r.publishedAt) return false; const day = wallClock(r.publishedAt, d.tz).date; return (!from || day >= from) && (!to || day <= to); }) : [];
  const points = monthlyReviews(inRange, d.tz);
  const enough = hasTrend(points);
  const evals = d.workRows ? monthlyEvaluations(d.workRows, d.tz) : [];
  const few = points.filter((p) => p.count > 0 && p.count < FEW_REVIEWS).length;
  return (
    <div className="space-y-4">
      <form role="search" aria-label="Filter trends" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" onSubmit={(e) => e.preventDefault()}>
        <Labelled id="tr-from" label="Published from"><input id="tr-from" type="date" className={field} value={from} onChange={(e) => setFrom(e.target.value)} /></Labelled>
        <Labelled id="tr-to" label="Published to" error={ok ? '' : 'The end date must be on or after the start date.'}><input id="tr-to" type="date" className={field} value={to} onChange={(e) => setTo(e.target.value)} /></Labelled>
      </form>
      <p className="text-xs text-slate-500">Months are calendar months in {d.tz}, by the date each review was published. Course and academic-year filters are not offered: reviews carry no course and the platform has no academic-year calendar.</p>
      {!d.reviews.length ? <EmptyState title="No published reviews yet">Trends need published reviews.</EmptyState> : !enough ? (
        <Unavailable title="Not enough data for a trend">A trend needs reviews published in at least {MIN_TREND_MONTHS} different months. {inRange.length ? `The ${inRange.length === 1 ? 'selected period has one review' : `${inRange.length} reviews fall in one month`}.` : 'No reviews fall in the selected period.'}</Unavailable>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card><PerformanceTrendChart title="Average rating by month" points={points} kind="rating" tz={d.tz} /></Card>
          <Card><PerformanceTrendChart title="Review volume by month" points={points} kind="volume" tz={d.tz} /></Card>
        </div>
      )}
      {enough && few > 0 && <p className="text-xs text-amber-800" role="status">{few} {few === 1 ? 'month has' : 'months have'} fewer than {FEW_REVIEWS} reviews; their averages move a lot with one review.</p>}
      <Card>
        {d.work.failed ? <ErrorState message={d.work.failed} onRetry={d.work.retry} /> : d.work.loading ? <LoadingState label="Loading evaluations" /> : evals.length >= MIN_TREND_MONTHS ? <TeachingActivityChart title="Evaluations published by month" points={evals} tz={d.tz} /> : <Unavailable title="Not enough evaluation history">Evaluations published in {MIN_TREND_MONTHS} or more months are needed to draw a trend.</Unavailable>}
      </Card>
      <div className="grid gap-4 lg:grid-cols-2">
        <AttendanceTrendChart />
        <Unavailable title="Class and course-wise rating trends are not available">Classes are not charted over time yet, and reviews are not linked to courses.</Unavailable>
      </div>
    </div>
  );
}
