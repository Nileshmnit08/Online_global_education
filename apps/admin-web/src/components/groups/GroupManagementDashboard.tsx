import React, { useState } from 'react';

export interface GroupSummary {
  id: string;
  groupCode: string;
  groupName: string;
  groupType: 'CLASSROOM' | 'BATCH' | 'COHORT' | 'STUDY_GROUP' | 'ONE_TO_ONE';
  capacity: number;
  activeMembers?: number;
  status: string;
}

export interface GroupManagementDashboardProps {
  groups: GroupSummary[];
  onCreateGroup: (input: {
    groupCode: string;
    groupName: string;
    groupType: GroupSummary['groupType'];
    capacity: number;
  }) => Promise<void>;
  onActivateGroup: (groupId: string) => Promise<void>;
}

export const GroupManagementDashboard: React.FC<GroupManagementDashboardProps> = ({
  groups,
  onCreateGroup,
  onActivateGroup,
}) => {
  const [groupType, setGroupType] = useState<GroupSummary['groupType']>('CLASSROOM');
  const [groupCode, setGroupCode] = useState('');
  const [groupName, setGroupName] = useState('');
  const [capacity, setCapacity] = useState(40);
  const [filterType, setFilterType] = useState('ALL');

  const activeCount = groups.filter((g) => g.status === 'ACTIVE').length;
  const fullCount = groups.filter((g) => g.status === 'FULL').length;
  const filtered = groups.filter(
    (g) => filterType === 'ALL' || g.groupType === filterType,
  );

  return (
    <div className="space-y-6 p-6">
      <h1 className="text-2xl font-bold text-slate-900">Academic Group Management</h1>

      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <div className="rounded-xl border bg-white p-4">
          <div className="text-2xl font-bold text-blue-700">{groups.length}</div>
          <div className="text-xs text-slate-600">Total Groups</div>
        </div>
        <div className="rounded-xl border bg-white p-4">
          <div className="text-2xl font-bold text-emerald-700">{activeCount}</div>
          <div className="text-xs text-slate-600">Active Groups</div>
        </div>
        <div className="rounded-xl border bg-white p-4">
          <div className="text-2xl font-bold text-amber-600">{fullCount}</div>
          <div className="text-xs text-slate-600">Full Groups</div>
        </div>
        <div className="rounded-xl border bg-white p-4">
          <select
            value={filterType}
            onChange={(e) => setFilterType(e.target.value)}
            className="w-full rounded border border-slate-300 px-2 py-1 text-xs"
          >
            <option value="ALL">All Types</option>
            <option value="CLASSROOM">CLASSROOM</option>
            <option value="BATCH">BATCH</option>
            <option value="COHORT">COHORT</option>
            <option value="STUDY_GROUP">STUDY_GROUP</option>
            <option value="ONE_TO_ONE">ONE_TO_ONE</option>
          </select>
        </div>
      </div>

      <form
        onSubmit={async (e) => {
          e.preventDefault();
          await onCreateGroup({
            groupCode,
            groupName,
            groupType,
            capacity: groupType === 'ONE_TO_ONE' ? 1 : capacity,
          });
          setGroupCode('');
          setGroupName('');
        }}
        className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 md:grid-cols-5"
      >
        <select
          value={groupType}
          onChange={(e) => setGroupType(e.target.value as GroupSummary['groupType'])}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        >
          <option value="CLASSROOM">Classroom</option>
          <option value="BATCH">Tutoring Batch</option>
          <option value="COHORT">Professional Cohort</option>
          <option value="STUDY_GROUP">Study Group</option>
          <option value="ONE_TO_ONE">One-to-One</option>
        </select>
        <input
          required
          placeholder="Code (e.g., CLS_10_A)"
          value={groupCode}
          onChange={(e) => setGroupCode(e.target.value.toUpperCase())}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
        <input
          required
          placeholder="Group Name"
          value={groupName}
          onChange={(e) => setGroupName(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
        <input
          type="number"
          min={1}
          disabled={groupType === 'ONE_TO_ONE'}
          value={groupType === 'ONE_TO_ONE' ? 1 : capacity}
          onChange={(e) => setCapacity(Number(e.target.value))}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
        <button type="submit" className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white">
          Create Group
        </button>
      </form>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="min-w-full divide-y divide-slate-200 text-sm">
          <thead className="bg-slate-50 text-left text-xs font-semibold uppercase text-slate-600">
            <tr>
              <th className="px-4 py-3">Group</th>
              <th className="px-4 py-3">Type</th>
              <th className="px-4 py-3">Capacity</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.map((g) => (
              <tr key={g.id}>
                <td className="px-4 py-3">
                  <div className="font-semibold">{g.groupName}</div>
                  <div className="text-xs text-slate-500">{g.groupCode}</div>
                </td>
                <td className="px-4 py-3">{g.groupType}</td>
                <td className="px-4 py-3">
                  {g.activeMembers ?? 0} / {g.capacity}
                </td>
                <td className="px-4 py-3">{g.status}</td>
                <td className="px-4 py-3">
                  {g.status === 'DRAFT' && (
                    <button
                      type="button"
                      onClick={() => onActivateGroup(g.id)}
                      className="rounded bg-emerald-700 px-2.5 py-1 text-xs font-semibold text-white"
                    >
                      Activate
                    </button>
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
