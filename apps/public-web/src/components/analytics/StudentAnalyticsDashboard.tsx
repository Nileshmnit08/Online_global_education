'use client';

import React, { useEffect, useState } from 'react';

interface StudentOverview {
  hasSufficientData: boolean;
  overallPerformanceScore: number | null;
  overallCategory: string;
  courseCompletionPercentage: number | null;
  assignmentSubmissionRate: number | null;
  assignmentAveragePercentage: number | null;
  examinationAveragePercentage: number | null;
  activeLearningDays: number;
  totalLearningMinutes: number;
  dataFreshnessAt: string;
}

interface SubjectMetric {
  subjectId: string;
  subjectName: string;
  assessmentAverage: number | null;
  completedLessons: number;
  totalRequiredLessons: number;
  performanceCategory: string;
}

interface RecommendationItem {
  id: string;
  title: string;
  description: string;
  reason: string;
  priority: string;
}

export function StudentAnalyticsDashboard({
  authToken,
  apiBaseUrl = '/api/v1',
}: {
  authToken: string;
  apiBaseUrl?: string;
}) {
  const [overview, setOverview] = useState<StudentOverview | null>(null);
  const [subjects, setSubjects] = useState<SubjectMetric[]>([]);
  const [recommendations, setRecommendations] = useState<RecommendationItem[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const headers = { Authorization: `Bearer ${authToken}` };
    const load = async () => {
      try {
        const [ovRes, subRes, recRes] = await Promise.all([
          fetch(`${apiBaseUrl}/analytics/students/me/overview`, { headers }),
          fetch(`${apiBaseUrl}/analytics/students/me/subjects`, { headers }),
          fetch(`${apiBaseUrl}/analytics/students/me/recommendations`, { headers }),
        ]);
        const [ovJson, subJson, recJson] = await Promise.all([
          ovRes.json(),
          subRes.json(),
          recRes.json(),
        ]);
        if (!ovRes.ok) throw new Error(ovJson?.error?.message || 'Failed to load overview');
        setOverview(ovJson.data);
        setSubjects(subJson.data ?? []);
        setRecommendations(recJson.data ?? []);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load analytics');
      }
    };
    void load();
  }, [authToken, apiBaseUrl]);

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6">
      <header className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h1 className="text-2xl font-bold text-slate-900">Learning Analytics & Performance</h1>
        {overview && (
          <p className="mt-1 text-xs text-slate-500">
            Data freshness: {new Date(overview.dataFreshnessAt).toLocaleString()}
          </p>
        )}
      </header>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2 text-sm text-rose-700">
          {error}
        </div>
      )}

      {overview && (
        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="text-xs font-medium text-slate-500">Overall Performance</div>
            <div className="mt-2 text-2xl font-bold text-slate-900">
              {overview.hasSufficientData && overview.overallPerformanceScore !== null
                ? `${overview.overallPerformanceScore}%`
                : 'Insufficient Data'}
            </div>
            <div className="mt-1 text-xs text-indigo-700">{overview.overallCategory}</div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="text-xs font-medium text-slate-500">Course Completion</div>
            <div className="mt-2 text-2xl font-bold text-slate-900">
              {overview.courseCompletionPercentage !== null
                ? `${overview.courseCompletionPercentage}%`
                : 'No Courses'}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="text-xs font-medium text-slate-500">Assignment Average</div>
            <div className="mt-2 text-2xl font-bold text-slate-900">
              {overview.assignmentAveragePercentage !== null
                ? `${overview.assignmentAveragePercentage}%`
                : 'Pending'}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="text-xs font-medium text-slate-500">Examination Average</div>
            <div className="mt-2 text-2xl font-bold text-slate-900">
              {overview.examinationAveragePercentage !== null
                ? `${overview.examinationAveragePercentage}%`
                : 'No Exams'}
            </div>
          </div>
        </section>
      )}

      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-slate-900">Subject-Wise Performance</h2>
        {subjects.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">No subject assessment data recorded yet.</p>
        ) : (
          <div className="mt-4 space-y-3">
            {subjects.map((sub) => (
              <div key={sub.subjectId} className="space-y-1">
                <div className="flex justify-between text-sm">
                  <span className="font-medium text-slate-800">{sub.subjectName}</span>
                  <span className="text-slate-600">
                    {sub.assessmentAverage !== null ? `${sub.assessmentAverage}%` : 'N/A'} (
                    {sub.performanceCategory})
                  </span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full bg-indigo-600"
                    style={{ width: `${Math.min(100, sub.assessmentAverage ?? 0)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-slate-900">Recommended Next Actions</h2>
        {recommendations.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">You are on track with no urgent alerts.</p>
        ) : (
          <div className="mt-3 space-y-3">
            {recommendations.map((rec) => (
              <div key={rec.id} className="rounded-lg border border-slate-200 p-4">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-900">{rec.title}</span>
                  <span className="rounded bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">
                    {rec.priority}
                  </span>
                </div>
                <p className="mt-1 text-sm text-slate-700">{rec.description}</p>
                <p className="mt-1 text-xs text-slate-500">Why: {rec.reason}</p>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
