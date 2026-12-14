'use client';

import React, { useEffect, useState } from 'react';

interface PublicationReviewItem {
  id: string;
  contentType: string;
  contentId: string;
  courseVersionId: string | null;
  submittedBy: string;
  decision: string;
  reviewNotes: string | null;
  submittedAt: string;
}

interface AuditLogItem {
  id: string;
  actorUserId: string;
  actionType: string;
  entityType: string;
  entityId: string;
  createdAt: string;
}

export function AdminLearningContentConsole({
  authToken,
  apiBaseUrl = '/api/v1',
}: {
  authToken: string;
  apiBaseUrl?: string;
}) {
  const [reviews, setReviews] = useState<PublicationReviewItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [reviewNotes, setReviewNotes] = useState('');
  const [error, setError] = useState<string | null>(null);

  const authHeaders = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${authToken}`,
  };

  const loadData = async () => {
    setError(null);
    try {
      const [revRes, logRes] = await Promise.all([
        fetch(`${apiBaseUrl}/content/reviews?decision=PENDING`, { headers: authHeaders }),
        fetch(`${apiBaseUrl}/content/audit-logs`, { headers: authHeaders }),
      ]);
      const [revJson, logJson] = await Promise.all([revRes.json(), logRes.json()]);
      if (!revRes.ok) throw new Error(revJson?.error?.message || 'Failed to load reviews');
      if (!logRes.ok) throw new Error(logJson?.error?.message || 'Failed to load audit logs');
      setReviews(revJson.data ?? []);
      setAuditLogs(logJson.data ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load moderation queue');
    }
  };

  const decideReview = async (contentId: string, action: 'approve' | 'reject') => {
    if (!window.confirm(`${action === 'approve' ? 'Approve' : 'Reject'} this submission? The decision is recorded against your account.`)) return;
    setError(null);
    try {
      const res = await fetch(`${apiBaseUrl}/content/${contentId}/${action}`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ reviewNotes: reviewNotes || undefined }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message || `Failed to ${action} content`);
      setReviewNotes('');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Moderation action failed');
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-6">
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-bold text-slate-900">
              Admin Learning Content Moderation & Governance
            </h1>
            <p className="text-sm text-slate-600">
              Review pending course versions, approve or reject submissions, and inspect audit logs.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadData()}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700"
          >
            Refresh
          </button>
        </div>

        {error && (
          <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-2 text-sm text-rose-700">
            {error}
          </div>
        )}

        <div className="mt-4">
          <input
            type="text"
            value={reviewNotes}
            onChange={(e) => setReviewNotes(e.target.value)}
            placeholder="Optional reviewer notes for approval/rejection..."
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>

        <div className="mt-4 space-y-3">
          {reviews.length === 0 ? (
            <p className="text-sm text-slate-500">No pending content reviews.</p>
          ) : (
            reviews.map((rev) => (
              <div
                key={rev.id}
                className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-slate-200 p-4"
              >
                <div>
                  <span className="rounded bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">
                    {rev.contentType} • {rev.decision}
                  </span>
                  <div className="mt-1 text-sm font-medium text-slate-900">
                    Content ID: {rev.contentId}
                  </div>
                  <div className="text-xs text-slate-500">
                    Submitted by {rev.submittedBy} on {new Date(rev.submittedAt).toLocaleString()}
                  </div>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => void decideReview(rev.contentId, 'approve')}
                    className="rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-700"
                  >
                    Approve
                  </button>
                  <button
                    type="button"
                    onClick={() => void decideReview(rev.contentId, 'reject')}
                    className="rounded-lg bg-rose-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-rose-700"
                  >
                    Reject
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-slate-900">Recent Content Audit Logs</h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="py-2">Action</th>
                <th className="py-2">Entity</th>
                <th className="py-2">Actor</th>
                <th className="py-2">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {auditLogs.map((log) => (
                <tr key={log.id}>
                  <td className="py-2 font-medium text-slate-800">{log.actionType}</td>
                  <td className="py-2 text-slate-600">
                    {log.entityType} ({log.entityId.slice(0, 8)}…)
                  </td>
                  <td className="py-2 text-slate-600">{log.actorUserId.slice(0, 8)}…</td>
                  <td className="py-2 text-slate-500">
                    {new Date(log.createdAt).toLocaleString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
