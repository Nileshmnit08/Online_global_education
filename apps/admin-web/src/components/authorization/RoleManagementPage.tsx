import React, { useState } from 'react';

export interface RoleSummary {
  id: string;
  roleKey: string;
  roleName: string;
  description: string | null;
  scopeType: 'PLATFORM' | 'ORGANISATION' | 'INSTITUTION';
  isSystem: boolean;
  isActive: boolean;
  userCount?: number;
}

export interface RoleManagementPageProps {
  roles: RoleSummary[];
  onCreateRole: (input: {
    roleKey: string;
    roleName: string;
    description: string;
    scopeType: 'PLATFORM' | 'ORGANISATION' | 'INSTITUTION';
  }) => Promise<void>;
  onToggleRoleStatus: (roleId: string, isActive: boolean) => Promise<void>;
  onSelectRoleForMatrix: (roleId: string) => void;
}

export const RoleManagementPage: React.FC<RoleManagementPageProps> = ({
  roles,
  onCreateRole,
  onToggleRoleStatus,
  onSelectRoleForMatrix,
}) => {
  const [roleKey, setRoleKey] = useState('');
  const [roleName, setRoleName] = useState('');
  const [description, setDescription] = useState('');
  const [scopeType, setScopeType] = useState<'PLATFORM' | 'ORGANISATION' | 'INSTITUTION'>('PLATFORM');

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    await onCreateRole({ roleKey, roleName, description, scopeType });
    setRoleKey('');
    setRoleName('');
    setDescription('');
  };

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-slate-900">Role Management</h1>

      <form onSubmit={handleCreate} className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 md:grid-cols-4">
        <input
          required
          placeholder="ROLE_KEY"
          value={roleKey}
          onChange={(e) => setRoleKey(e.target.value.toUpperCase())}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
        <input
          required
          placeholder="Display Name"
          value={roleName}
          onChange={(e) => setRoleName(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
        <select
          value={scopeType}
          onChange={(e) => setScopeType(e.target.value as typeof scopeType)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        >
          <option value="PLATFORM">PLATFORM</option>
          <option value="ORGANISATION">ORGANISATION</option>
          <option value="INSTITUTION">INSTITUTION</option>
        </select>
        <button type="submit" className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white">
          Create Role
        </button>
      </form>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="min-w-full divide-y divide-slate-200 text-sm">
          <thead className="bg-slate-50 text-left text-xs font-semibold uppercase text-slate-600">
            <tr>
              <th className="px-4 py-3">Role</th>
              <th className="px-4 py-3">Scope</th>
              <th className="px-4 py-3">Users</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {roles.map((role) => (
              <tr key={role.id}>
                <td className="px-4 py-3">
                  <div className="font-semibold text-slate-900">{role.roleName}</div>
                  <div className="text-xs text-slate-500">{role.roleKey}</div>
                </td>
                <td className="px-4 py-3">{role.scopeType}</td>
                <td className="px-4 py-3">{role.userCount ?? 0}</td>
                <td className="px-4 py-3">{role.isActive ? 'Active' : 'Inactive'}</td>
                <td className="flex gap-2 px-4 py-3">
                  <button
                    type="button"
                    onClick={() => onSelectRoleForMatrix(role.id)}
                    className="rounded border border-slate-300 px-2.5 py-1 text-xs font-medium"
                  >
                    Permissions
                  </button>
                  {!role.isSystem && (
                    <button
                      type="button"
                      onClick={() => onToggleRoleStatus(role.id, !role.isActive)}
                      className="rounded border border-slate-300 px-2.5 py-1 text-xs font-medium"
                    >
                      {role.isActive ? 'Deactivate' : 'Activate'}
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
