'use client';

import { ReviewsFrame, TutorReviewList } from '@/components/tutor/reviews/reviews';

export default function Page() {
  return <ReviewsFrame title="Reviews & ratings" path="/tutor/reviews"><TutorReviewList /></ReviewsFrame>;
}
