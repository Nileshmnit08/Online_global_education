'use client';

import { use } from 'react';
import { ReviewsFrame, TutorReviewDetails } from '@/components/tutor/reviews/reviews';

export default function Page({ params }: { params: Promise<{ reviewId: string }> }) {
  const { reviewId } = use(params);
  return <ReviewsFrame title="Review" path="/tutor/reviews"><TutorReviewDetails reviewId={reviewId} /></ReviewsFrame>;
}
