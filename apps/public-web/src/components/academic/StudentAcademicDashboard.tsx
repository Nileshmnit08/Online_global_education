import React from 'react';

export interface StudentAcademicDashboardProps {
  pathwayName: string;
  academicYear: string | null;
  levelOrClass: string;
  enrolmentStatus: string;
  subjects: string[];
  courses: Array<{ id: string; title: string; status: string }>;
  groups: Array<{ id: string; groupName: string; groupType: string }>;
  upcomingEvents: Array<{ id: string; eventName: string; startDatetime: string }>;
}

export const StudentAcademicDashboard: React.FC<StudentAcademicDashboardProps> = ({
  pathwayName,
  academicYear,
  levelOrClass,
  enrolmentStatus,
  subjects,
  courses,
  groups,
  upcomingEvents,
}) => (
  <div className="mx-auto max-w-5xl space-y-6 p-6">
    <div className="rounded-xl border border-slate-200 bg-white p-5">
      <h1 className="text-2xl font-bold text-slate-900">My Academic Dashboard</h1>
      <p className="mt-1 text-sm text-slate-600">
        {pathwayName} · {levelOrClass}
        {academicYear ? ` · ${academicYear}` : ''} · Status: <strong>{enrolmentStatus}</strong>
      </p>
    </div>

    <div className="grid gap-4 md:grid-cols-2">
      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="mb-2 text-base font-bold text-slate-900">Registered Subjects</h2>
        <ul className="list-disc pl-5 text-sm text-slate-700">
          {subjects.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ul>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="mb-2 text-base font-bold text-slate-900">Classrooms & Cohorts</h2>
        <ul className="space-y-1 text-sm text-slate-700">
          {groups.map((g) => (
            <li key={g.id}>
              <strong>[{g.groupType}]</strong> {g.groupName}
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="mb-2 text-base font-bold text-slate-900">Enrolled Courses</h2>
        <ul className="space-y-1 text-sm text-slate-700">
          {courses.map((c) => (
            <li key={c.id}>
              {c.title} <span className="text-xs text-slate-500">({c.status})</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="mb-2 text-base font-bold text-slate-900">Upcoming Academic Events</h2>
        <ul className="space-y-1 text-sm text-slate-700">
          {upcomingEvents.map((e) => (
            <li key={e.id}>
              {e.eventName} — <span className="text-xs text-slate-500">{e.startDatetime}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  </div>
);
