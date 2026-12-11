'use client';

import React, { useEffect, useState } from 'react';

interface PublishedReviewItem {
  id: string;
  overallRating: number;
  reviewTitle: string | null;
  reviewText: string | null;
  publishedAt: string | null;
  response: { responseText: string } | null;
}

interface RatingSummary {
  averageRating: number | null;
  totalPublishedReviews: number;
  ratingDistribution: Record<string, number>;
}

interface TutorReputationAndReviewsProps {
  apiBaseUrl: string;
  tutorId: string;
}

export function TutorReputationAndReviews({ apiBaseUrl, tutorId }: TutorReputationAndReviewsProps) {
  const [summary, setSummary] = useState<RatingSummary | null>(null);
  const [reviews, setReviews] = useState<PublishedReviewItem[]>([]);

  useEffect(() => {
    void (async () => {
      const [sumRes, revRes] = await Promise.all([
        fetch(`${apiBaseUrl}/api/v1/discovery/tutors/${tutorId}/rating-summary`),
        fetch(`${apiBaseUrl}/api/v1/discovery/tutors/${tutorId}/reviews`),
      ]);
      if (sumRes.ok) setSummary((await sumRes.json()).data ?? null);
      if (revRes.ok) setReviews((await revRes.json()).data?.reviews ?? []);
    })();
  }, [tutorId]);

  return (
    <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-slate-900">Verified Student Reviews</h2>
        <div className="text-sm font-medium text-slate-700">
          {summary && summary.totalPublishedReviews > 0
            ? `${summary.averageRating} ★ (${summary.totalPublishedReviews} reviews)`
            : 'No published reviews yet'}
        </div>
      </div>

      <ul className="space-y-3">
        {reviews.map((r) => (
          <li key={r.id} className="rounded-lg bg-slate-50 p-3 text-sm">
            <div className="flex justify-between font-medium text-slate-900">
              <span>{r.reviewTitle ?? 'Student Feedback'}</span>
              <span>{r.overallRating} ★</span>
            </div>
            {r.reviewText && <p className="mt-1 text-slate-600">{r.reviewText}</p>}
            {r.response && (
              <div className="mt-2 border-l-2 border-indigo-400 pl-3 text-xs text-slate-700">
                <span className="font-semibold">Tutor response:</span> {r.response.responseText}
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
