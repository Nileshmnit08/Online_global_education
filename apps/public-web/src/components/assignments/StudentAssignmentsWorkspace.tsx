'use client';

import React, { useEffect, useState } from 'react';

interface StudentAssignmentCard {
  id: string;
  title: string;
  assignmentType: string;
  maximumMarks: number;
  dueAt: string;
  latestSubmission?: {
    id: string;
    attemptNumber: number;
    submissionStatus: string;
    writtenAnswer?: string | null;
    isLate: boolean;
    evaluations?: Array<{
      marksObtained: number;
      maximumMarks: number;
      percentage: number;
      feedback: string | null;
    }>;
  } | null;
}

export function StudentAssignmentsWorkspace({
  authToken,
  apiBaseUrl = '/api/v1',
}: {
  authToken: string;
  apiBaseUrl?: string;
}) {
  const [assignments, setAssignments] = useState<StudentAssignmentCard[]>([]);
  const [filter, setFilter] = useState<'ALL' | 'PENDING' | 'SUBMITTED' | 'EVALUATED' | 'OVERDUE'>(
    'ALL',
  );
  const [selected, setSelected] = useState<StudentAssignmentCard | null>(null);
  const [writtenAnswer, setWrittenAnswer] = useState('');
  const [comments, setComments] = useState('');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const authHeaders = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${authToken}`,
  };

  const loadAssignments = async () => {
    setError(null);
    try {
      const res = await fetch(`${apiBaseUrl}/students/me/assignments`, { headers: authHeaders });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message || 'Failed to load assignments');
      setAssignments(json.data ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load assignments');
    }
  };

  useEffect(() => {
    void loadAssignments();
  }, []);

  const submitAnswer = async () => {
    if (!selected) return;
    setError(null);
    setStatusMessage(null);
    try {
      const draftRes = await fetch(`${apiBaseUrl}/assignments/${selected.id}/submissions`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ writtenAnswer, submissionComments: comments }),
      });
      const draftJson = await draftRes.json();
      if (!draftRes.ok) throw new Error(draftJson?.error?.message || 'Failed to save draft');

      const subRes = await fetch(
        `${apiBaseUrl}/assignments/submissions/${draftJson.data.id}/submit`,
        { method: 'POST', headers: authHeaders },
      );
      const subJson = await subRes.json();
      if (!subRes.ok) throw new Error(subJson?.error?.message || 'Failed to submit assignment');

      setStatusMessage(`Assignment submitted (${subJson.data.submissionStatus}).`);
      await loadAssignments();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Submission failed');
    }
  };

  const filtered = assignments.filter((a) => {
    const status = a.latestSubmission?.submissionStatus ?? 'NOT_STARTED';
    const isOverdue = new Date(a.dueAt).getTime() < Date.now() && status === 'NOT_STARTED';
    if (filter === 'PENDING') return status === 'NOT_STARTED' || status === 'IN_PROGRESS';
    if (filter === 'SUBMITTED') {
      return status === 'SUBMITTED' || status === 'LATE_SUBMITTED' || status === 'RESUBMITTED';
    }
    if (filter === 'EVALUATED') return status === 'EVALUATED';
    if (filter === 'OVERDUE') return isOverdue;
    return true;
  });

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6">
      <header className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h1 className="text-2xl font-bold text-slate-900">My Assignments</h1>
        <div className="mt-4 flex flex-wrap gap-2">
          {(['ALL', 'PENDING', 'SUBMITTED', 'EVALUATED', 'OVERDUE'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
                filter === tab
                  ? 'bg-indigo-600 text-white'
                  : 'border border-slate-300 text-slate-700 hover:bg-slate-50'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>
      </header>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2 text-sm text-rose-700">
          {error}
        </div>
      )}
      {statusMessage && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm text-emerald-800">
          {statusMessage}
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        {filtered.map((item) => {
          const status = item.latestSubmission?.submissionStatus ?? 'NOT_STARTED';
          const evalRecord = item.latestSubmission?.evaluations?.[0];
          return (
            <article
              key={item.id}
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div className="flex items-center justify-between text-xs">
                <span className="rounded bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
                  {item.assignmentType}
                </span>
                <span className="font-semibold text-indigo-700">{status}</span>
              </div>
              <h2 className="mt-2 text-lg font-semibold text-slate-900">{item.title}</h2>
              <p className="mt-1 text-xs text-slate-500">
                Due: {new Date(item.dueAt).toLocaleString()} • Max Marks: {item.maximumMarks}
              </p>
              {evalRecord && (
                <div className="mt-3 rounded bg-emerald-50 p-3 text-xs text-emerald-900">
                  Score: {evalRecord.marksObtained}/{evalRecord.maximumMarks} ({evalRecord.percentage}%)
                  {evalRecord.feedback && <p className="mt-1">Feedback: {evalRecord.feedback}</p>}
                </div>
              )}
              <button
                type="button"
                onClick={() => {
                  setSelected(item);
                  setWrittenAnswer(item.latestSubmission?.writtenAnswer ?? '');
                }}
                className="mt-4 w-full rounded-lg border border-indigo-600 px-3 py-2 text-sm font-medium text-indigo-600 hover:bg-indigo-50"
              >
                Open Assignment
              </button>
            </article>
          );
        })}
      </div>

      {selected && (
        <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-bold text-slate-900">Submit: {selected.title}</h3>
            <button
              type="button"
              onClick={() => setSelected(null)}
              className="text-sm text-slate-500"
            >
              Close
            </button>
          </div>
          <textarea
            rows={5}
            value={writtenAnswer}
            onChange={(e) => setWrittenAnswer(e.target.value)}
            placeholder="Write your homework solution or mathematical working..."
            className="w-full rounded-lg border border-slate-300 p-3 text-sm"
          />
          <input
            type="text"
            value={comments}
            onChange={(e) => setComments(e.target.value)}
            placeholder="Optional comment for your tutor..."
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => void submitAnswer()}
              className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700"
            >
              Submit Assignment
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
