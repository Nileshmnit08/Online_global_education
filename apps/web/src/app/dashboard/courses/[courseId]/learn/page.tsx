import { redirect } from 'next/navigation';

/** Learning lives in the student portal, which handles sign-in and roles. */
export default async function DashboardLearn({ params }: { params: Promise<{ courseId: string }> }) {
  const { courseId } = await params;
  redirect(`/student/courses/${encodeURIComponent(courseId)}/learn`);
}
