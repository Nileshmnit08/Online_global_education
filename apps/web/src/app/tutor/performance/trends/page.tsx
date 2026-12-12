'use client';

import { ReviewsFrame } from '@/components/tutor/reviews/reviews';
import { TutorTrends } from '@/components/tutor/reviews/performance';

export default function Page() {
  return <ReviewsFrame title="Performance trends" path="/tutor/performance/trends"><TutorTrends /></ReviewsFrame>;
}
