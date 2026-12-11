'use client';

import React, { useEffect, useState } from 'react';

interface AttemptQuestionItem {
  id: string;
  questionId: string;
  marks: number;
  sequenceNumber: number;
  questionSnapshot: {
    questionType: string;
    questionText: string;
    options?: Array<{ optionText: string; sequenceNumber: number }>;
  };
  answer?: { answerData: Record<string, unknown> } | null;
}

export function StudentExaminationPlayer({
  examId,
  authToken,
  apiBaseUrl = '/api/v1',
}: {
  examId: string;
  authToken: string;
  apiBaseUrl?: string;
}) {
  const [attemptId, setAttemptId] = useState<string | null>(null);
  const [questions, setQuestions] = useState<AttemptQuestionItem[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);
  const [saveStatus, setSaveStatus] = useState<string>('');
  const [submittedResult, setSubmittedResult] = useState<{
    attemptStatus: string;
    marksObtained: number;
    totalMarks: number;
    resultStatus: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const authHeaders = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${authToken}`,
  };

  const startOrResumeExam = async () => {
    setError(null);
    try {
      const res = await fetch(`${apiBaseUrl}/examinations/${examId}/start`, {
        method: 'POST',
        headers: authHeaders,
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message || 'Unable to start exam');
      const data = json.data;
      setAttemptId(data.id);
      setQuestions(data.questions ?? []);
      const diff = Math.max(
        0,
        Math.floor((new Date(data.serverDeadlineAt).getTime() - Date.now()) / 1000),
      );
      setRemainingSeconds(diff);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start examination');
    }
  };

  useEffect(() => {
    if (remainingSeconds === null || remainingSeconds <= 0 || submittedResult) return;
    const timer = setInterval(() => {
      setRemainingSeconds((prev) => (prev !== null && prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [remainingSeconds, submittedResult]);

  const autoSaveAnswer = async (
    questionId: string,
    answerData: Record<string, unknown>,
    markedForReview = false,
  ) => {
    if (!attemptId) return;
    setSaveStatus('Saving...');
    try {
      const res = await fetch(
        `${apiBaseUrl}/examination-attempts/${attemptId}/answers/${questionId}`,
        {
          method: 'PUT',
          headers: authHeaders,
          body: JSON.stringify({ answerData, markedForReview }),
        },
      );
      if (!res.ok) throw new Error('Save failed');
      setSaveStatus('Saved');
    } catch {
      setSaveStatus('Save failed — retry');
    }
  };

  const submitExam = async () => {
    if (!attemptId) return;
    setError(null);
    try {
      const res = await fetch(`${apiBaseUrl}/examination-attempts/${attemptId}/submit`, {
        method: 'POST',
        headers: authHeaders,
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message || 'Submission failed');
      setSubmittedResult(json.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit exam');
    }
  };

  if (submittedResult) {
    return (
      <div className="mx-auto max-w-2xl rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-xl font-bold text-slate-900">Examination Submitted</h2>
        <p className="mt-2 text-sm text-slate-600">
          Status: {submittedResult.attemptStatus} • Result Status: {submittedResult.resultStatus}
        </p>
        {submittedResult.resultStatus === 'PUBLISHED' && (
          <div className="mt-4 rounded-lg bg-emerald-50 p-4 text-emerald-900">
            Score: {submittedResult.marksObtained} / {submittedResult.totalMarks}
          </div>
        )}
      </div>
    );
  }

  if (!attemptId) {
    return (
      <div className="mx-auto max-w-2xl space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-xl font-bold text-slate-900">Examination Instructions</h2>
        <p className="text-sm text-slate-600">
          Your timer is server-controlled. Answers auto-save as you progress and auto-submit when
          the deadline is reached.
        </p>
        {error && <div className="rounded bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</div>}
        <button
          type="button"
          onClick={() => void startOrResumeExam()}
          className="rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-indigo-700"
        >
          Start Examination
        </button>
      </div>
    );
  }

  const current = questions[activeIndex];
  const mins = remainingSeconds !== null ? Math.floor(remainingSeconds / 60) : 0;
  const secs = remainingSeconds !== null ? remainingSeconds % 60 : 0;

  return (
    <div className="mx-auto grid max-w-6xl gap-6 p-6 lg:grid-cols-12">
      <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-8">
        <div className="flex items-center justify-between border-b border-slate-200 pb-3">
          <span className="text-sm font-semibold text-slate-700">
            Question {activeIndex + 1} of {questions.length} ({current?.marks} marks)
          </span>
          <div className="flex items-center gap-3">
            {saveStatus && <span className="text-xs text-slate-500">{saveStatus}</span>}
            <span className="rounded bg-amber-100 px-3 py-1 text-sm font-bold text-amber-900">
              {String(mins).padStart(2, '0')}:{String(secs).padStart(2, '0')}
            </span>
          </div>
        </div>

        {current && (
          <div className="space-y-4">
            <p className="text-base font-medium text-slate-900">
              {current.questionSnapshot.questionText}
            </p>
            {(current.questionSnapshot.options ?? []).map((opt) => (
              <label
                key={opt.sequenceNumber}
                className="flex cursor-pointer items-center gap-3 rounded-lg border border-slate-200 p-3 hover:bg-slate-50"
              >
                <input
                  type="radio"
                  name={`q-${current.questionId}`}
                  onChange={() =>
                    void autoSaveAnswer(current.questionId, {
                      selectedOptionSequence: opt.sequenceNumber,
                    })
                  }
                />
                <span className="text-sm text-slate-800">{opt.optionText}</span>
              </label>
            ))}
          </div>
        )}

        <div className="flex justify-between border-t border-slate-200 pt-4">
          <button
            type="button"
            disabled={activeIndex === 0}
            onClick={() => setActiveIndex((i) => i - 1)}
            className="rounded border border-slate-300 px-3 py-1.5 text-sm disabled:opacity-40"
          >
            Previous
          </button>
          <button
            type="button"
            disabled={activeIndex >= questions.length - 1}
            onClick={() => setActiveIndex((i) => i + 1)}
            className="rounded border border-slate-300 px-3 py-1.5 text-sm disabled:opacity-40"
          >
            Next
          </button>
        </div>
      </div>

      <aside className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm lg:col-span-4">
        <h3 className="text-sm font-semibold text-slate-900">Question Palette</h3>
        <div className="grid grid-cols-5 gap-2">
          {questions.map((q, idx) => (
            <button
              key={q.id}
              type="button"
              onClick={() => setActiveIndex(idx)}
              className={`rounded border py-1.5 text-xs font-medium ${
                idx === activeIndex
                  ? 'border-indigo-600 bg-indigo-50 text-indigo-700'
                  : 'border-slate-300 text-slate-700'
              }`}
            >
              {idx + 1}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => void submitExam()}
          className="w-full rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-emerald-700"
        >
          Submit Examination
        </button>
      </aside>
    </div>
  );
}
