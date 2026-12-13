import { CoursePreview } from '@/components/admin-courses/editor';

export default async function Page({ params }: { params: Promise<{ courseId: string }> }) {
  return <CoursePreview courseId={(await params).courseId} />;
}