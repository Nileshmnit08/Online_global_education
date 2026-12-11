'use client';

import React, { useEffect, useState } from 'react';

interface TutorApplicationSummary {
  id: string;
  professionalDisplayName: string | null;
  headline: string | null;
  verificationStatus: string;
  profileCompletionPercentage: number;
  submittedAt: string | null;
}

interface AdminTutorVerificationConsoleProps {
  apiBaseUrl: string;
  accessToken: string;
}

export function AdminTutorVerificationConsole({
  apiBaseUrl,
  accessToken,
}: AdminTutorVerificationConsoleProps) {
  const [applications, setApplications] = useState<TutorApplicationSummary[]>([]);
  const [statusFilter, setStatusFilter] = useState('');

  const authHeaders = {
    Authorization: `Bearer ${accessToken}`,
    'Content-Type': 'application/json',
  };

  async function loadApplications() {
    const q = statusFilter ? `?status=${statusFilter}` : '';
    const res = await fetch(`${apiBaseUrl}/api/v1/admin/tutors/applications${q}`, {
      headers: authHeaders,
    });
    if (res.ok) {
      const json = await res.json();
      setApplications(json.data?.applications ?? []);
    }
  }

  useEffect(() => {
    void loadApplications();
  }, [statusFilter]);

  async function handleDecision(tutorId: string, action: 'approve' | 'reject' | 'suspend') {
    await fetch(`${apiBaseUrl}/api/v1/admin/tutors/${tutorId}/${action}`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ reviewNotes: `Action ${action} from Admin Console` }),
    });
    await loadApplications();
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6">
      <header className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Tutor Applications Review</h1>
          <p className="text-sm text-slate-600">
            Verify qualifications, documents, and tutor eligibility.
          </p>
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        >
          <option value="">All Statuses</option>
          <option value="SUBMITTED">Submitted</option>
          <option value="UNDER_REVIEW">Under Review</option>
          <option value="APPROVED">Approved</option>
          <option value="REJECTED">Rejected</option>
          <option value="SUSPENDED">Suspended</option>
        </select>
      </header>

      <section className="space-y-3">
        {applications.map((app) => (
          <div
            key={app.id}
            className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
          >
            <div>
              <div className="font-semibold text-slate-900">
                {app.professionalDisplayName ?? 'Unnamed Tutor'}
              </div>
              <div className="text-sm text-slate-600">{app.headline ?? 'No headline'}</div>
              <div className="text-xs text-slate-500">
                Status: {app.verificationStatus} · Completion: {app.profileCompletionPercentage}%
              </div>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void handleDecision(app.id, 'approve')}
                className="rounded bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white"
              >
                Approve
              </button>
              <button
                type="button"
                onClick={() => void handleDecision(app.id, 'reject')}
                className="rounded border border-rose-600 px-3 py-1.5 text-xs font-medium text-rose-700"
              >
                Reject
              </button>
              <button
                type="button"
                onClick={() => void handleDecision(app.id, 'suspend')}
                className="rounded border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700"
              >
                Suspend
              </button>
            </div>
          </div>
        ))}
        {applications.length === 0 && (
          <p className="text-sm text-slate-500">No tutor applications match this filter.</p>
        )}
      </section>
    </div>
  );
}
