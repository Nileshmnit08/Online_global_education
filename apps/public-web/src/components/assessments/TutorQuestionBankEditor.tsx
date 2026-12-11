'use client';

import React, { useState } from 'react';

const QUESTION_TYPES = [
  'MCQ_SINGLE',
  'MCQ_MULTIPLE',
  'TRUE_FALSE',
  'SHORT_ANSWER',
  'LONG_ANSWER',
  'NUMERICAL',
  'FILL_BLANK',
  'MATCH_FOLLOWING',
  'ORDERING',
  'IMAGE_BASED',
  'AUDIO_BASED',
  'CASE_STUDY',
  'MATH_EQUATION',
] as const;

export function TutorQuestionBankEditor({
  bankId,
  authToken,
  apiBaseUrl = '/api/v1',
}: {
  bankId: string;
  authToken: string;
  apiBaseUrl?: string;
}) {
  const [questionType, setQuestionType] = useState<(typeof QUESTION_TYPES)[number]>('MCQ_SINGLE');
  const [difficultyLevel, setDifficultyLevel] = useState('MEDIUM');
  const [questionText, setQuestionText] = useState('');
  const [explanation, setExplanation] = useState('');
  const [marks, setMarks] = useState(2);
  const [negativeMarks, setNegativeMarks] = useState(0.5);
  const [optionA, setOptionA] = useState('');
  const [optionB, setOptionB] = useState('');
  const [correctSeq, setCorrectSeq] = useState(1);
  const [numericValue, setNumericValue] = useState(0);
  const [tolerance, setTolerance] = useState(0.01);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const saveQuestion = async () => {
    setError(null);
    setStatusMessage(null);
    try {
      let questionData: Record<string, unknown> = {};
      let options: Array<{ optionText: string; sequenceNumber: number }> | undefined;

      if (questionType === 'MCQ_SINGLE') {
        options = [
          { optionText: optionA, sequenceNumber: 1 },
          { optionText: optionB, sequenceNumber: 2 },
        ];
        questionData = { correctOptionSequence: correctSeq };
      } else if (questionType === 'NUMERICAL') {
        questionData = { correctValue: numericValue, tolerance };
      } else if (questionType === 'TRUE_FALSE') {
        questionData = { correctAnswer: correctSeq === 1 };
      }

      const res = await fetch(`${apiBaseUrl}/question-banks/${bankId}/questions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          questionType,
          difficultyLevel,
          questionText,
          questionData,
          explanation,
          defaultMarks: marks,
          defaultNegativeMarks: negativeMarks,
          options,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message || 'Failed to save question');
      setStatusMessage(`Question saved (${json.data.questionType}, v${json.data.versionNumber}).`);
      setQuestionText('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save question');
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
      <h2 className="text-xl font-bold text-slate-900">Dynamic Question Bank Editor</h2>
      {error && <div className="rounded bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</div>}
      {statusMessage && (
        <div className="rounded bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          {statusMessage}
        </div>
      )}

      <div className="grid gap-3 md:grid-cols-4">
        <select
          value={questionType}
          onChange={(e) => setQuestionType(e.target.value as (typeof QUESTION_TYPES)[number])}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        >
          {QUESTION_TYPES.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        <select
          value={difficultyLevel}
          onChange={(e) => setDifficultyLevel(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        >
          <option value="EASY">EASY</option>
          <option value="MEDIUM">MEDIUM</option>
          <option value="HARD">HARD</option>
          <option value="EXPERT">EXPERT</option>
        </select>
        <input
          type="number"
          value={marks}
          onChange={(e) => setMarks(Number(e.target.value))}
          placeholder="Marks"
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
        <input
          type="number"
          step="0.25"
          value={negativeMarks}
          onChange={(e) => setNegativeMarks(Number(e.target.value))}
          placeholder="Negative marks"
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
      </div>

      <textarea
        rows={3}
        value={questionText}
        onChange={(e) => setQuestionText(e.target.value)}
        placeholder="Enter question prompt..."
        className="w-full rounded-lg border border-slate-300 p-3 text-sm"
      />

      {questionType === 'MCQ_SINGLE' && (
        <div className="grid gap-3 md:grid-cols-3">
          <input
            type="text"
            value={optionA}
            onChange={(e) => setOptionA(e.target.value)}
            placeholder="Option 1"
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            type="text"
            value={optionB}
            onChange={(e) => setOptionB(e.target.value)}
            placeholder="Option 2"
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <select
            value={correctSeq}
            onChange={(e) => setCorrectSeq(Number(e.target.value))}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value={1}>Correct: Option 1</option>
            <option value={2}>Correct: Option 2</option>
          </select>
        </div>
      )}

      {questionType === 'NUMERICAL' && (
        <div className="grid gap-3 md:grid-cols-2">
          <input
            type="number"
            value={numericValue}
            onChange={(e) => setNumericValue(Number(e.target.value))}
            placeholder="Correct numeric value"
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            type="number"
            step="0.01"
            value={tolerance}
            onChange={(e) => setTolerance(Number(e.target.value))}
            placeholder="Tolerance (+/-)"
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
      )}

      <textarea
        rows={2}
        value={explanation}
        onChange={(e) => setExplanation(e.target.value)}
        placeholder="Answer explanation (shown only after result publication)..."
        className="w-full rounded-lg border border-slate-300 p-3 text-sm"
      />

      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => void saveQuestion()}
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
        >
          Save Question to Bank
        </button>
      </div>
    </div>
  );
}
