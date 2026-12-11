'use client';

import React, { useEffect, useState } from 'react';

export interface EnrolledCourseProgressCard {
  courseId: string;
  courseCode: string;
  courseName: string;
  shortDescription: string | null;
  languageCode: string;
  difficultyLevel: string;
  totalModules: number;
  totalRequiredLessons: number;
  completedLessons: number;
  progressPercentage: number;
  courseStatus: 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED';
  lastAccessedLessonId: string | null;
  lastAccessedAt: string | null;
}

export function StudentLearningDashboard({
  authToken,
  apiBaseUrl = '/api/v1',
  onOpenCourse,
}: {
  authToken: string;
  apiBaseUrl?: string;
  onOpenCourse?: (courseId: string) => void;
}) {
  const [courses, setCourses] = useState<EnrolledCourseProgressCard[]>([]);
  const [avgProgress, setAvgProgress] = useState(0);
  const [filter, setFilter] = useState<'ALL' | 'IN_PROGRESS' | 'COMPLETED'>('ALL');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`${apiBaseUrl}/learning/progress/summary`, {
          headers: { Authorization: `Bearer ${authToken}` },
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json?.error?.message || 'Failed to load learning progress');
        setCourses(json?.data?.courses ?? []);
        setAvgProgress(json?.data?.averageProgressPercentage ?? 0);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load dashboard');
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, [authToken, apiBaseUrl]);

  const filtered = courses.filter((c) => (filter === 'ALL' ? true : c.courseStatus === filter));
  const continueTarget = courses.find((c) => c.courseStatus === 'IN_PROGRESS') ?? courses[0];

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6">
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">My Learning Dashboard</h1>
            <p className="text-sm text-slate-600">
              Overall required-lesson progress across enrolled courses: {avgProgress}%
            </p>
          </div>
          {continueTarget && (
            <button
              type="button"
              onClick={() => onOpenCourse?.(continueTarget.courseId)}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
            >
              Continue Learning: {continueTarget.courseName}
            </button>
          )}
        </div>

        <div className="mt-4 flex gap-2">
          {(['ALL', 'IN_PROGRESS', 'COMPLETED'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
                filter === tab
                  ? 'bg-slate-900 text-white'
                  : 'border border-slate-300 text-slate-700 hover:bg-slate-50'
              }`}
            >
              {tab.replace('_', ' ')}
            </button>
          ))}
        </div>
      </section>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Loading your enrolled courses...
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map((course) => (
            <article
              key={course.courseId}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div>
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>{course.courseCode}</span>
                  <span className="rounded bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
                    {course.courseStatus.replace('_', ' ')}
                  </span>
                </div>
                <h2 className="mt-2 text-lg font-semibold text-slate-900">{course.courseName}</h2>
                <p className="mt-1 text-xs text-slate-500">
                  {course.totalModules} modules • {course.completedLessons}/
                  {course.totalRequiredLessons} required lessons
                </p>
                <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full bg-indigo-600 transition-all"
                    style={{ width: `${Math.min(100, course.progressPercentage)}%` }}
                  />
                </div>
                <div className="mt-1 text-right text-xs font-medium text-indigo-700">
                  {course.progressPercentage}% complete
                </div>
              </div>
              <button
                type="button"
                onClick={() => onOpenCourse?.(course.courseId)}
                className="mt-4 w-full rounded-lg border border-indigo-600 px-3 py-2 text-sm font-medium text-indigo-600 hover:bg-indigo-50"
              >
                {course.courseStatus === 'NOT_STARTED' ? 'Start Course' : 'Resume Course'}
              </button>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
