import React from 'react';

export interface StudentDashboardData {
  welcome: {
    firstName: string | null;
    lastName: string | null;
    profileCompletionPercentage: number;
    onboardingStatus: string;
  };
  activeContext: {
    enrolmentId: string;
    pathwayName: string;
    educationLevelName: string;
  } | null;
  availableContexts: Array<{
    enrolmentId: string;
    pathwayName: string;
    educationLevelName: string;
  }>;
  activeCourses: Array<{ id: string; courseId: string; status: string }>;
  currentGroups: Array<{ id: string; groupName: string; groupType: string }>;
  enrolledSubjects: Array<{ id: string; subjectId: string }>;
  upcomingEvents: Array<{ id: string; eventName: string; startDatetime: string }>;
  learningProgress: { status: string; percentage: number | null; message: string };
  attendance: { status: string; percentage: number | null; message: string };
}

export interface StudentLearningDashboardProps {
  data: StudentDashboardData;
  onSwitchContext: (enrolmentId: string) => Promise<void>;
}

export const StudentLearningDashboard: React.FC<StudentLearningDashboardProps> = ({
  data,
  onSwitchContext,
}) => (
  <div className="mx-auto max-w-6xl space-y-6 p-6">
    <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          Welcome, {data.welcome.firstName ?? 'Student'}
        </h1>
        <p className="text-xs text-slate-600">
          Profile Completion: <strong>{data.welcome.profileCompletionPercentage}%</strong> · Onboarding: {data.welcome.onboardingStatus}
        </p>
      </div>

      {data.availableContexts.length > 0 && (
        <label className="text-xs font-medium text-slate-700">
          Academic Context:
          <select
            value={data.activeContext?.enrolmentId ?? ''}
            onChange={(e) => onSwitchContext(e.target.value)}
            className="ml-2 rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
          >
            {data.availableContexts.map((ctx) => (
              <option key={ctx.enrolmentId} value={ctx.enrolmentId}>
                {ctx.pathwayName} — {ctx.educationLevelName}
              </option>
            ))}
          </select>
        </label>
      )}
    </div>

    <div className="grid gap-4 md:grid-cols-3">
      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="mb-2 text-base font-bold text-slate-900">Active Courses</h2>
        {data.activeCourses.length === 0 ? (
          <p className="text-sm text-slate-500">No active courses yet. Explore the course catalogue to enrol.</p>
        ) : (
          <ul className="space-y-1 text-sm">
            {data.activeCourses.map((c) => (
              <li key={c.id}>{c.courseId} ({c.status})</li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="mb-2 text-base font-bold text-slate-900">Classrooms & Cohorts</h2>
        {data.currentGroups.length === 0 ? (
          <p className="text-sm text-slate-500">No classroom or cohort assigned yet.</p>
        ) : (
          <ul className="space-y-1 text-sm">
            {data.currentGroups.map((g) => (
              <li key={g.id}>[{g.groupType}] {g.groupName}</li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="mb-2 text-base font-bold text-slate-900">Upcoming Calendar</h2>
        {data.upcomingEvents.length === 0 ? (
          <p className="text-sm text-slate-500">No upcoming events scheduled.</p>
        ) : (
          <ul className="space-y-1 text-sm">
            {data.upcomingEvents.map((e) => (
              <li key={e.id}>{e.eventName}</li>
            ))}
          </ul>
        )}
      </section>
    </div>

    <div className="grid gap-4 md:grid-cols-2">
      <section className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4">
        <h2 className="text-sm font-bold text-slate-800">Learning Progress</h2>
        <p className="mt-1 text-xs text-slate-600">{data.learningProgress.message}</p>
      </section>
      <section className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4">
        <h2 className="text-sm font-bold text-slate-800">Attendance</h2>
        <p className="mt-1 text-xs text-slate-600">{data.attendance.message}</p>
      </section>
    </div>
  </div>
);
