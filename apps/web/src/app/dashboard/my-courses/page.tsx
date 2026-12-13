import { redirect } from 'next/navigation';

/** The student's courses live in the student portal, which also handles sign-in and return. */
export default function DashboardMyCourses() {
  redirect('/student/courses');
}
