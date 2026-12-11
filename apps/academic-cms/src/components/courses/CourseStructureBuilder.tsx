import React, { useState } from 'react';

export interface TopicNode {
  id: string;
  parentTopicId: string | null;
  topicCode: string;
  topicName: string;
  sequenceOrder: number;
  objectives: Array<{
    id: string;
    code: string;
    objectiveName: string | null;
    learningDomain: string;
    proficiencyLevel: string;
  }>;
}

export interface ChapterNode {
  id: string;
  chapterCode: string;
  chapterName: string;
  sequenceOrder: number;
  topics: TopicNode[];
}

export interface CourseStructureBuilderProps {
  courseTitle: string;
  version: number;
  status: string;
  chapters: ChapterNode[];
  onAddChapter: (name: string) => Promise<void>;
  onAddTopic: (chapterId: string, name: string, parentTopicId?: string) => Promise<void>;
  onReorderChapter: (chapterId: string, newOrder: number) => Promise<void>;
  onPublish: () => Promise<void>;
}

export const CourseStructureBuilder: React.FC<CourseStructureBuilderProps> = ({
  courseTitle,
  version,
  status,
  chapters,
  onAddChapter,
  onAddTopic,
  onReorderChapter,
  onPublish,
}) => {
  const [previewMode, setPreviewMode] = useState(false);
  const [newChapterName, setNewChapterName] = useState('');

  return (
    <div className="space-y-6 p-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">{courseTitle}</h1>
          <p className="text-xs text-slate-500">
            Version {version} · Status: <strong>{status}</strong>
          </p>
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setPreviewMode((v) => !v)}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium"
          >
            {previewMode ? 'Edit Builder' : 'Learner Preview'}
          </button>
          {status !== 'PUBLISHED' && (
            <button
              type="button"
              onClick={onPublish}
              className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white"
            >
              Publish Course
            </button>
          )}
        </div>
      </div>

      {!previewMode && status !== 'PUBLISHED' && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!newChapterName.trim()) return;
            await onAddChapter(newChapterName.trim());
            setNewChapterName('');
          }}
          className="flex gap-2"
        >
          <input
            value={newChapterName}
            onChange={(e) => setNewChapterName(e.target.value)}
            placeholder="New Chapter / Module Name"
            className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <button type="submit" className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white">
            Add Chapter
          </button>
        </form>
      )}

      <div className="space-y-4">
        {chapters.map((ch, idx) => (
          <div key={ch.id} className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">
                {idx + 1}. {ch.chapterName}
              </h2>
              {!previewMode && status !== 'PUBLISHED' && (
                <div className="flex gap-2">
                  {idx > 0 && (
                    <button
                      type="button"
                      onClick={() => onReorderChapter(ch.id, ch.sequenceOrder - 1)}
                      className="rounded border border-slate-300 px-2 py-0.5 text-xs"
                    >
                      Move Up
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onAddTopic(ch.id, `New Topic ${ch.topics.length + 1}`)}
                    className="rounded border border-blue-300 px-2 py-0.5 text-xs text-blue-700"
                  >
                    + Topic
                  </button>
                </div>
              )}
            </div>

            <ul className="ml-4 space-y-2 border-l border-slate-200 pl-3 text-sm">
              {ch.topics.map((t) => (
                <li key={t.id}>
                  <div className="font-medium text-slate-800">{t.topicName}</div>
                  {t.objectives.length > 0 && (
                    <ul className="ml-4 mt-1 list-disc text-xs text-slate-600">
                      {t.objectives.map((lo) => (
                        <li key={lo.id}>
                          [{lo.learningDomain} · {lo.proficiencyLevel}] {lo.objectiveName}
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
};
