import { CourseEditor } from '@/components/admin-courses/editor';

export default async function Page({ params }: { params: Promise<{ courseId: string }> }) {
  return <CourseEditor courseId={(await params).courseId} />;
}