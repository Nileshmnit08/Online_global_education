'use client';

import { Activity, Award, BarChart3, BookOpen, CalendarClock, ClipboardList, Video } from 'lucide-react';
import { useT } from '@/i18n/client';
import { formatNumber } from '@/i18n/format';
import { useAssignments, useCourseEnrolments, useExaminations, useLearningCourses } from '@/hooks/student';
import { courseState } from '@/lib/course';
import { useClassSummary } from '../classes/dashboard';
import { enrolledCourseCount, lessonProgress, pendingAssignments, upcomingExams } from '@/lib/student';
import { figure } from '../query';
import { StatCard } from '../ui';

export function StudentOverviewCards() {
  const t = useT();
  const enrolments = useCourseEnrolments();
  const courses = useLearningCourses();
  const assignments = useAssignments();
  const exams = useExaminations();
  const classes = useClassSummary('student');
  const progress = courses.data ? lessonProgress(courses.data) : null;

  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <StatCard icon={BookOpen} label={t('portal.studentDashboard.enrolledCourses')} href="/student/courses" value={figure(enrolments, enrolledCourseCount)} />
      <StatCard icon={Activity} label={t('portal.studentDashboard.inProgressCourses')} href="/student/courses" value={figure(courses, (list) => list.filter((c) => courseState(c) === 'IN_PROGRESS').length)} />
      <StatCard icon={Award} label={t('portal.studentDashboard.completedCourses')} href="/student/courses" value={figure(courses, (list) => list.filter((c) => courseState(c) === 'COMPLETED').length)} />
      <StatCard
        icon={BarChart3}
        label={t('portal.studentDashboard.overallProgress')}
        href="/student/progress"
        reserveNote
        value={figure(courses, () => (progress ? `${formatNumber(progress.percentage, t.locale)}%` : '—'))}
        note={courses.data ? (progress ? t('portal.studentDashboard.lessonsProgress', { completed: progress.completed, total: progress.total }) : t('portal.studentDashboard.noLessonsYet')) : undefined}
      />
      <StatCard icon={ClipboardList} label={t('portal.studentDashboard.pendingAssignments')} href="/student/assignments" value={figure(assignments, (a) => pendingAssignments(a).length)} />
      <StatCard icon={CalendarClock} label={t('portal.studentDashboard.upcomingExams')} href="/student/examinations" value={figure(exams, (e) => upcomingExams(e).length)} />
      <StatCard
        icon={Video}
        label={t('portal.studentDashboard.upcomingClasses')}
        href="/student/classes?tab=upcoming"
        reserveNote
        value={figure(classes, (s) => s.upcoming)}
        note={classes.data ? t('portal.studentDashboard.todayCount', { count: classes.data.today }) : undefined}
      />
    </div>
  );
}
