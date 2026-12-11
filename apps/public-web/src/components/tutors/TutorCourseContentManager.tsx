'use client';

import React, { useState } from 'react';

interface BlockDraft {
  blockType: string;
  title: string;
  text: string;
  sequenceNumber: number;
}

export function TutorCourseContentManager({
  courseId,
  authToken,
  apiBaseUrl = '/api/v1',
}: {
  courseId: string;
  authToken: string;
  apiBaseUrl?: string;
}) {
  const [versionId, setVersionId] = useState('');
  const [moduleTitle, setModuleTitle] = useState('');
  const [moduleId, setModuleId] = useState('');
  const [lessonTitle, setLessonTitle] = useState('');
  const [lessonType, setLessonType] = useState('MIXED');
  const [isPreview, setIsPreview] = useState(false);
  const [blocks, setBlocks] = useState<BlockDraft[]>([
    { blockType: 'RICH_TEXT', title: 'Lesson Overview', text: '', sequenceNumber: 1 },
  ]);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const authHeaders = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${authToken}`,
  };

  const createDraftVersion = async () => {
    setError(null);
    setStatusMessage(null);
    try {
      const res = await fetch(`${apiBaseUrl}/courses/${courseId}/versions`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ changeSummary: 'Tutor content update draft' }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message || 'Failed to create draft version');
      setVersionId(json.data.id);
      setStatusMessage(`Draft version v${json.data.versionNumber} created.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create draft version');
    }
  };

  const createModule = async () => {
    setError(null);
    setStatusMessage(null);
    try {
      const res = await fetch(`${apiBaseUrl}/courses/${courseId}/modules`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          courseVersionId: versionId || undefined,
          title: moduleTitle,
          estimatedDurationMinutes: 45,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message || 'Failed to create module');
      setModuleId(json.data.id);
      setStatusMessage(`Module "${json.data.title}" added.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create module');
    }
  };

  const createLesson = async () => {
    if (!moduleId) {
      setError('Create or select a module first.');
      return;
    }
    setError(null);
    setStatusMessage(null);
    try {
      const res = await fetch(`${apiBaseUrl}/modules/${moduleId}/lessons`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          title: lessonTitle,
          lessonType,
          durationMinutes: 25,
          isPreview,
          contentBlocks: blocks.map((b) => ({
            blockType: b.blockType,
            title: b.title,
            sequenceNumber: b.sequenceNumber,
            contentPayload: { text: b.text },
          })),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message || 'Failed to create lesson');
      setStatusMessage(`Lesson "${json.data.title}" saved with ${blocks.length} content block(s).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create lesson');
    }
  };

  const submitVersionForReview = async () => {
    if (!versionId) {
      setError('Draft version ID is required to submit for review.');
      return;
    }
    setError(null);
    setStatusMessage(null);
    try {
      const res = await fetch(`${apiBaseUrl}/content/${versionId}/submit-review`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ contentType: 'VERSION', notes: 'Ready for academic QA' }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message || 'Failed to submit for review');
      setStatusMessage('Draft submitted for academic review.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit for review');
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Tutor Course Content Studio</h2>
          <p className="text-sm text-slate-600">
            Author draft modules, block-based lessons, and submit versions for publication review.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void createDraftVersion()}
          className="rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white hover:bg-slate-800"
        >
          New Draft Version
        </button>
      </div>

      {statusMessage && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm text-emerald-800">
          {statusMessage}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2 text-sm text-rose-700">
          {error}
        </div>
      )}

      <div className="space-y-3 rounded-lg border border-slate-200 p-4">
        <h3 className="font-semibold text-slate-900">1. Add Module</h3>
        <div className="flex gap-3">
          <input
            type="text"
            value={moduleTitle}
            onChange={(e) => setModuleTitle(e.target.value)}
            placeholder="Module title (e.g., Ruminant Digestive Anatomy)"
            className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <button
            type="button"
            onClick={() => void createModule()}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
          >
            Create Module
          </button>
        </div>
      </div>

      <div className="space-y-3 rounded-lg border border-slate-200 p-4">
        <h3 className="font-semibold text-slate-900">2. Add Lesson & Content Blocks</h3>
        <div className="grid gap-3 md:grid-cols-3">
          <input
            type="text"
            value={lessonTitle}
            onChange={(e) => setLessonTitle(e.target.value)}
            placeholder="Lesson title"
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm md:col-span-2"
          />
          <select
            value={lessonType}
            onChange={(e) => setLessonType(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="MIXED">Mixed</option>
            <option value="VIDEO">Video</option>
            <option value="TEXT">Text</option>
            <option value="DOCUMENT">Document</option>
            <option value="PRACTICE">Practice</option>
          </select>
        </div>
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={isPreview}
            onChange={(e) => setIsPreview(e.target.checked)}
          />
          Allow as free student preview lesson
        </label>

        {blocks.map((block, index) => (
          <div key={index} className="space-y-2 rounded bg-slate-50 p-3">
            <div className="flex gap-2">
              <select
                value={block.blockType}
                onChange={(e) => {
                  const next = [...blocks];
                  next[index].blockType = e.target.value;
                  setBlocks(next);
                }}
                className="rounded border border-slate-300 px-2 py-1 text-xs"
              >
                <option value="RICH_TEXT">Rich Text</option>
                <option value="VIDEO">Video</option>
                <option value="DOCUMENT">Document</option>
                <option value="CODE">Code</option>
                <option value="FORMULA">Formula</option>
              </select>
              <input
                type="text"
                value={block.title}
                onChange={(e) => {
                  const next = [...blocks];
                  next[index].title = e.target.value;
                  setBlocks(next);
                }}
                placeholder="Block heading"
                className="flex-1 rounded border border-slate-300 px-2 py-1 text-xs"
              />
            </div>
            <textarea
              rows={3}
              value={block.text}
              onChange={(e) => {
                const next = [...blocks];
                next[index].text = e.target.value;
                setBlocks(next);
              }}
              placeholder="Lesson block content..."
              className="w-full rounded border border-slate-300 px-2 py-1 text-sm"
            />
          </div>
        ))}

        <div className="flex justify-between">
          <button
            type="button"
            onClick={() =>
              setBlocks([
                ...blocks,
                {
                  blockType: 'TEXT',
                  title: `Section ${blocks.length + 1}`,
                  text: '',
                  sequenceNumber: blocks.length + 1,
                },
              ])
            }
            className="rounded border border-slate-300 px-3 py-1.5 text-sm text-slate-700"
          >
            + Add Content Block
          </button>
          <button
            type="button"
            onClick={() => void createLesson()}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
          >
            Save Lesson
          </button>
        </div>
      </div>

      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => void submitVersionForReview()}
          className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700"
        >
          Submit Version for Academic Review
        </button>
      </div>
    </div>
  );
}
