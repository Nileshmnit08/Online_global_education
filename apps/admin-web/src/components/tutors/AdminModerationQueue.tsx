'use client';

import React, { useEffect, useState } from 'react';

interface ModerationReport {
  id: string;
  conversationId: string;
  reportCategory: string;
  reportDescription: string;
  moderationStatus: string;
}

interface AdminModerationQueueProps {
  apiBaseUrl: string;
  accessToken: string;
}

export function AdminModerationQueue({ apiBaseUrl, accessToken }: AdminModerationQueueProps) {
  const [reports, setReports] = useState<ModerationReport[]>([]);

  const authHeaders = {
    Authorization: `Bearer ${accessToken}`,
    'Content-Type': 'application/json',
  };

  async function loadReports() {
    const res = await fetch(`${apiBaseUrl}/api/v1/admin/tutor-communication/reports`, {
      headers: authHeaders,
    });
    if (res.ok) {
      const json = await res.json();
      setReports(json.data?.reports ?? []);
    }
  }

  useEffect(() => {
    void loadReports();
  }, []);

  async function handleResolve(reportId: string) {
    await fetch(`${apiBaseUrl}/api/v1/admin/tutor-communication/reports/${reportId}/resolve`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ resolutionNotes: 'Reviewed and resolved' }),
    });
    await loadReports();
  }

  async function handleRestrict(conversationId: string) {
    await fetch(
      `${apiBaseUrl}/api/v1/admin/tutor-communication/conversations/${conversationId}/restrict`,
      { method: 'POST', headers: authHeaders },
    );
    await loadReports();
  }

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-6">
      <h1 className="text-2xl font-semibold text-slate-900">Reported Conversations Queue</h1>
      {reports.map((r) => (
        <div
          key={r.id}
          className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
        >
          <div>
            <div className="font-medium text-slate-900">{r.reportCategory}</div>
            <p className="text-sm text-slate-600">{r.reportDescription}</p>
            <div className="text-xs text-slate-500">Status: {r.moderationStatus}</div>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void handleResolve(r.id)}
              className="rounded bg-emerald-600 px-3 py-1.5 text-xs text-white"
            >
              Resolve
            </button>
            <button
              type="button"
              onClick={() => void handleRestrict(r.conversationId)}
              className="rounded bg-rose-600 px-3 py-1.5 text-xs text-white"
            >
              Restrict Conversation
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
