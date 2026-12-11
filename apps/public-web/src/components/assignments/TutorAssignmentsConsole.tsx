'use client';

import React, { useEffect, useState } from 'react';

interface TutorAssignmentItem {
  id: string;
  title: string;
  assignmentType: string;
  maximumMarks: number;
  dueAt: string;
  status: string;
}

interface TutorSubmissionItem {
  id: string;
  studentId: string;
  attemptNumber: number;
  writtenAnswer: string | null;
  submissionStatus: string;
  isLate: boolean;
}

export function TutorAssignmentsConsole({
  courseId,
  authToken,
  apiBaseUrl = '/api/v1',
}: {
  courseId: string;
  authToken: string;
  apiBaseUrl?: string;
}) {
  const [assignments, setAssignments] = useState<TutorAssignmentItem[]>([]);
  const [title, setTitle] = useState('');
  const [maximumMarks, setMaximumMarks] = useState(50);
  const [selectedAssignmentId, setSelectedAssignmentId] = useState<string | null>(null);
  const [submissions, setSubmissions] = useState<TutorSubmissionItem[]>([]);
  const [marks, setMarks] = useState(40);
  const [feedback, setFeedback] = useState('');
  const [privateNotes, setPrivateNotes] = useState('');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const authHeaders = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${authToken}`,
  };

  const loadAssignments = async () => {
    try {
      const res = await fetch(`${apiBaseUrl}/assignments?courseId=${courseId}`, {
        headers: authHeaders,
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message || 'Failed to load assignments');
      setAssignments(json.data ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load assignments');
    }
  };

  useEffect(() => {
    void loadAssignments();
  }, [courseId]);

  const createAndPublish = async () => {
    setError(null);
    setStatusMessage(null);
    try {
      const startAt = new Date().toISOString();
      const dueAt = new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString();
      const createRes = await fetch(`${apiBaseUrl}/assignments`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          courseId,
          title,
          assignmentType: 'WRITTEN_HOMEWORK',
          maximumMarks,
          startAt,
          dueAt,
          targets: [{ targetType: 'COURSE_ENROLMENT', targetId: courseId }],
        }),
      });
      const createJson = await createRes.json();
      if (!createRes.ok) throw new Error(createJson?.error?.message || 'Failed to create');

      await fetch(`${apiBaseUrl}/assignments/${createJson.data.id}/publish`, {
        method: 'POST',
        headers: authHeaders,
      });
      setTitle('');
      setStatusMessage('Assignment created and published to enrolled students.');
      await loadAssignments();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create assignment');
    }
  };

  const openSubmissions = async (assignmentId: string) => {
    setSelectedAssignmentId(assignmentId);
    const res = await fetch(`${apiBaseUrl}/assignments/${assignmentId}/submissions`, {
      headers: authHeaders,
    });
    const json = await res.json();
    if (res.ok) setSubmissions(json.data ?? []);
  };

  const evaluate = async (submissionId: string) => {
    setError(null);
    setStatusMessage(null);
    try {
      const res = await fetch(`${apiBaseUrl}/assignments/submissions/${submissionId}/evaluate`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          marksObtained: marks,
          feedback,
          privateNotes,
          publish: true,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message || 'Evaluation failed');
      setStatusMessage('Marks and feedback published.');
      if (selectedAssignmentId) await openSubmissions(selectedAssignmentId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to evaluate');
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-6">
      <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-xl font-bold text-slate-900">Tutor Assignments & Grading</h2>
        {error && (
          <div className="rounded bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</div>
        )}
        {statusMessage && (
          <div className="rounded bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
            {statusMessage}
          </div>
        )}
        <div className="flex flex-wrap gap-3">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Assignment title..."
            className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            type="number"
            value={maximumMarks}
            onChange={(e) => setMaximumMarks(Number(e.target.value))}
            className="w-28 rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <button
            type="button"
            onClick={() => void createAndPublish()}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
          >
            Create & Publish
          </button>
        </div>
      </section>

      <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h3 className="font-semibold text-slate-900">Course Assignments</h3>
        {assignments.map((a) => (
          <div
            key={a.id}
            className="flex items-center justify-between rounded-lg border border-slate-200 p-4"
          >
            <div>
              <div className="font-medium text-slate-900">{a.title}</div>
              <div className="text-xs text-slate-500">
                {a.status} • Max {a.maximumMarks} marks • Due {new Date(a.dueAt).toLocaleDateString()}
              </div>
            </div>
            <button
              type="button"
              onClick={() => void openSubmissions(a.id)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
            >
              Review Submissions
            </button>
          </div>
        ))}
      </section>

      {selectedAssignmentId && (
        <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <h3 className="font-semibold text-slate-900">Submission Inbox</h3>
          <div className="grid gap-3 md:grid-cols-3">
            <input
              type="number"
              value={marks}
              onChange={(e) => setMarks(Number(e.target.value))}
              placeholder="Marks"
              className="rounded border border-slate-300 px-3 py-1.5 text-sm"
            />
            <input
              type="text"
              value={feedback}
              onChange={(e) => setFeedback(e.target.value)}
              placeholder="Student-visible feedback"
              className="rounded border border-slate-300 px-3 py-1.5 text-sm"
            />
            <input
              type="text"
              value={privateNotes}
              onChange={(e) => setPrivateNotes(e.target.value)}
              placeholder="Private tutor notes (hidden)"
              className="rounded border border-slate-300 px-3 py-1.5 text-sm"
            />
          </div>
          {submissions.map((sub) => (
            <div
              key={sub.id}
              className="flex items-center justify-between rounded border border-slate-200 p-3 text-sm"
            >
              <div>
                <div className="font-medium">
                  Student {sub.studentId.slice(0, 8)}… (Attempt #{sub.attemptNumber})
                </div>
                <div className="text-xs text-slate-500">
                  {sub.submissionStatus} {sub.isLate ? '• LATE' : ''}
                </div>
                {sub.writtenAnswer && <p className="mt-1 text-slate-700">{sub.writtenAnswer}</p>}
              </div>
              <button
                type="button"
                onClick={() => void evaluate(sub.id)}
                className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white"
              >
                Publish Grade
              </button>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
