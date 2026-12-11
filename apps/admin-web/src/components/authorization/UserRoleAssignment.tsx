import React, { useState } from 'react';
import { RoleSummary } from './RoleManagementPage';

export interface UserRoleItem {
  id: string;
  roleId: string;
  roleKey: string;
  roleName: string;
  scopeType: string;
  institutionId: string | null;
  status: string;
  expiresAt: string | null;
}

export interface UserRoleAssignmentProps {
  userId: string;
  availableRoles: RoleSummary[];
  assignedRoles: UserRoleItem[];
  onAssignRole: (input: {
    roleId: string;
    scopeType: 'PLATFORM' | 'ORGANISATION' | 'INSTITUTION';
    institutionId?: string;
    expiresAt?: string;
  }) => Promise<void>;
  onRevokeRole: (roleId: string) => Promise<void>;
}

export const UserRoleAssignment: React.FC<UserRoleAssignmentProps> = ({
  availableRoles,
  assignedRoles,
  onAssignRole,
  onRevokeRole,
}) => {
  const [roleId, setRoleId] = useState(availableRoles[0]?.id ?? '');
  const [scopeType, setScopeType] = useState<'PLATFORM' | 'ORGANISATION' | 'INSTITUTION'>('PLATFORM');
  const [institutionId, setInstitutionId] = useState('');
  const [expiresAt, setExpiresAt] = useState('');

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    await onAssignRole({
      roleId,
      scopeType,
      institutionId: institutionId || undefined,
      expiresAt: expiresAt || undefined,
    });
  };

  return (
    <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4">
      <h2 className="text-lg font-bold text-slate-900">User Role Assignments</h2>

      <form onSubmit={handleAssign} className="grid gap-3 md:grid-cols-4">
        <select
          value={roleId}
          onChange={(e) => setRoleId(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        >
          {availableRoles.map((r) => (
            <option key={r.id} value={r.id}>
              {r.roleName} ({r.roleKey})
            </option>
          ))}
        </select>

        <select
          value={scopeType}
          onChange={(e) => setScopeType(e.target.value as typeof scopeType)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        >
          <option value="PLATFORM">PLATFORM</option>
          <option value="ORGANISATION">ORGANISATION</option>
          <option value="INSTITUTION">INSTITUTION</option>
        </select>

        <input
          placeholder="Institution ID (optional)"
          value={institutionId}
          onChange={(e) => setInstitutionId(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />

        <input
          type="date"
          value={expiresAt}
          onChange={(e) => setExpiresAt(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />

        <button type="submit" className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white md:col-span-4">
          Assign Role
        </button>
      </form>

      <ul className="divide-y divide-slate-100">
        {assignedRoles.map((item) => (
          <li key={item.id} className="flex items-center justify-between py-2 text-sm">
            <div>
              <span className="font-semibold">{item.roleName}</span>{' '}
              <span className="text-xs text-slate-500">
                [{item.scopeType}] {item.status}
              </span>
            </div>
            {item.status === 'ACTIVE' && (
              <button
                type="button"
                onClick={() => onRevokeRole(item.roleId)}
                className="rounded border border-red-300 px-2.5 py-1 text-xs font-medium text-red-700"
              >
                Revoke
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
};
