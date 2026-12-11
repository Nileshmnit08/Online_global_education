'use client';

import React, { useEffect, useState } from 'react';

interface AdminReviewItem {
  id: string;
  overallRating: number;
  reviewTitle: string | null;
  reviewText: string | null;
  reviewStatus: string;
}

interface AdminReviewModerationQueueProps {
  apiBaseUrl: string;
  accessToken: string;
}

export function AdminReviewModerationQueue({
  apiBaseUrl,
  accessToken,
}: AdminReviewModerationQueueProps) {
  const [reviews, setReviews] = useState<AdminReviewItem[]>([]);

  const authHeaders = {
    Authorization: `Bearer ${accessToken}`,
    'Content-Type': 'application/json',
  };

  async function loadQueue() {
    const res = await fetch(`${apiBaseUrl}/api/v1/admin/tutor-reviews`, { headers: authHeaders });
    if (res.ok) {
      setReviews((await res.json()).data?.reviews ?? []);
    }
  }

  useEffect(() => {
    void loadQueue();
  }, []);

  async function handleAction(id: string, action: 'publish' | 'reject' | 'hide') {
    await fetch(`${apiBaseUrl}/api/v1/admin/tutor-reviews/${id}/${action}`, {
      method: 'POST',
      headers: authHeaders,
    });
    await loadQueue();
  }

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-6">
      <h1 className="text-2xl font-semibold text-slate-900">Tutor Review Moderation Queue</h1>
      {reviews.map((r) => (
        <div
          key={r.id}
          className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
        >
          <div>
            <div className="font-medium text-slate-900">
              {r.reviewTitle ?? 'Review'} ({r.overallRating} ★)
            </div>
            <p className="text-sm text-slate-600">{r.reviewText}</p>
            <div className="text-xs text-slate-500">Status: {r.reviewStatus}</div>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void handleAction(r.id, 'publish')}
              className="rounded bg-emerald-600 px-3 py-1.5 text-xs text-white"
            >
              Publish
            </button>
            <button
              type="button"
              onClick={() => void handleAction(r.id, 'hide')}
              className="rounded border border-amber-600 px-3 py-1.5 text-xs text-amber-700"
            >
              Hide
            </button>
            <button
              type="button"
              onClick={() => void handleAction(r.id, 'reject')}
              className="rounded border border-rose-600 px-3 py-1.5 text-xs text-rose-700"
            >
              Reject
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
