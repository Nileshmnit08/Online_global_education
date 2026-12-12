// Calculations behind the student analytics pages. Pure functions over records the API has already
// authorised for this student: nothing here is estimated, and a missing figure is `null`, never 0.
// Every rule is described in docs/frontend/EDU-WEB-006-methodology.md.

import { activeEnrolments, lessonProgress, type Assignment, type CourseEnrolment, type LearningCourse, type LearningEvent } from './student';

export const round1 = (n: number) => Math.round(n * 10) / 10;
/** numerator / denominator as a percentage; null when there is nothing to divide by. */
export const ratio = (n: number, d: number): number | null => (d > 0 ? round1((n / d) * 100) : null);
export const mean = (values: number[]): number | null => (values.length ? round1(values.reduce((s, v) => s + v, 0) / values.length) : null);

// ---------------------------------------------------------------- filters

export type RangeKey = 'all' | '30' | '90' | 'custom';
export interface Filters { range: RangeKey; from: string; to: string; courseId: string; subject: string }
export const NO_FILTERS: Filters = { range: 'all', from: '', to: '', courseId: '', subject: '' };

export interface Period { from: Date | null; to: Date | null; error: string | null }

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const endOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);
/** A yyyy-mm-dd value from a date input, read as a day in the browser's own time zone. */
function parseDay(value: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return d.getMonth() === Number(m[2]) - 1 ? d : null; // rejects 2026-02-31
}

/**
 * The reporting window. Days are the browser's local days throughout, and the pages say so.
 * No academic year is assumed: the API offers students no academic calendar to take one from.
 */
export function resolvePeriod(f: Filters, now = new Date()): Period {
  if (f.range === 'all') return { from: null, to: null, error: null };
  if (f.range === '30' || f.range === '90') {
    const days = Number(f.range);
    return { from: startOfDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - (days - 1))), to: endOfDay(now), error: null };
  }
  const from = f.from ? parseDay(f.from) : null;
  const to = f.to ? parseDay(f.to) : null;
  if ((f.from && !from) || (f.to && !to)) return { from: null, to: null, error: 'Enter valid dates.' };
  if (from && to && from > to) return { from: null, to: null, error: 'The start date is after the end date.' };
  if (!from && !to) return { from: null, to: null, error: 'Choose a start or an end date.' };
  return { from: from ? startOfDay(from) : null, to: to ? endOfDay(to) : null, error: null };
}

export const inPeriod = (iso: string | null | undefined, p: Period) => {
  if (!iso) return false;
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return false;
  return (!p.from || t >= p.from.getTime()) && (!p.to || t <= p.to.getTime());
};
const unbounded = (p: Period) => !p.from && !p.to;

export const periodLabel = (p: Period, f: Filters) => {
  if (f.range === 'all') return 'All recorded time';
  const fmt = (d: Date | null) => (d ? d.toLocaleDateString(undefined, { dateStyle: 'medium' }) : 'earliest');
  return `${fmt(p.from)} – ${p.to ? fmt(p.to) : 'today'}`;
};

export type SubjectOf = (courseId: string) => string | null | undefined;

export const courseMatches = (courseId: string | null | undefined, f: Filters, subjectOf: SubjectOf) => {
  if (f.courseId && courseId !== f.courseId) return false;
  if (f.subject && (!courseId || subjectOf(courseId) !== f.subject)) return false;
  return true;
};

// ---------------------------------------------------------------- courses

export interface CourseRow {
  courseId: string; name: string; total: number; completed: number; pending: number;
  percentage: number | null; status: string; lastAccessedAt: string | null;
}

export function courseRows(courses: LearningCourse[]): CourseRow[] {
  return courses.map((c) => {
    const completed = Math.min(c.completedLessons, c.totalRequiredLessons);
    return {
      courseId: c.courseId, name: c.courseName, total: c.totalRequiredLessons, completed,
      pending: c.totalRequiredLessons - completed,
      percentage: ratio(completed, c.totalRequiredLessons),
      status: c.courseStatus, lastAccessedAt: c.lastAccessedAt ?? null,
    };
  });
}

export interface CourseSummary {
  overall: { completed: number; total: number; percentage: number } | null;
  active: number; completedCourses: number; enrolled: number;
}

/**
 * Overall progress: completed required lessons over all required lessons (a long course counts for more).
 * Completed courses: distinct courses the enrolment or the progress record marks COMPLETED.
 */
export function courseSummary(courses: LearningCourse[], enrolments: CourseEnrolment[]): CourseSummary {
  const done = new Set<string>();
  for (const e of enrolments) if (e.status === 'COMPLETED') done.add(e.courseId);
  for (const c of courses) if (c.courseStatus === 'COMPLETED') done.add(c.courseId);
  return { overall: lessonProgress(courses), active: activeEnrolments(enrolments).length, completedCourses: done.size, enrolled: enrolments.length };
}

// ---------------------------------------------------------------- assignments

export const MARK_BANDS = [
  { label: 'Below 40%', min: 0, max: 40 },
  { label: '40–59%', min: 40, max: 60 },
  { label: '60–79%', min: 60, max: 80 },
  { label: '80–100%', min: 80, max: Infinity },
] as const;

export interface AssignmentFact {
  id: string; courseId: string; title: string; dueAt: string;
  submitted: boolean; submittedAt: string | null; late: boolean; overdue: boolean;
  evaluated: boolean; percentage: number | null;
}

/** The newest released evaluation, as a percentage. Marks that were never released, or never given, stay null. */
export function releasedPercentage(a: Assignment): number | null {
  const released = (a.latestSubmission?.evaluations ?? []).filter((e) => e.publishedAt);
  if (!released.length) return null;
  const e = released.reduce((x, y) => ((y.publishedAt ?? '') > (x.publishedAt ?? '') ? y : x));
  if (typeof e.percentage === 'number') return e.percentage;
  if (typeof e.marksObtained === 'number' && typeof e.maximumMarks === 'number' && e.maximumMarks > 0) return (e.marksObtained / e.maximumMarks) * 100;
  return null;
}

/** One fact per assignment, so a resubmitted assignment is counted once, by its latest submission. */
export function assignmentFact(a: Assignment, now: Date): AssignmentFact {
  const s = a.latestSubmission;
  const submitted = !!s?.submittedAt; // a draft has no submission time and is not a submission
  const evaluatedAt = (s?.evaluations ?? []).some((e) => e.publishedAt);
  return {
    id: a.id, courseId: a.courseId, title: a.title, dueAt: a.dueAt, submitted,
    submittedAt: s?.submittedAt ?? null, late: submitted && !!s?.isLate,
    overdue: !submitted && new Date(a.dueAt) < now,
    evaluated: evaluatedAt, percentage: releasedPercentage(a),
  };
}

export interface AssignmentStats {
  total: number; submitted: number; pending: number; evaluated: number; overdue: number;
  averagePercentage: number | null; onTime: number; late: number;
  distribution: { label: string; count: number }[]; trend: { month: string; count: number }[];
}

export const monthKey = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

/**
 * Assignments belong to the reporting period by their due date; the submission trend counts
 * submissions by the day they were handed in. Course and subject filters apply to both.
 */
export function assignmentStats(list: Assignment[], f: Filters, p: Period, subjectOf: SubjectOf, now = new Date()): AssignmentStats {
  const scoped = list.filter((a) => courseMatches(a.courseId, f, subjectOf));
  const facts = scoped.filter((a) => unbounded(p) || inPeriod(a.dueAt, p)).map((a) => assignmentFact(a, now));
  const submitted = facts.filter((x) => x.submitted);
  const marks = facts.flatMap((x) => (x.percentage === null ? [] : [x.percentage]));
  const trend = new Map<string, number>();
  for (const a of scoped) {
    const at = a.latestSubmission?.submittedAt;
    if (at && (unbounded(p) || inPeriod(at, p))) trend.set(monthKey(at), (trend.get(monthKey(at)) ?? 0) + 1);
  }
  return {
    total: facts.length, submitted: submitted.length, pending: facts.length - submitted.length,
    evaluated: facts.filter((x) => x.evaluated).length, overdue: facts.filter((x) => x.overdue).length,
    averagePercentage: mean(marks),
    onTime: submitted.filter((x) => !x.late).length, late: submitted.filter((x) => x.late).length,
    distribution: MARK_BANDS.map((b) => ({ label: b.label, count: marks.filter((m) => m >= b.min && m < b.max).length })),
    trend: [...trend.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([month, count]) => ({ month, count })),
  };
}

// ---------------------------------------------------------------- subjects

export interface SubjectRow {
  subject: string; courses: number; lessonsCompleted: number; lessonsTotal: number; progress: number | null;
  assignmentAverage: number | null; assignmentsMarked: number;
}

/**
 * Lesson progress and released assignment marks per subject, kept as separate figures.
 * They are never merged into one subject score: lessons and marks are different measures and the
 * platform holds no assessment weights to combine them. Exam scores carry no subject on the API.
 */
export function subjectRows(courses: LearningCourse[], assignments: Assignment[], subjectOf: SubjectOf, f: Filters, p: Period): SubjectRow[] {
  const bySubject = new Map<string, { courses: LearningCourse[]; marks: number[] }>();
  for (const c of courses) {
    const s = subjectOf(c.courseId);
    if (!s || !courseMatches(c.courseId, f, subjectOf)) continue;
    bySubject.set(s, bySubject.get(s) ?? { courses: [], marks: [] });
    bySubject.get(s)!.courses.push(c);
  }
  for (const a of assignments) {
    const s = subjectOf(a.courseId);
    const row = s ? bySubject.get(s) : undefined;
    if (!row || (!unbounded(p) && !inPeriod(a.dueAt, p))) continue;
    const m = releasedPercentage(a);
    if (m !== null) row.marks.push(m);
  }
  return [...bySubject.entries()]
    .map(([subject, { courses: cs, marks }]) => {
      const lp = lessonProgress(cs);
      return {
        subject, courses: cs.length, lessonsCompleted: lp?.completed ?? 0, lessonsTotal: lp?.total ?? 0,
        progress: lp ? ratio(lp.completed, lp.total) : null,
        assignmentAverage: mean(marks), assignmentsMarked: marks.length,
      };
    })
    .sort((a, b) => a.subject.localeCompare(b.subject));
}

// ---------------------------------------------------------------- learning activity

export interface ActivityDay { date: string; lessonsCompleted: number; assignmentsSubmitted: number }
export const dayKey = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** The history endpoint returns at most this many of the newest events. */
export const HISTORY_LIMIT = 50;

export function activityByDay(events: LearningEvent[], assignments: Assignment[], f: Filters, p: Period, subjectOf: SubjectOf): ActivityDay[] {
  const days = new Map<string, ActivityDay>();
  const day = (iso: string) => {
    const k = dayKey(iso);
    if (!days.has(k)) days.set(k, { date: k, lessonsCompleted: 0, assignmentsSubmitted: 0 });
    return days.get(k)!;
  };
  // Lesson completions are counted once per lesson event id by the API; the same event never repeats.
  for (const e of events) {
    if (e.eventType !== 'LESSON_COMPLETED' || !courseMatches(e.courseId, f, subjectOf) || !(unbounded(p) || inPeriod(e.occurredAt, p))) continue;
    day(e.occurredAt).lessonsCompleted += 1;
  }
  for (const a of assignments) {
    const at = a.latestSubmission?.submittedAt;
    if (!at || !courseMatches(a.courseId, f, subjectOf) || !(unbounded(p) || inPeriod(at, p))) continue;
    day(at).assignmentsSubmitted += 1;
  }
  return [...days.values()].sort((a, b) => a.date.localeCompare(b.date));
}

export const activeDays = (days: ActivityDay[]) => days.length;

// ---------------------------------------------------------------- insights

export interface Insight { id: string; tone: 'good' | 'attention' | 'info'; text: string; basis: string }

const MIN_MARKED = 2; // released marks needed in a subject before it is compared
const GAP = 10; // percentage points

/** Rule-based and explainable: every insight names the figures it rests on. Nothing is predicted. */
export function insights(input: { courses: CourseRow[]; assignments: AssignmentStats; subjects: SubjectRow[] }): Insight[] {
  const out: Insight[] = [];
  const open = input.courses.filter((c) => c.total > 0 && c.pending > 0).sort((a, b) => (a.percentage ?? 0) - (b.percentage ?? 0));
  if (open[0]) {
    out.push({
      id: 'lessons', tone: 'info',
      text: `${open[0].name} has ${open[0].pending} required ${open[0].pending === 1 ? 'lesson' : 'lessons'} left.`,
      basis: `${open[0].completed} of ${open[0].total} required lessons are recorded as completed.`,
    });
  }
  if (input.assignments.overdue > 0) {
    out.push({
      id: 'overdue', tone: 'attention',
      text: `${input.assignments.overdue} ${input.assignments.overdue === 1 ? 'assignment is' : 'assignments are'} overdue.`,
      basis: 'Overdue means no submission has been handed in and the due date has passed.',
    });
  }
  const marked = input.subjects.filter((s) => s.assignmentAverage !== null && s.assignmentsMarked >= MIN_MARKED);
  if (marked.length >= 2) {
    const sorted = [...marked].sort((a, b) => (b.assignmentAverage ?? 0) - (a.assignmentAverage ?? 0));
    const best = sorted[0]; const worst = sorted[sorted.length - 1];
    if ((best.assignmentAverage ?? 0) - (worst.assignmentAverage ?? 0) >= GAP) {
      out.push({
        id: 'subjects', tone: 'attention',
        text: `Your released assignment marks in ${worst.subject} are lower than in ${best.subject}.`,
        basis: `${worst.subject}: ${worst.assignmentAverage}% over ${worst.assignmentsMarked} marked assignments. ${best.subject}: ${best.assignmentAverage}% over ${best.assignmentsMarked}. Shown only with at least ${MIN_MARKED} marked assignments in each subject and a gap of ${GAP} points or more.`,
      });
    }
  }
  const strong = marked.filter((s) => (s.assignmentAverage ?? 0) >= 80);
  if (strong.length) {
    out.push({
      id: 'strong', tone: 'good',
      text: `Strong released assignment marks in ${strong.map((s) => s.subject).join(', ')}.`,
      basis: `Average of 80% or more across at least ${MIN_MARKED} marked assignments.`,
    });
  }
  return out;
}
