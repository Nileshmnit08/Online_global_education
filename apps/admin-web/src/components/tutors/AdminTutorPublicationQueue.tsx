'use client';

import React, { useEffect, useState } from 'react';

interface PublicationItem {
  tutorId: string;
  publicDisplayName: string | null;
  publicationStatus: string;
  seoSlug: string | null;
}

interface AdminTutorPublicationQueueProps {
  apiBaseUrl: string;
  accessToken: string;
}

export function AdminTutorPublicationQueue({
  apiBaseUrl,
  accessToken,
}: AdminTutorPublicationQueueProps) {
  const [items, setItems] = useState<PublicationItem[]>([]);

  const authHeaders = {
    Authorization: `Bearer ${accessToken}`,
    'Content-Type': 'application/json',
  };

  async function loadQueue() {
    const res = await fetch(`${apiBaseUrl}/api/v1/admin/tutor-publications`, {
      headers: authHeaders,
    });
    if (res.ok) {
      const json = await res.json();
      setItems(json.data?.publications ?? []);
    }
  }

  useEffect(() => {
    void loadQueue();
  }, []);

  async function handleAction(tutorId: string, action: 'approve' | 'reject' | 'suspend') {
    await fetch(`${apiBaseUrl}/api/v1/admin/tutor-publications/${tutorId}/${action}`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ reviewNotes: `${action} by admin` }),
    });
    await loadQueue();
  }

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-6">
      <h1 className="text-2xl font-semibold text-slate-900">Tutor Publication Review Queue</h1>
      {items.map((item) => (
        <div
          key={item.tutorId}
          className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
        >
          <div>
            <div className="font-medium text-slate-900">
              {item.publicDisplayName ?? item.tutorId}
            </div>
            <div className="text-xs text-slate-500">
              Slug: {item.seoSlug ?? '—'} · Status: {item.publicationStatus}
            </div>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void handleAction(item.tutorId, 'approve')}
              className="rounded bg-emerald-600 px-3 py-1.5 text-xs text-white"
            >
              Approve
            </button>
            <button
              type="button"
              onClick={() => void handleAction(item.tutorId, 'reject')}
              className="rounded border border-rose-600 px-3 py-1.5 text-xs text-rose-700"
            >
              Reject
            </button>
            <button
              type="button"
              onClick={() => void handleAction(item.tutorId, 'suspend')}
              className="rounded border border-slate-300 px-3 py-1.5 text-xs text-slate-700"
            >
              Suspend
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
