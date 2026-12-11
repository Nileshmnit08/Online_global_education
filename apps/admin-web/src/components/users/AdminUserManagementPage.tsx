import React, { useState } from 'react';

export interface AdminUserRow {
  id: string;
  email: string | null;
  mobileNumber: string | null;
  accountStatus: string;
  roles: string[];
  firstName: string | null;
  lastName: string | null;
}

export interface AdminUserManagementProps {
  users: AdminUserRow[];
  onSearch: (filters: { query?: string; role?: string; status?: string }) => Promise<void>;
  onUpdateStatus: (userId: string, status: string) => Promise<void>;
}

export const AdminUserManagementPage: React.FC<AdminUserManagementProps> = ({
  users,
  onSearch,
  onUpdateStatus,
}) => {
  const [query, setQuery] = useState('');
  const [role, setRole] = useState('');
  const [status, setStatus] = useState('');

  const handleFilter = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSearch({
      query: query || undefined,
      role: role || undefined,
      status: status || undefined,
    });
  };

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-slate-900">User Management</h1>

      <form onSubmit={handleFilter} className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 md:grid-cols-4">
        <input
          placeholder="Search email or mobile..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
        <select value={role} onChange={(e) => setRole(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">
          <option value="">All Roles</option>
          <option value="STUDENT">STUDENT</option>
          <option value="PARENT">PARENT</option>
          <option value="TUTOR">TUTOR</option>
          <option value="INSTITUTION_ADMIN">INSTITUTION_ADMIN</option>
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">
          <option value="">All Statuses</option>
          <option value="ACTIVE">ACTIVE</option>
          <option value="SUSPENDED">SUSPENDED</option>
          <option value="LOCKED">LOCKED</option>
          <option value="CLOSED">CLOSED</option>
        </select>
        <button type="submit" className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white">
          Search
        </button>
      </form>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="min-w-full divide-y divide-slate-200 text-sm">
          <thead className="bg-slate-50 text-left text-xs font-semibold uppercase text-slate-600">
            <tr>
              <th className="px-4 py-3">User</th>
              <th className="px-4 py-3">Roles</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Lifecycle Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {users.map((u) => (
              <tr key={u.id}>
                <td className="px-4 py-3">
                  <div className="font-semibold">{u.firstName ?? 'User'} {u.lastName ?? ''}</div>
                  <div className="text-xs text-slate-500">{u.email ?? u.mobileNumber}</div>
                </td>
                <td className="px-4 py-3">{u.roles.join(', ')}</td>
                <td className="px-4 py-3">{u.accountStatus}</td>
                <td className="px-4 py-3">
                  <select
                    value={u.accountStatus}
                    onChange={(e) => onUpdateStatus(u.id, e.target.value)}
                    className="rounded border border-slate-300 px-2 py-1 text-xs"
                  >
                    <option value="ACTIVE">ACTIVE</option>
                    <option value="SUSPENDED">SUSPENDED</option>
                    <option value="LOCKED">LOCKED</option>
                    <option value="CLOSED">CLOSED</option>
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
