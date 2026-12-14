'use client';

import { Activity, Award, BarChart3, BookOpen, CalendarClock, ClipboardList, Video } from 'lucide-react';
import { useAssignments, useCourseEnrolments, useExaminations, useLearningCourses } from '@/hooks/student';
import { courseState } from '@/lib/course';
import { useClassSummary } from '../classes/dashboard';
import { enrolledCourseCount, lessonProgress, pendingAssignments, upcomingExams } from '@/lib/student';
import { figure } from '../query';
import { StatCard } from '../ui';

export function StudentOverviewCards() {
  const enrolments = useCourseEnrolments();
  const courses = useLearningCourses();
  const assignments = useAssignments();
  const exams = useExaminations();
  const classes = useClassSummary('student');
  const progress = courses.data ? lessonProgress(courses.data) : null;

  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <StatCard icon={BookOpen} label="Enrolled Courses" href="/student/courses" value={figure(enrolments, enrolledCourseCount)} />
      <StatCard icon={Activity} label="Courses In Progress" href="/student/courses" value={figure(courses, (list) => list.filter((c) => courseState(c) === 'IN_PROGRESS').length)} />
      <StatCard icon={Award} label="Completed Courses" href="/student/courses" value={figure(courses, (list) => list.filter((c) => courseState(c) === 'COMPLETED').length)} />
      <StatCard
        icon={BarChart3}
        label="Overall Progress"
        href="/student/progress"
        value={figure(courses, () => (progress ? `${progress.percentage}%` : '—'))}
        note={courses.data ? (progress ? `${progress.completed} of ${progress.total} required lessons` : 'No lessons to measure yet') : undefined}
      />
      <StatCard icon={ClipboardList} label="Pending Assignments" href="/student/assignments" value={figure(assignments, (a) => pendingAssignments(a).length)} />
      <StatCard icon={CalendarClock} label="Upcoming Exams" href="/student/examinations" value={figure(exams, (e) => upcomingExams(e).length)} />
      <StatCard icon={Video} label="Upcoming Classes" href="/student/classes?tab=upcoming" value={figure(classes, (s) => s.upcoming)} note={classes.data ? `${classes.data.today} today` : undefined} />
    </div>
  );
}
