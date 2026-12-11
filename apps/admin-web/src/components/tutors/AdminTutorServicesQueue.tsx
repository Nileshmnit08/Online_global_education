'use client';

import React, { useEffect, useState } from 'react';

interface AdminServiceSummary {
  id: string;
  serviceTitle: string;
  serviceType: string;
  publicationStatus: string;
}

interface AdminTutorServicesQueueProps {
  apiBaseUrl: string;
  accessToken: string;
}

export function AdminTutorServicesQueue({ apiBaseUrl, accessToken }: AdminTutorServicesQueueProps) {
  const [services, setServices] = useState<AdminServiceSummary[]>([]);

  const authHeaders = {
    Authorization: `Bearer ${accessToken}`,
    'Content-Type': 'application/json',
  };

  async function loadQueue() {
    const res = await fetch(`${apiBaseUrl}/api/v1/admin/tutor-services`, { headers: authHeaders });
    if (res.ok) {
      const json = await res.json();
      setServices(json.data?.services ?? []);
    }
  }

  useEffect(() => {
    void loadQueue();
  }, []);

  async function handleAction(id: string, action: 'approve' | 'reject' | 'suspend') {
    await fetch(`${apiBaseUrl}/api/v1/admin/tutor-services/${id}/${action}`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ reviewNotes: `${action} from Admin Queue` }),
    });
    await loadQueue();
  }

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-6">
      <h1 className="text-2xl font-semibold text-slate-900">Tutor Service Approval Queue</h1>
      {services.map((s) => (
        <div
          key={s.id}
          className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
        >
          <div>
            <div className="font-medium text-slate-900">{s.serviceTitle}</div>
            <div className="text-xs text-slate-500">
              {s.serviceType} · {s.publicationStatus}
            </div>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void handleAction(s.id, 'approve')}
              className="rounded bg-emerald-600 px-3 py-1.5 text-xs text-white"
            >
              Approve
            </button>
            <button
              type="button"
              onClick={() => void handleAction(s.id, 'reject')}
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
