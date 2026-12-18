'use client';

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useExamAnalytics, type ExamAnalytics } from '@/hooks/exam';
import { useAssignments, useCourseEnrolments, useCourseSubjects, useLearningCourses, useLearningHistory } from '@/hooks/student';
import {
  activityByDay, assignmentStats, courseRows, courseSummary, insights, NO_FILTERS, resolvePeriod, subjectRows,
  type ActivityDay, type AssignmentStats, type CourseRow, type CourseSummary, type Filters, type Insight, type Period, type SubjectRow,
} from '@/lib/analytics';
import type { Assignment, CourseEnrolment, LearningCourse, LearningEvent } from '@/lib/student';

export type SourceState = { key: string; label: string; state: 'loading' | 'error' | 'ready'; message?: string };

export interface AnalyticsValue {
  filters: Filters;
  setFilters: (f: Filters) => void;
  period: Period;
  sources: SourceState[];
  retryFailed: () => void;
  /** Raw, unfiltered records. */
  raw: { courses?: LearningCourse[]; enrolments?: CourseEnrolment[]; assignments?: Assignment[]; events?: LearningEvent[]; exam?: ExamAnalytics };
  subjectOf: (courseId: string) => string | null | undefined;
  subjectNames: string[];
  courseOptions: { id: string; name: string }[];
  summary: CourseSummary | null;
  courses: CourseRow[];
  assignments: AssignmentStats | null;
  subjects: SubjectRow[];
  activity: ActivityDay[];
  insights: Insight[];
  exam: ExamAnalytics | null;
}

const Ctx = createContext<AnalyticsValue | null>(null);
export const useAnalytics = () => {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAnalytics must be used inside AnalyticsProvider');
  return v;
};

function source(key: string, label: string, q: { isError: boolean; error: Error | null; data: unknown }): SourceState {
  if (q.isError) return { key, label, state: 'error', message: q.error?.message };
  return { key, label, state: q.data === undefined ? 'loading' : 'ready' };
}

/** The filters a link asks for: `?courseId=` opens the view on one course (`View Course Progress`). */
export function filtersFromSearch(search: string): Filters {
  const courseId = new URLSearchParams(search).get('courseId') ?? '';
  return /^[0-9a-f-]{36}$/i.test(courseId) ? { ...NO_FILTERS, courseId } : NO_FILTERS;
}

/** Loads every record once for the whole analytics area; each page filters and aggregates it. */
export function AnalyticsProvider({ children }: { children: ReactNode }) {
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  // Read after mounting, so the server render and the first client render agree.
  useEffect(() => { const f = filtersFromSearch(window.location.search); if (f.courseId) setFilters(f); }, []);
  const courses = useLearningCourses();
  const enrolments = useCourseEnrolments();
  const assignments = useAssignments();
  const history = useLearningHistory();
  const exam = useExamAnalytics();
   const subj = useCourseSubjects();
  const subjectOf = subj.subjectOf;
  const period = useMemo(() => resolvePeriod(filters), [filters]);

  const value = useMemo<AnalyticsValue>(() => {
    const cs = courses.data ?? [];
    const subjectNames = [...new Set(cs.map((c) => subjectOf(c.courseId)).filter((s): s is string => !!s))].sort();
    const visibleCourses = cs.filter((c) => (!filters.courseId || c.courseId === filters.courseId) && (!filters.subject || subjectOf(c.courseId) === filters.subject));
    const rows = courseRows(visibleCourses);
    const visibleEnrolments = (enrolments.data ?? []).filter((e) => (!filters.courseId || e.courseId === filters.courseId) && (!filters.subject || subjectOf(e.courseId) === filters.subject));
    const stats = assignments.data && !period.error ? assignmentStats(assignments.data, filters, period, subjectOf) : null;
    const subs = period.error ? [] : subjectRows(cs, assignments.data ?? [], subjectOf, filters, period);
    return {
      filters, setFilters, period,
      sources: [
        source('courses', 'Course progress', courses),
        source('enrolments', 'Enrolments', enrolments),
        source('assignments', 'Assignments', assignments),
        source('history', 'Learning history', history),
        source('exams', 'Examination results', exam),
      ],
      retryFailed: () => {
        for (const q of [courses, enrolments, assignments, history, exam]) {
          if (q.isError) void q.refetch();
        }
      },
      raw: { courses: courses.data, enrolments: enrolments.data, assignments: assignments.data, events: history.data, exam: exam.data },
      subjectOf, subjectNames,
      courseOptions: cs.map((c) => ({ id: c.courseId, name: c.courseName })),
      summary: courses.data && enrolments.data ? courseSummary(visibleCourses, visibleEnrolments) : null,
      courses: rows,
      assignments: stats,
      subjects: subs,
      activity: history.data && !period.error ? activityByDay(history.data, assignments.data ?? [], filters, period, subjectOf) : [],
      insights: stats ? insights({ courses: rows, assignments: stats, subjects: subs }) : [],
      exam: exam.data ?? null,
    };
  }, [filters, period, courses, enrolments, assignments, history, exam, subjectOf]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
