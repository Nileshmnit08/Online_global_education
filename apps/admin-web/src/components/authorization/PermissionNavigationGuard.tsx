import React from 'react';

export interface NavItem {
  label: string;
  href: string;
  requiredPermission?: string;
}

export function filterNavByPermissions(
  items: NavItem[],
  userPermissions: string[],
): NavItem[] {
  if (userPermissions.includes('*')) return items;
  return items.filter(
    (item) => !item.requiredPermission || userPermissions.includes(item.requiredPermission),
  );
}

export interface PermissionRouteGuardProps {
  requiredPermission: string;
  userPermissions: string[];
  fallback?: React.ReactNode;
  children: React.ReactNode;
}

export const PermissionRouteGuard: React.FC<PermissionRouteGuardProps> = ({
  requiredPermission,
  userPermissions,
  fallback = <div role="alert" className="p-6 text-sm text-red-600">Access denied.</div>,
  children,
}) => {
  const allowed =
    userPermissions.includes('*') || userPermissions.includes(requiredPermission);
  return <>{allowed ? children : fallback}</>;
};

export interface RoleContextSwitcherProps {
  roles: { roleKey: string; roleName: string }[];
  activeRoleKey: string | null;
  onSwitchRole: (roleKey: string) => void;
}

export const RoleContextSwitcher: React.FC<RoleContextSwitcherProps> = ({
  roles,
  activeRoleKey,
  onSwitchRole,
}) => {
  if (roles.length <= 1) return null;
  return (
    <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700">
      Active Role:
      <select
        value={activeRoleKey ?? ''}
        onChange={(e) => onSwitchRole(e.target.value)}
        className="rounded border border-slate-300 px-2 py-1 text-xs"
      >
        {roles.map((r) => (
          <option key={r.roleKey} value={r.roleKey}>
            {r.roleName}
          </option>
        ))}
      </select>
    </label>
  );
};
