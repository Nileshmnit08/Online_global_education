'use client';

import React, { useEffect, useState } from 'react';

export interface CatalogueCourseSummary {
  id: string;
  courseCode: string;
  courseName: string;
  shortDescription: string | null;
  difficultyLevel: string;
  languageCode: string;
  estimatedHours: number;
  subjectName: string | null;
  pathwayName: string | null;
  curriculumName: string | null;
  educationLevelName: string | null;
  publishedVersionNumber: number | null;
  moduleCount: number;
  lessonCount: number;
  previewLessonCount: number;
}

export interface CourseContentPreviewLesson {
  id: string;
  title: string;
  lessonType: string;
  durationMinutes: number;
  isPreview: boolean;
  contentBlocks?: Array<{
    id: string;
    blockType: string;
    title: string | null;
    contentPayload: Record<string, unknown>;
  }>;
}

export interface CourseContentPreviewTree {
  course: CatalogueCourseSummary;
  version: { id: string; versionNumber: number; status: string };
  modules: Array<{
    id: string;
    title: string;
    description: string | null;
    estimatedDurationMinutes: number;
    lessons: CourseContentPreviewLesson[];
  }>;
}

export function CourseCataloguePage({ apiBaseUrl = '/api/v1' }: { apiBaseUrl?: string }) {
  const [courses, setCourses] = useState<CatalogueCourseSummary[]>([]);
  const [search, setSearch] = useState('');
  const [difficulty, setDifficulty] = useState('');
  const [language, setLanguage] = useState('');
  const [selectedTree, setSelectedTree] = useState<CourseContentPreviewTree | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadCatalogue = async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (difficulty) params.set('difficultyLevel', difficulty);
      if (language) params.set('languageCode', language);

      const res = await fetch(`${apiBaseUrl}/courses/catalogue?${params.toString()}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message || 'Failed to load course catalogue');
      setCourses(json?.data?.items ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load courses');
    } finally {
      setLoading(false);
    }
  };

  const openCoursePreview = async (courseId: string) => {
    setError(null);
    try {
      const res = await fetch(`${apiBaseUrl}/courses/${courseId}/content`);
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message || 'Failed to load course outline');
      setSelectedTree(json?.data ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load course outline');
    }
  };

  useEffect(() => {
    void loadCatalogue();
  }, []);

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6">
      <header className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h1 className="text-2xl font-bold text-slate-900">Course Catalogue</h1>
        <p className="mt-1 text-sm text-slate-600">
          Explore structured school, competitive, veterinary, and dairy education courses.
        </p>

        <div className="mt-4 grid gap-3 md:grid-cols-4">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search courses or codes..."
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <select
            value={difficulty}
            onChange={(e) => setDifficulty(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="">All Levels</option>
            <option value="BEGINNER">Beginner</option>
            <option value="INTERMEDIATE">Intermediate</option>
            <option value="ADVANCED">Advanced</option>
          </select>
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="">All Languages</option>
            <option value="en">English</option>
            <option value="hi">Hindi</option>
          </select>
          <button
            type="button"
            onClick={() => void loadCatalogue()}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
          >
            Apply Filters
          </button>
        </div>
      </header>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Loading published courses...
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {courses.map((course) => (
            <article
              key={course.id}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div>
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>{course.pathwayName || 'General Pathway'}</span>
                  <span className="rounded bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
                    {course.difficultyLevel}
                  </span>
                </div>
                <h2 className="mt-2 text-lg font-semibold text-slate-900">{course.courseName}</h2>
                <p className="mt-1 line-clamp-2 text-sm text-slate-600">
                  {course.shortDescription || 'Structured curriculum modules and lessons.'}
                </p>
                <div className="mt-3 flex flex-wrap gap-2 text-xs text-slate-600">
                  {course.subjectName && (
                    <span className="rounded bg-indigo-50 px-2 py-0.5 text-indigo-700">
                      {course.subjectName}
                    </span>
                  )}
                  <span>{course.moduleCount} modules</span>
                  <span>• {course.lessonCount} lessons</span>
                  <span>• {course.estimatedHours}h</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void openCoursePreview(course.id)}
                className="mt-4 w-full rounded-lg border border-indigo-600 px-3 py-2 text-sm font-medium text-indigo-600 hover:bg-indigo-50"
              >
                View Syllabus & Preview ({course.previewLessonCount})
              </button>
            </article>
          ))}
        </div>
      )}

      {selectedTree && (
        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-start justify-between">
            <div>
              <h3 className="text-xl font-bold text-slate-900">{selectedTree.course.courseName}</h3>
              <p className="text-sm text-slate-500">
                Version {selectedTree.version.versionNumber} • {selectedTree.modules.length} Modules
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedTree(null)}
              className="text-sm text-slate-500 hover:text-slate-800"
            >
              Close
            </button>
          </div>

          <div className="mt-4 space-y-4">
            {selectedTree.modules.map((mod, idx) => (
              <div key={mod.id} className="rounded-lg border border-slate-200 p-4">
                <h4 className="font-semibold text-slate-900">
                  Module {idx + 1}: {mod.title}
                </h4>
                {mod.description && <p className="mt-1 text-sm text-slate-600">{mod.description}</p>}
                <ul className="mt-3 space-y-2">
                  {mod.lessons.map((lesson) => (
                    <li
                      key={lesson.id}
                      className="flex items-center justify-between rounded bg-slate-50 px-3 py-2 text-sm"
                    >
                      <span>
                        {lesson.title}{' '}
                        <span className="text-xs text-slate-500">({lesson.lessonType})</span>
                      </span>
                      <span
                        className={`rounded px-2 py-0.5 text-xs font-medium ${
                          lesson.isPreview
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-slate-200 text-slate-700'
                        }`}
                      >
                        {lesson.isPreview ? 'Free Preview' : 'Enrolled Only'}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
