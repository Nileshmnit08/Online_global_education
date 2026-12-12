'use client';

import { ReviewsFrame } from '@/components/tutor/reviews/reviews';
import { CoursePerformanceTable } from '@/components/tutor/reviews/performance';

export default function Page() {
  return <ReviewsFrame title="Course performance" path="/tutor/performance/courses"><CoursePerformanceTable /></ReviewsFrame>;
}
