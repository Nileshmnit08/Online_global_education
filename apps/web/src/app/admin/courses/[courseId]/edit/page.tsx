import { CourseEditor } from '@/components/admin-courses/editor';

export default async function Page({ params }: { params: Promise<{ courseId: string }> }) {
  const { courseId } = await params;
  return (
    <div className="space-y-4">
      <CourseEditor courseId={courseId} />
    </div>
  );
}
