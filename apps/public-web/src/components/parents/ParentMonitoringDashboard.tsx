'use client';

import React, { useEffect, useState } from 'react';

interface ParentMonitoringDashboardProps {
  apiBaseUrl: string;
  accessToken: string;
}

interface ChildOption {
  studentId: string;
  studentName: string;
  relationshipType: string;
  accessStatus: string;
}

interface AcademicContextOption {
  enrolmentId: string;
  pathwayName: string;
  pathwayType: string;
  status: string;
}

interface DashboardHomePayload {
  parentProfile: { displayName?: string | null; firstName?: string | null; timezone?: string | null };
  children: ChildOption[];
  selectedChildId: string | null;
  selectedAcademicContextId: string | null;
  summary: {
    overview: {
      academicContexts?: AcademicContextOption[];
      activeCourses?: Array<{ id: string; courseId: string; status: string }>;
      groups?: Array<{ groupId: string; groupName: string; groupType: string }>;
      status?: string;
    };
    attendance: {
      integrationStatus?: string;
      status?: string;
      attendancePercentage?: number | null;
      totalScheduledSessions?: number | null;
      attendedSessions?: number | null;
      cancelledSessionsExcluded?: number | null;
      lastUpdatedAt?: string | null;
    };
    assignments: {
      integrationStatus?: string;
      status?: string;
      totalAssigned?: number | null;
      pendingCount?: number | null;
      overdueCount?: number | null;
      items?: Array<{ id: string; title: string; dueDate: string; submissionStatus: string }>;
    };
    results: {
      integrationStatus?: string;
      status?: string;
      items?: Array<{
        id: string;
        examinationName: string;
        subjectOrCourse: string;
        obtainedMarks: number;
        maxMarks: number;
        grade: string | null;
      }>;
    };
    learningProgress: {
      integrationStatus?: string;
      status?: string;
      courses?: Array<{
        courseId: string;
        courseName: string;
        courseCompletionPercentage: number | null;
      }>;
    };
    upcomingActivities: {
      integrationStatus?: string;
      status?: string;
      events?: Array<{ id: string; title: string; eventType: string; startDatetime: string; timezone: string }>;
    };
    notifications: { integrationStatus?: string; status?: string; items?: unknown[] };
  } | null;
}

export function ParentMonitoringDashboard({ apiBaseUrl, accessToken }: ParentMonitoringDashboardProps) {
  const [data, setData] = useState<DashboardHomePayload | null>(null);
  const [selectedStudentId, setSelectedStudentId] = useState<string>('');
  const [selectedEnrolmentId, setSelectedEnrolmentId] = useState<string>('');
  const [loading, setLoading] = useState(true);

  const authHeaders = {
    Authorization: `Bearer ${accessToken}`,
    'Content-Type': 'application/json',
  };

  async function fetchDashboard(studentId?: string, enrolmentId?: string) {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (studentId) params.set('studentId', studentId);
      if (enrolmentId) params.set('enrolmentId', enrolmentId);
      const res = await fetch(`${apiBaseUrl}/api/v1/parents/me/dashboard?${params.toString()}`, {
        headers: authHeaders,
      });
      if (res.ok) {
        const json = await res.json();
        const payload: DashboardHomePayload = json.data;
        setData(payload);
        if (payload.selectedChildId) setSelectedStudentId(payload.selectedChildId);
        if (payload.selectedAcademicContextId) setSelectedEnrolmentId(payload.selectedAcademicContextId);
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void fetchDashboard();
  }, []);

  async function handleSelectChild(studentId: string) {
    setSelectedStudentId(studentId);
    setSelectedEnrolmentId('');
    await fetch(`${apiBaseUrl}/api/v1/parents/me/dashboard-preferences`, {
      method: 'PUT',
      headers: authHeaders,
      body: JSON.stringify({ defaultStudentId: studentId, defaultAcademicContextId: null }),
    });
    await fetchDashboard(studentId);
  }

  async function handleSelectContext(enrolmentId: string) {
    setSelectedEnrolmentId(enrolmentId);
    await fetch(`${apiBaseUrl}/api/v1/parents/me/dashboard-preferences`, {
      method: 'PUT',
      headers: authHeaders,
      body: JSON.stringify({
        defaultStudentId: selectedStudentId,
        defaultAcademicContextId: enrolmentId || null,
      }),
    });
    await fetchDashboard(selectedStudentId, enrolmentId);
  }

  if (loading && !data) {
    return <div className="p-6 text-sm text-slate-500">Loading parent monitoring dashboard...</div>;
  }

  const summary = data?.summary;
  const contexts = summary?.overview?.academicContexts ?? [];

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 md:p-6">
      <header className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">
            Welcome, {data?.parentProfile?.displayName ?? data?.parentProfile?.firstName ?? 'Parent'}
          </h1>
          <p className="text-sm text-slate-600">
            Monitor attendance, assignments, published results, and upcoming activities.
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <select
            aria-label="Select Child"
            value={selectedStudentId}
            onChange={(e) => void handleSelectChild(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            {(data?.children ?? [])
              .filter((c) => c.accessStatus === 'ACTIVE')
              .map((c) => (
                <option key={c.studentId} value={c.studentId}>
                  {c.studentName} ({c.relationshipType})
                </option>
              ))}
          </select>

          {contexts.length > 0 && (
            <select
              aria-label="Select Academic Context"
              value={selectedEnrolmentId}
              onChange={(e) => void handleSelectContext(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              {contexts.map((ctx) => (
                <option key={ctx.enrolmentId} value={ctx.enrolmentId}>
                  {ctx.pathwayName} ({ctx.pathwayType})
                </option>
              ))}
            </select>
          )}
        </div>
      </header>

      {!summary ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
          No active linked child selected. Link and verify a student account in Family Management.
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {/* Attendance Card */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-base font-semibold text-slate-900">Attendance Overview</h2>
            {summary.attendance.status === 'RESTRICTED' ? (
              <p className="mt-2 text-sm text-amber-700">Restricted (requires VIEW_ATTENDANCE)</p>
            ) : summary.attendance.integrationStatus === 'NOT_INTEGRATED' ? (
              <p className="mt-2 text-sm text-slate-500">
                Attendance module not yet integrated. No fabricated values shown.
              </p>
            ) : (
              <div className="mt-3 space-y-1 text-sm text-slate-700">
                <p className="text-2xl font-bold text-indigo-700">
                  {summary.attendance.attendancePercentage ?? '—'}%
                </p>
                <p>
                  Attended {summary.attendance.attendedSessions ?? 0} /{' '}
                  {summary.attendance.totalScheduledSessions ?? 0} eligible sessions
                </p>
                <p className="text-xs text-slate-500">
                  Cancelled excluded: {summary.attendance.cancelledSessionsExcluded ?? 0}
                </p>
              </div>
            )}
          </section>

          {/* Assignments Card */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-base font-semibold text-slate-900">Assignment Summary</h2>
            {summary.assignments.status === 'RESTRICTED' ? (
              <p className="mt-2 text-sm text-amber-700">Restricted (requires VIEW_ASSIGNMENTS)</p>
            ) : summary.assignments.integrationStatus === 'NOT_INTEGRATED' ? (
              <p className="mt-2 text-sm text-slate-500">
                Assignment module not yet integrated.
              </p>
            ) : (
              <div className="mt-3 space-y-1 text-sm text-slate-700">
                <p>Total: {summary.assignments.totalAssigned ?? 0}</p>
                <p>Pending: {summary.assignments.pendingCount ?? 0}</p>
                <p className="text-rose-600">Overdue: {summary.assignments.overdueCount ?? 0}</p>
              </div>
            )}
          </section>

          {/* Published Results Card */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-base font-semibold text-slate-900">Published Results</h2>
            {summary.results.status === 'RESTRICTED' ? (
              <p className="mt-2 text-sm text-amber-700">Restricted (requires VIEW_RESULTS)</p>
            ) : summary.results.integrationStatus === 'NOT_INTEGRATED' ? (
              <p className="mt-2 text-sm text-slate-500">
                Examination results module not yet integrated.
              </p>
            ) : (
              <ul className="mt-3 space-y-2 text-sm text-slate-700">
                {(summary.results.items ?? []).map((r) => (
                  <li key={r.id} className="flex justify-between rounded bg-slate-50 p-2">
                    <span>{r.examinationName}</span>
                    <span className="font-medium">
                      {r.obtainedMarks}/{r.maxMarks} {r.grade ? `(${r.grade})` : ''}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Learning Progress Card */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-base font-semibold text-slate-900">Learning Progress</h2>
            {summary.learningProgress.status === 'RESTRICTED' ? (
              <p className="mt-2 text-sm text-amber-700">Restricted (requires VIEW_PROGRESS)</p>
            ) : summary.learningProgress.integrationStatus === 'NOT_INTEGRATED' ? (
              <p className="mt-2 text-sm text-slate-500">
                Learning progress module not yet integrated.
              </p>
            ) : (
              <ul className="mt-3 space-y-2 text-sm">
                {(summary.learningProgress.courses ?? []).map((c) => (
                  <li key={c.courseId} className="rounded bg-slate-50 p-2">
                    <div className="flex justify-between font-medium">
                      <span>{c.courseName}</span>
                      <span>{c.courseCompletionPercentage ?? 0}%</span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Upcoming Calendar Card */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm md:col-span-2">
            <h2 className="text-base font-semibold text-slate-900">Upcoming Academic Activities</h2>
            {(summary.upcomingActivities.events ?? []).length === 0 ? (
              <p className="mt-2 text-sm text-slate-500">No upcoming published academic events.</p>
            ) : (
              <ul className="mt-3 space-y-2 text-sm text-slate-700">
                {(summary.upcomingActivities.events ?? []).map((ev) => (
                  <li key={ev.id} className="flex justify-between rounded bg-slate-50 p-2">
                    <span>
                      {ev.title} ({ev.eventType})
                    </span>
                    <span className="text-xs text-slate-500">
                      {ev.startDatetime} ({ev.timezone})
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
