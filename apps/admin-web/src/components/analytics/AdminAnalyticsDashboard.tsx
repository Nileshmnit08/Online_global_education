'use client';

import React, { useState } from 'react';

export function AdminAnalyticsDashboard({
  institutionId,
  authToken,
  apiBaseUrl = '/api/v1',
}: {
  institutionId: string;
  authToken: string;
  apiBaseUrl?: string;
}) {
  const [totalStudents, setTotalStudents] = useState<number | null>(null);
  const [avgScore, setAvgScore] = useState<number | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const authHeaders = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${authToken}`,
  };

  const loadInstitutionOverview = async () => {
    setError(null);
    try {
      const res = await fetch(
        `${apiBaseUrl}/analytics/admin/institutions/${institutionId}/overview`,
        { headers: authHeaders },
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message || 'Failed to load analytics');
      setTotalStudents(json.data.totalStudents);
      setAvgScore(json.data.averageOverallPerformanceScore);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load institution overview');
    }
  };

  const triggerRecalculation = async () => {
    setError(null);
    setStatusMessage(null);
    try {
      const res = await fetch(`${apiBaseUrl}/analytics/recalculate`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ scopeType: 'INSTITUTION', scopeId: institutionId }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message || 'Recalculation failed');
      setStatusMessage(`Snapshot recalculation ${json.data.calculationStatus}.`);
      await loadInstitutionOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to recalculate');
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Academic & Institution Analytics</h1>
          <p className="text-sm text-slate-600">
            Tenant-isolated KPI snapshots and institutional outcome reporting.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => void loadInstitutionOverview()}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700"
          >
            Load Overview
          </button>
          <button
            type="button"
            onClick={() => void triggerRecalculation()}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
          >
            Recalculate Snapshots
          </button>
        </div>
      </div>

      {error && <div className="rounded bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</div>}
      {statusMessage && (
        <div className="rounded bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          {statusMessage}
        </div>
      )}

      {totalStudents !== null && (
        <div className="grid gap-4 md:grid-cols-2">
          <div className="rounded-lg border border-slate-200 p-4">
            <div className="text-xs text-slate-500">Tracked Students</div>
            <div className="mt-1 text-2xl font-bold text-slate-900">{totalStudents}</div>
          </div>
          <div className="rounded-lg border border-slate-200 p-4">
            <div className="text-xs text-slate-500">Institution Average Score</div>
            <div className="mt-1 text-2xl font-bold text-slate-900">
              {avgScore !== null ? `${avgScore}%` : 'Insufficient Data'}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
