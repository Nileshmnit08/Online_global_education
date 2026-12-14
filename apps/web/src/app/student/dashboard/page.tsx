import { ContinueLearning } from '@/components/student/ContinueLearning';
import { EnrolledCourses } from '@/components/student/EnrolledCourses';
import { LearningProgress } from '@/components/student/LearningProgress';
import { QuickLinks } from '@/components/student/QuickLinks';
import { RecentActivity } from '@/components/student/RecentActivity';
import { StudentOverviewCards } from '@/components/student/StudentOverviewCards';
import { StudentWelcome } from '@/components/student/StudentWelcome';
import { UpcomingAssignments } from '@/components/student/UpcomingAssignments';
import { UpcomingClasses } from '@/components/student/UpcomingClasses';
import { UpcomingExams } from '@/components/student/UpcomingExams';
import { WorkSummary } from '@/components/student/WorkSummary';

export default function StudentDashboard() {
  return (
    <>
      <StudentWelcome />
      <StudentOverviewCards />
      <WorkSummary />
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-4">
          <ContinueLearning />
          <EnrolledCourses />
        </div>
        <div className="min-w-0 space-y-4">
          <RecentActivity />
          <QuickLinks />
        </div>
      </div>
      <div className="grid items-start gap-4 md:grid-cols-2">
        <UpcomingAssignments />
        <UpcomingExams />
        <UpcomingClasses />
        <LearningProgress />
      </div>
    </>
  );
}
