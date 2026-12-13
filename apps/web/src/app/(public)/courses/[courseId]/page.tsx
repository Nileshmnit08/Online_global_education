import type { Metadata } from 'next';
import { PublicCourseDetails } from '@/components/public-courses';

export const metadata: Metadata = { title: 'Course' };

export default async function Page({ params }: { params: Promise<{ courseId: string }> }) {
  return <PublicCourseDetails courseId={(await params).courseId} />;
}