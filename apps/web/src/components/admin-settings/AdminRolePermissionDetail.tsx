'use client';

import { ArrowLeft, Lock } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useApi } from '@/components/query';
import { Button, Card, EmptyState, ErrorState, LoadingState } from '@/components/ui';
import { api } from '@/lib/api';

interface RoleDetail {
  id: string;
  roleKey: string;
  roleName: string;
  description: string | null;
  scopeType: string;
  isSystem: boolean;
  isActive: boolean;
  permissions?: string[];
}

interface PermissionRecord {
  id: string;
  permissionKey: string;
  moduleName: string;
  description: string | null;
}

export function AdminRolePermissionDetail({ roleId }: { roleId: string }) {
  const role = useApi<RoleDetail>(`/api/v1/authorization/roles/${roleId}`);
  const permissions = useApi<PermissionRecord[]>('/api/v1/authorization/permissions');

  const [selected, setSelected] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (role.data?.permissions) {
      setSelected(role.data.permissions);
    }
  }, [role.data]);

  if (role.isLoading || permissions.isLoading) {
    return <LoadingState label="Loading role permission matrix..." />;
  }
  if (role.error) return <ErrorState message={role.error.message} onRetry={() => void role.refetch()} />;
  if (permissions.error) {
    return <ErrorState message={permissions.error.message} onRetry={() => void permissions.refetch()} />;
  }
  if (!role.data) return <EmptyState title="Role not found" />;

  const isProtected = role.data.roleKey === 'SUPER_ADMIN';

  function toggle(key: string) {
    if (isProtected) return;
    setSelected((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
  }

  async function savePermissions() {
    if (isProtected) return;
    setSaving(true);
    setMessage(null);
    try {
      await api(`/api/v1/authorization/roles/${roleId}/permissions`, {
        method: 'PUT',
        body: JSON.stringify({ permissionKeys: selected }),
      });
      setMessage('Permissions updated and permission caches invalidated.');
      await role.refetch();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Failed to update permissions');
    } finally {
      setSaving(false);
    }
  }

  const byModule = new Map<string, PermissionRecord[]>();
  for (const p of permissions.data ?? []) {
    if (!byModule.has(p.moduleName)) byModule.set(p.moduleName, []);
    byModule.get(p.moduleName)!.push(p);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <Link
            href="/admin/settings/roles"
            className="mb-2 inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline"
          >
            <ArrowLeft className="size-3.5" aria-hidden />
            Back to Roles & Permissions
          </Link>
          <h1 className="text-2xl font-bold text-slate-900">
            {role.data.roleName} ({role.data.roleKey})
          </h1>
          <p className="text-sm text-slate-600">{role.data.description ?? 'Role permission matrix'}</p>
        </div>

        {isProtected ? (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800">
            <Lock className="size-3.5" aria-hidden />
            SUPER_ADMIN Permissions Protected
          </span>
        ) : (
          <Button busy={saving} onClick={() => void savePermissions()}>
            Save Permissions
          </Button>
        )}
      </div>

      {message && (
        <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-800">
          {message}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {Array.from(byModule.entries()).map(([moduleName, perms]) => (
          <Card key={moduleName} title={moduleName}>
            <div className="space-y-2">
              {perms.map((p) => (
                <label key={p.id} className="flex items-start gap-2 text-sm">
                  <input
                    type="checkbox"
                    disabled={isProtected}
                    checked={isProtected || selected.includes(p.permissionKey)}
                    onChange={() => toggle(p.permissionKey)}
                    className="mt-1"
                  />
                  <div>
                    <div className="font-semibold text-slate-900">{p.permissionKey}</div>
                    {p.description && <div className="text-xs text-slate-500">{p.description}</div>}
                  </div>
                </label>
              ))}
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
