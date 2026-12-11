import React from 'react';

export interface PermissionItem {
  id: string;
  permissionKey: string;
  module: string;
  resource: string;
  action: string;
}

export interface PermissionMatrixProps {
  permissions: PermissionItem[];
  assignedKeys: string[];
  onTogglePermission: (permissionKey: string) => void;
  onSave: () => Promise<void>;
}

const ACTIONS = ['view', 'create', 'update', 'delete', 'evaluate', 'approve', 'refund', 'manage'];

export const PermissionMatrix: React.FC<PermissionMatrixProps> = ({
  permissions,
  assignedKeys,
  onTogglePermission,
  onSave,
}) => {
  const modules = Array.from(new Set(permissions.map((p) => p.module))).sort();

  return (
    <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold text-slate-900">Dynamic Permission Matrix</h2>
        <button
          type="button"
          onClick={onSave}
          className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white"
        >
          Save Permissions
        </button>
      </div>

      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-slate-200 text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-600">
            <tr>
              <th className="px-3 py-2 text-left">Module</th>
              {ACTIONS.map((a) => (
                <th key={a} className="px-3 py-2 text-center">
                  {a}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {modules.map((mod) => (
              <tr key={mod}>
                <td className="px-3 py-2 font-medium capitalize text-slate-800">{mod}</td>
                {ACTIONS.map((act) => {
                  const perm = permissions.find((p) => p.module === mod && p.action === act);
                  if (!perm) {
                    return (
                      <td key={act} className="px-3 py-2 text-center text-slate-300">
                        —
                      </td>
                    );
                  }
                  const checked = assignedKeys.includes(perm.permissionKey);
                  return (
                    <td key={act} className="px-3 py-2 text-center">
                      <input
                        type="checkbox"
                        aria-label={`${mod} ${act}`}
                        checked={checked}
                        onChange={() => onTogglePermission(perm.permissionKey)}
                      />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
