import React from 'react';
import { GroupSummary } from '../../../../admin-web/src/components/groups/GroupManagementDashboard';

export interface MyAcademicGroupsViewProps {
  asStudent: GroupSummary[];
  asInstructor: GroupSummary[];
}

export const MyAcademicGroupsView: React.FC<MyAcademicGroupsViewProps> = ({
  asStudent,
  asInstructor,
}) => (
  <div className="mx-auto max-w-4xl space-y-6 p-6">
    {asStudent.length > 0 && (
      <section className="space-y-3">
        <h2 className="text-lg font-bold text-slate-900">My Learning Groups & Classrooms</h2>
        <div className="grid gap-3 md:grid-cols-2">
          {asStudent.map((g) => (
            <div key={g.id} className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="text-xs font-semibold text-blue-700">{g.groupType}</div>
              <div className="font-bold text-slate-900">{g.groupName}</div>
              <div className="text-xs text-slate-500">{g.groupCode}</div>
            </div>
          ))}
        </div>
      </section>
    )}

    {asInstructor.length > 0 && (
      <section className="space-y-3">
        <h2 className="text-lg font-bold text-slate-900">Assigned Teaching Groups</h2>
        <div className="grid gap-3 md:grid-cols-2">
          {asInstructor.map((g) => (
            <div key={g.id} className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="text-xs font-semibold text-emerald-700">{g.groupType}</div>
              <div className="font-bold text-slate-900">{g.groupName}</div>
              <div className="text-xs text-slate-500">Capacity: {g.capacity}</div>
            </div>
          ))}
        </div>
      </section>
    )}
  </div>
);
