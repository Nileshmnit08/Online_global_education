import type { Metadata } from 'next';
import { CourseGrid } from '@/components/catalogue';

export const metadata: Metadata = { title: 'Courses' };

export default function Courses() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <h1 className="mb-6 text-3xl font-bold">Courses</h1>
      <CourseGrid />
    </div>
  );
}
