import { EnrolledCourses } from '@/components/student/EnrolledCourses';
import { LearningProgress } from '@/components/student/LearningProgress';
import { RecentActivity } from '@/components/student/RecentActivity';
import { StudentOverviewCards } from '@/components/student/StudentOverviewCards';
import { StudentWelcome } from '@/components/student/StudentWelcome';
import { UpcomingAssignments } from '@/components/student/UpcomingAssignments';
import { UpcomingClasses } from '@/components/student/UpcomingClasses';
import { UpcomingExams } from '@/components/student/UpcomingExams';

export default function StudentDashboard() {
  return (
    <>
      <StudentWelcome />
      <StudentOverviewCards />
      <div className="grid items-start gap-4 md:grid-cols-2">
        <EnrolledCourses />
        <RecentActivity />
        <UpcomingAssignments />
        <UpcomingExams />
        <UpcomingClasses />
        <LearningProgress />
      </div>
    </>
  );
}
