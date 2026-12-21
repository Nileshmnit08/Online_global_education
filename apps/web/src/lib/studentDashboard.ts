// EDU-STUDENT-DASHBOARD-UI-001: the rules behind the redesigned student dashboard. Pure functions over the records the
// existing student endpoints return; nothing here invents a figure.
import { BookOpen, Calculator, FlaskConical, Globe2, Laptop, Palette, type LucideIcon } from 'lucide-react';
import { ClipboardCheck, GraduationCap, MessageSquare, PlayCircle, Star } from 'lucide-react';
import {
  type Assignment, assignmentStatus, type Examination, examStatus, type LearningCourse, pendingAssignments, type Tone, upcomingExams,
} from './student';

/** The icon for a subject, by its name. Unknown subjects get the book. */
export function subjectIcon(subject: string): LucideIcon {
  const s = subject.toLowerCase();
  if (/math|algebra|geometry|arithmetic|calcul/.test(s)) return Calculator;
  if (/scien|physic|chem|biolog/.test(s)) return FlaskConical;
  if (/comput|coding|program|\bit\b|ict/.test(s)) return Laptop;
  if (/histor|geograph|social|civic|econom/.test(s)) return Globe2;
  if (/art|music|draw/.test(s)) return Palette;
  return BookOpen;
}

export interface SubjectRow { subject: string; completed: number; total: number; percentage: number; courseIds: string[] }

/** Lesson counts added up per subject, with the courses behind each. Courses without a subject or required lessons are left out. */
export function subjectRows(courses: LearningCourse[], subjectOf: (courseId: string) => string | null | undefined): SubjectRow[] {
  const by = new Map<string, SubjectRow>();
  for (const c of courses) {
    const subject = subjectOf(c.courseId);
    if (!subject || !c.totalRequiredLessons) continue;
    const row = by.get(subject) ?? { subject, completed: 0, total: 0, percentage: 0, courseIds: [] };
    row.completed += Math.min(c.completedLessons, c.totalRequiredLessons);
    row.total += c.totalRequiredLessons;
    row.courseIds.push(c.courseId);
    by.set(subject, row);
  }
  return [...by.values()].map((r) => ({ ...r, percentage: Math.round((r.completed / r.total) * 100) })).sort((a, b) => a.subject.localeCompare(b.subject));
}

/** One subject opens its course when it has just one; otherwise the course list. */
export const subjectHref = (row: SubjectRow) => (row.courseIds.length === 1 ? `/student/courses/${row.courseIds[0]}` : '/student/courses');

/** Whole calendar days from `now` to `iso` on the viewer's calendar (negative when past). */
export function daysUntil(iso: string, now = new Date()): number {
  const day = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  return Math.round((day(new Date(iso)) - day(now)) / 86_400_000);
}

export interface Urgency { label: string; urgent: boolean; overdue: boolean }

/** How soon something is due, in words. "Urgent" is due today, tomorrow or overdue: text always carries it, never colour alone. */
export function urgency(iso: string, now = new Date(), verb = 'Due'): Urgency {
  const d = daysUntil(iso, now);
  if (d < 0) return { label: verb === 'Due' ? 'Overdue' : 'Started', urgent: verb === 'Due', overdue: verb === 'Due' };
  if (d === 0) return { label: `${verb} today`, urgent: true, overdue: false };
  if (d === 1) return { label: `${verb} tomorrow`, urgent: true, overdue: false };
  return { label: `${verb} in ${d} days`, urgent: false, overdue: false };
}

export interface WorkItem {
  id: string;
  kind: 'Assignment' | 'Exam';
  title: string;
  courseId: string | null;
  /** The due date of an assignment, the start of an exam. */
  at: string;
  href: string;
  status: { label: string; tone: Tone };
  urgency: Urgency;
}

/** Pending assignments and upcoming examinations in one list, soonest first. Only what the existing list endpoints return. */
export function workItems(assignments: Assignment[], exams: Examination[], now = new Date()): WorkItem[] {
  const a: WorkItem[] = pendingAssignments(assignments).map((x) => ({
    id: `a-${x.id}`, kind: 'Assignment', title: x.title, courseId: x.courseId, at: x.dueAt, href: `/student/assignments/${x.id}`,
    status: assignmentStatus(x, now), urgency: urgency(x.dueAt, now),
  }));
  const e: WorkItem[] = upcomingExams(exams, now).map((x) => ({
    id: `e-${x.id}`, kind: 'Exam', title: x.title, courseId: x.courseId, at: x.startAt, href: `/student/examinations/${x.id}`,
    status: examStatus(x, now), urgency: urgency(x.startAt, now, 'Starts'),
  }));
  return [...a, ...e].sort((x, y) => x.at.localeCompare(y.at));
}

export interface AttendanceTotals { present: number; late: number; excused: number; absent: number; totalSessions: number; attendanceRate: number | null }

/**
 * The ring's percentage: the server's own rate over classes a tutor has marked (the attendance module's rule, not
 * recalculated here). Null when nothing is marked yet: there is nothing to take a percentage of.
 */
export const attendancePercent = (t: AttendanceTotals): number | null =>
  t.totalSessions === 0 || t.attendanceRate === null ? null : Math.min(100, Math.max(0, Math.round(t.attendanceRate)));

export const RING_RADIUS = 52;
export const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

/** Stroke dash for a ring `percent` full. */
export const ringDash = (percent: number) => `${((percent / 100) * RING_LENGTH).toFixed(2)} ${RING_LENGTH.toFixed(2)}`;

/** The icon and meaning of a recent-activity entry, from the id prefix `recentActivity` gives it. */
export function activityIcon(id: string): LucideIcon {
  if (id.startsWith('submitted-')) return ClipboardCheck;
  if (id.startsWith('evaluated-')) return Star;
  if (id.startsWith('lesson-')) return PlayCircle;
  if (id.startsWith('enrolled-')) return GraduationCap;
  return MessageSquare;
}
