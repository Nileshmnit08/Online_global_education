// A parent's view of their children's assignments. The API decides what each parent may see and what
// status each assignment has; this only filters and arranges the answer.
import type { Tone } from './student';

export type ParentAssignmentStatus = 'NOT_STARTED' | 'IN_PROGRESS' | 'OVERDUE' | 'REVISION_REQUIRED' | 'SUBMITTED' | 'UNDER_REVIEW' | 'GRADED';

export interface ParentAssignment {
  studentId: string;
  studentName: string;
  assignmentId: string;
  title: string;
  courseId: string;
  courseName: string;
  moduleTitle: string | null;
  lessonTitle: string | null;
  assignedAt: string;
  dueAt: string;
  status: ParentAssignmentStatus;
  isLate: boolean;
  submittedAt: string | null;
  grade: { marksObtained: number; maximumMarks: number; percentage: number; releasedAt: string } | null;
  feedback: string | null;
}

export interface ParentAssignmentDetail extends ParentAssignment {
  description: string | null;
  instructions: string | null;
  maximumMarks: number;
  allowLateSubmission: boolean;
  resources: { title: string }[];
  submittedFiles: { name: string }[];
}

export interface AssignmentCounts { total: number; pending: number; submitted: number; graded: number; overdue: number }

export interface ParentAssignments {
  children: { studentId: string; studentName: string; shared: boolean; summary: AssignmentCounts | null }[];
  courses: { courseId: string; courseName: string }[];
  items: ParentAssignment[];
}

export const STATUS: Record<ParentAssignmentStatus, { label: string; tone: Tone }> = {
  NOT_STARTED: { label: 'Not started', tone: 'neutral' },
  IN_PROGRESS: { label: 'In progress', tone: 'info' },
  OVERDUE: { label: 'Overdue', tone: 'bad' },
  REVISION_REQUIRED: { label: 'Revision required', tone: 'bad' },
  SUBMITTED: { label: 'Submitted', tone: 'good' },
  UNDER_REVIEW: { label: 'Under review', tone: 'good' },
  GRADED: { label: 'Graded', tone: 'good' },
};

export type Group = 'ALL' | 'PENDING' | 'SUBMITTED' | 'GRADED' | 'OVERDUE';

/** Same groups as the API: overdue work is still pending, and submitted is not yet graded. */
const IN_GROUP: Record<Group, (s: ParentAssignmentStatus) => boolean> = {
  ALL: () => true,
  PENDING: (s) => s === 'NOT_STARTED' || s === 'IN_PROGRESS' || s === 'OVERDUE' || s === 'REVISION_REQUIRED',
  SUBMITTED: (s) => s === 'SUBMITTED' || s === 'UNDER_REVIEW',
  GRADED: (s) => s === 'GRADED',
  OVERDUE: (s) => s === 'OVERDUE',
};

export const inGroup = (a: ParentAssignment, group: Group) => IN_GROUP[group](a.status);

export const countAssignments = (list: ParentAssignment[]): AssignmentCounts => ({
  total: list.length,
  pending: list.filter((a) => inGroup(a, 'PENDING')).length,
  submitted: list.filter((a) => inGroup(a, 'SUBMITTED')).length,
  graded: list.filter((a) => inGroup(a, 'GRADED')).length,
  overdue: list.filter((a) => inGroup(a, 'OVERDUE')).length,
});

export type DueFilter = 'ANY' | 'NEXT_7_DAYS' | 'PAST';

const WEEK = 7 * 24 * 60 * 60 * 1000;

export function selectParentAssignments(
  list: ParentAssignment[],
  { search, status, due }: { search: string; status: ParentAssignmentStatus | 'ANY'; due: DueFilter },
  now = new Date(),
) {
  const term = search.trim().toLowerCase();
  return list.filter((a) => {
    if (term && !`${a.title} ${a.courseName}`.toLowerCase().includes(term)) return false;
    if (status !== 'ANY' && a.status !== status) return false;
    const left = new Date(a.dueAt).getTime() - now.getTime();
    if (due === 'NEXT_7_DAYS') return left >= 0 && left <= WEEK;
    return due === 'PAST' ? left < 0 : true;
  });
}

export const gradeText = (a: ParentAssignment) =>
  a.grade ? `${a.grade.marksObtained}/${a.grade.maximumMarks} (${Math.round(a.grade.percentage)}%)` : null;

/** Work still to be done that is not yet past due, soonest first. */
export const upcomingDeadlines = (list: ParentAssignment[], now = new Date(), limit = 4) =>
  list
    .filter((a) => inGroup(a, 'PENDING') && new Date(a.dueAt) >= now)
    .sort((a, b) => a.dueAt.localeCompare(b.dueAt))
    .slice(0, limit);

export const recentlySubmitted = (list: ParentAssignment[], limit = 4) =>
  list
    .filter((a) => a.submittedAt)
    .sort((a, b) => b.submittedAt!.localeCompare(a.submittedAt!))
    .slice(0, limit);

export const recentlyGraded = (list: ParentAssignment[], limit = 4) =>
  list
    .filter((a) => a.grade)
    .sort((a, b) => b.grade!.releasedAt.localeCompare(a.grade!.releasedAt))
    .slice(0, limit);
