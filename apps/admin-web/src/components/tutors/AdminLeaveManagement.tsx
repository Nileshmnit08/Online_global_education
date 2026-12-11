'use client';

import React, { useEffect, useState } from 'react';

interface LeaveRequestItem {
  id: string;
  tutorId: string;
  startDate: string;
  endDate: string;
  leaveStatus: string;
}

interface AdminLeaveManagementProps {
  apiBaseUrl: string;
  accessToken: string;
}

export function AdminLeaveManagement({ apiBaseUrl, accessToken }: AdminLeaveManagementProps) {
  const [requests, setRequests] = useState<LeaveRequestItem[]>([]);

  const authHeaders = {
    Authorization: `Bearer ${accessToken}`,
    'Content-Type': 'application/json',
  };

  async function loadRequests() {
    const res = await fetch(`${apiBaseUrl}/api/v1/admin/tutors/leave-requests`, {
      headers: authHeaders,
    });
    if (res.ok) {
      const json = await res.json();
      setRequests(json.data?.leaveRequests ?? []);
    }
  }

  useEffect(() => {
    void loadRequests();
  }, []);

  async function handleAction(id: string, action: 'approve' | 'reject') {
    await fetch(`${apiBaseUrl}/api/v1/admin/tutors/leave-requests/${id}/${action}`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ reviewNotes: `${action} by admin` }),
    });
    await loadRequests();
  }

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-6">
      <h1 className="text-2xl font-semibold text-slate-900">Tutor Leave Management</h1>
      {requests.map((req) => (
        <div
          key={req.id}
          className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
        >
          <div className="text-sm">
            <div className="font-medium text-slate-900">
              {req.startDate} → {req.endDate}
            </div>
            <div className="text-xs text-slate-500">Status: {req.leaveStatus}</div>
          </div>
          {req.leaveStatus === 'PENDING' && (
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void handleAction(req.id, 'approve')}
                className="rounded bg-emerald-600 px-3 py-1.5 text-xs text-white"
              >
                Approve
              </button>
              <button
                type="button"
                onClick={() => void handleAction(req.id, 'reject')}
                className="rounded border border-rose-600 px-3 py-1.5 text-xs text-rose-700"
              >
                Reject
              </button>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
