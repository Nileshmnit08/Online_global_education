import React from 'react';

export interface EnrolmentRow {
  id: string;
  enrolmentNumber: string;
  studentId: string;
  enrolmentType: string;
  status: 'PENDING' | 'ACTIVE' | 'COMPLETED' | 'WITHDRAWN';
}

export interface InstitutionEnrolmentDashboardProps {
  enrolments: EnrolmentRow[];
  onApprove: (id: string) => Promise<void>;
  onReject: (id: string) => Promise<void>;
}

export const InstitutionEnrolmentDashboard: React.FC<InstitutionEnrolmentDashboardProps> = ({
  enrolments,
  onApprove,
  onReject,
}) => {
  const pendingCount = enrolments.filter((e) => e.status === 'PENDING').length;
  const activeCount = enrolments.filter((e) => e.status === 'ACTIVE').length;

  return (
    <div className="space-y-6 p-6">
      <h1 className="text-2xl font-bold text-slate-900">Institution Enrolments</h1>

      <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
        <div className="rounded-xl border bg-white p-4">
          <div className="text-2xl font-bold text-blue-700">{enrolments.length}</div>
          <div className="text-xs text-slate-600">Total Enrolments</div>
        </div>
        <div className="rounded-xl border bg-white p-4">
          <div className="text-2xl font-bold text-amber-600">{pendingCount}</div>
          <div className="text-xs text-slate-600">Pending Approvals</div>
        </div>
        <div className="rounded-xl border bg-white p-4">
          <div className="text-2xl font-bold text-emerald-700">{activeCount}</div>
          <div className="text-xs text-slate-600">Active Students</div>
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="min-w-full divide-y divide-slate-200 text-sm">
          <thead className="bg-slate-50 text-left text-xs font-semibold uppercase text-slate-600">
            <tr>
              <th className="px-4 py-3">Enrolment #</th>
              <th className="px-4 py-3">Type</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {enrolments.map((e) => (
              <tr key={e.id}>
                <td className="px-4 py-3 font-medium">{e.enrolmentNumber}</td>
                <td className="px-4 py-3">{e.enrolmentType}</td>
                <td className="px-4 py-3">{e.status}</td>
                <td className="flex gap-2 px-4 py-3">
                  {e.status === 'PENDING' && (
                    <>
                      <button
                        type="button"
                        onClick={() => onApprove(e.id)}
                        className="rounded bg-emerald-700 px-2.5 py-1 text-xs font-semibold text-white"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => onReject(e.id)}
                        className="rounded border border-red-300 px-2.5 py-1 text-xs font-medium text-red-700"
                      >
                        Reject
                      </button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
