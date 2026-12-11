'use client';

import React, { useEffect, useState } from 'react';

interface OutlineLesson {
  id: string;
  title: string;
  lessonType: string;
  durationMinutes: number;
  isMandatory: boolean;
  progress?: {
    lessonStatus: string;
    progressPercentage: number;
    lastVideoPositionSeconds: number;
    lastDocumentPage: number;
  } | null;
}

interface OutlineModule {
  id: string;
  title: string;
  lessons: OutlineLesson[];
}

interface DeliveredLessonPayload {
  lesson: OutlineLesson & { description?: string | null };
  contentBlocks: Array<{
    id: string;
    blockType: string;
    title: string | null;
    contentPayload: Record<string, unknown>;
  }>;
  resources: Array<{
    id: string;
    resourceId: string;
    isDownloadable: boolean;
    signedUrl: string | null;
    resource?: { title: string; resourceType: string; externalUrl?: string | null };
    videoPlayback?: {
      playbackUrl: string;
      resumePositionSeconds: number;
      supportsSpeedControl: boolean;
    } | null;
  }>;
}

export function CourseLearningPlayerPage({
  courseId,
  authToken,
  apiBaseUrl = '/api/v1',
}: {
  courseId: string;
  authToken: string;
  apiBaseUrl?: string;
}) {
  const [courseTitle, setCourseTitle] = useState('Course Player');
  const [modules, setModules] = useState<OutlineModule[]>([]);
  const [activeLesson, setActiveLesson] = useState<DeliveredLessonPayload | null>(null);
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const authHeaders = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${authToken}`,
  };

  const loadOutlineAndContinue = async () => {
    setError(null);
    try {
      const [outlineRes, contRes] = await Promise.all([
        fetch(`${apiBaseUrl}/learning/courses/${courseId}/outline`, { headers: authHeaders }),
        fetch(`${apiBaseUrl}/learning/courses/${courseId}/continue`, { headers: authHeaders }),
      ]);
      const [outlineJson, contJson] = await Promise.all([outlineRes.json(), contRes.json()]);
      if (!outlineRes.ok) throw new Error(outlineJson?.error?.message || 'Failed to load outline');

      setCourseTitle(outlineJson.data.course.courseName);
      setModules(outlineJson.data.modules ?? []);

      const targetLessonId = contJson?.data?.resumeLesson?.id;
      if (targetLessonId) {
        await openLesson(targetLessonId);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load course');
    }
  };

  const openLesson = async (lessonId: string) => {
    setError(null);
    try {
      await fetch(`${apiBaseUrl}/learning/lessons/${lessonId}/start`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ deviceId: 'web-browser' }),
      });
      const res = await fetch(`${apiBaseUrl}/learning/lessons/${lessonId}`, {
        headers: authHeaders,
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message || 'Failed to open lesson');
      setActiveLesson(json.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to open lesson');
    }
  };

  const markLessonComplete = async () => {
    if (!activeLesson) return;
    setError(null);
    setStatusMessage(null);
    const eventId = `web-complete-${activeLesson.lesson.id}-${Date.now()}`;
    try {
      const res = await fetch(
        `${apiBaseUrl}/learning/lessons/${activeLesson.lesson.id}/complete`,
        {
          method: 'POST',
          headers: authHeaders,
          body: JSON.stringify({
            eventId,
            deviceId: 'web-browser',
            occurredAt: new Date().toISOString(),
            confirmedCompletion: true,
          }),
        },
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message || 'Could not complete lesson');
      setStatusMessage(
        `Lesson completed! Course progress: ${json.data.courseProgress.progressPercentage}%`,
      );
      await loadOutlineAndContinue();
    } catch (err) {
      setPendingSyncCount((c) => c + 1);
      setError(err instanceof Error ? err.message : 'Queued offline for retry');
    }
  };

  useEffect(() => {
    void loadOutlineAndContinue();
  }, [courseId]);

  const flatLessons = modules.flatMap((m) => m.lessons);
  const currentIdx = activeLesson
    ? flatLessons.findIndex((l) => l.id === activeLesson.lesson.id)
    : -1;
  const prevLesson = currentIdx > 0 ? flatLessons[currentIdx - 1] : null;
  const nextLesson =
    currentIdx >= 0 && currentIdx < flatLessons.length - 1 ? flatLessons[currentIdx + 1] : null;

  return (
    <div className="mx-auto grid max-w-7xl gap-6 p-6 lg:grid-cols-12">
      {/* Left Sidebar: Modules & Lessons */}
      <aside className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm lg:col-span-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-slate-900">{courseTitle}</h2>
          {pendingSyncCount > 0 && (
            <span className="rounded bg-amber-100 px-2 py-0.5 text-xs text-amber-800">
              {pendingSyncCount} pending sync
            </span>
          )}
        </div>

        <div className="space-y-3">
          {modules.map((mod, mIdx) => (
            <details key={mod.id} open className="rounded-lg border border-slate-200 p-3">
              <summary className="cursor-pointer text-sm font-semibold text-slate-900">
                Module {mIdx + 1}: {mod.title}
              </summary>
              <ul className="mt-2 space-y-1">
                {mod.lessons.map((lesson) => {
                  const isCurrent = activeLesson?.lesson.id === lesson.id;
                  const status = lesson.progress?.lessonStatus ?? 'NOT_STARTED';
                  return (
                    <li key={lesson.id}>
                      <button
                        type="button"
                        onClick={() => void openLesson(lesson.id)}
                        className={`flex w-full items-center justify-between rounded px-2 py-1.5 text-left text-xs ${
                          isCurrent
                            ? 'bg-indigo-50 font-semibold text-indigo-700'
                            : 'text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <span>
                          {lesson.title}
                          {!lesson.isMandatory && (
                            <span className="ml-1 text-[10px] text-slate-400">(Optional)</span>
                          )}
                        </span>
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px]">
                          {status}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </details>
          ))}
        </div>
      </aside>

      {/* Right Panel: Responsive Lesson Player */}
      <main className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-8">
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

        {activeLesson ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
              <div>
                <span className="text-xs font-medium uppercase text-indigo-600">
                  {activeLesson.lesson.lessonType}
                </span>
                <h1 className="text-xl font-bold text-slate-900">{activeLesson.lesson.title}</h1>
              </div>
              <button
                type="button"
                onClick={() => void markLessonComplete()}
                className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700"
              >
                Mark Lesson Complete
              </button>
            </div>

            {activeLesson.lesson.description && (
              <p className="text-sm text-slate-600">{activeLesson.lesson.description}</p>
            )}

            <div className="space-y-4">
              {activeLesson.contentBlocks.map((block) => (
                <div key={block.id} className="rounded-lg bg-slate-50 p-4">
                  {block.title && (
                    <h3 className="text-sm font-semibold text-slate-800">{block.title}</h3>
                  )}
                  <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">
                    {String(block.contentPayload.text ?? block.contentPayload.html ?? '')}
                  </p>
                </div>
              ))}
            </div>

            {activeLesson.resources.length > 0 && (
              <section className="space-y-2 border-t border-slate-200 pt-4">
                <h3 className="text-sm font-semibold text-slate-900">Lesson Resources</h3>
                {activeLesson.resources.map((res) => (
                  <div
                    key={res.id}
                    className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  >
                    <span>
                      {res.resource?.title ?? 'Resource'}{' '}
                      <span className="text-xs text-slate-500">
                        ({res.resource?.resourceType ?? 'FILE'})
                      </span>
                    </span>
                    {res.signedUrl && (
                      <a
                        href={res.signedUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-xs font-medium text-indigo-600 hover:underline"
                      >
                        {res.isDownloadable ? 'Download (Signed)' : 'Preview (Signed)'}
                      </a>
                    )}
                  </div>
                ))}
              </section>
            )}

            <div className="flex justify-between border-t border-slate-200 pt-4">
              <button
                type="button"
                disabled={!prevLesson}
                onClick={() => prevLesson && void openLesson(prevLesson.id)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm disabled:opacity-40"
              >
                ← Previous Lesson
              </button>
              <button
                type="button"
                disabled={!nextLesson}
                onClick={() => nextLesson && void openLesson(nextLesson.id)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm disabled:opacity-40"
              >
                Next Lesson →
              </button>
            </div>
          </>
        ) : (
          <p className="text-sm text-slate-500">Select a lesson from the module list to start.</p>
        )}
      </main>
    </div>
  );
}
