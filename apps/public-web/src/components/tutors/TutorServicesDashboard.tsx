'use client';

import React, { useEffect, useState } from 'react';

interface TutorServiceItem {
  id: string;
  serviceTitle: string;
  serviceType: string;
  teachingFormat: string;
  serviceStatus: string;
  publicationStatus: string;
}

interface TutorServicesDashboardProps {
  apiBaseUrl: string;
  accessToken: string;
}

export function TutorServicesDashboard({ apiBaseUrl, accessToken }: TutorServicesDashboardProps) {
  const [services, setServices] = useState<TutorServiceItem[]>([]);

  const authHeaders = {
    Authorization: `Bearer ${accessToken}`,
    'Content-Type': 'application/json',
  };

  async function loadServices() {
    const res = await fetch(`${apiBaseUrl}/api/v1/tutors/me/services`, { headers: authHeaders });
    if (res.ok) {
      const json = await res.json();
      setServices(json.data?.services ?? []);
    }
  }

  useEffect(() => {
    void loadServices();
  }, []);

  async function handlePublish(id: string) {
    await fetch(`${apiBaseUrl}/api/v1/tutors/me/services/${id}/publish`, {
      method: 'POST',
      headers: authHeaders,
    });
    await loadServices();
  }

  async function handleDeactivate(id: string) {
    await fetch(`${apiBaseUrl}/api/v1/tutors/me/services/${id}/deactivate`, {
      method: 'POST',
      headers: authHeaders,
    });
    await loadServices();
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 md:p-6">
      <header className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h1 className="text-2xl font-semibold text-slate-900">My Teaching Services</h1>
        <p className="text-sm text-slate-600">
          Manage one-to-one, group, and course-based offerings, pricing versions, and publication status.
        </p>
      </header>

      <section className="space-y-3">
        {services.map((s) => (
          <div
            key={s.id}
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
          >
            <div>
              <div className="font-semibold text-slate-900">{s.serviceTitle}</div>
              <div className="text-xs text-slate-500">
                {s.serviceType} · {s.teachingFormat} · Service: {s.serviceStatus} · Publication:{' '}
                {s.publicationStatus}
              </div>
            </div>
            <div className="flex gap-2">
              {s.publicationStatus === 'DRAFT' && (
                <button
                  type="button"
                  onClick={() => void handlePublish(s.id)}
                  className="rounded bg-indigo-600 px-3 py-1.5 text-xs text-white"
                >
                  Submit for Approval
                </button>
              )}
              {s.serviceStatus === 'ACTIVE' && (
                <button
                  type="button"
                  onClick={() => void handleDeactivate(s.id)}
                  className="rounded border border-slate-300 px-3 py-1.5 text-xs text-slate-700"
                >
                  Deactivate
                </button>
              )}
            </div>
          </div>
        ))}
        {services.length === 0 && (
          <p className="text-sm text-slate-500">No teaching services configured yet.</p>
        )}
      </section>
    </div>
  );
}
