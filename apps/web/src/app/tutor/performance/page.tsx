'use client';

import { ReviewsFrame } from '@/components/tutor/reviews/reviews';
import { TutorPerformanceOverview } from '@/components/tutor/reviews/performance';

export default function Page() {
  return <ReviewsFrame title="Teaching performance" path="/tutor/performance"><TutorPerformanceOverview /></ReviewsFrame>;
}
