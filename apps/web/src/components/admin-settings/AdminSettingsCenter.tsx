'use client';

import {
  Activity,
  BookOpen,
  KeyRound,
  Lock,
  Settings,
  ShieldCheck,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useApi } from '@/components/query';
import { Button, Card, EmptyState, ErrorState, LoadingState, StatCard, cx } from '@/components/ui';
import { api } from '@/lib/api';

export type SettingsSection =
  | 'overview'
  | 'administrators'
  | 'roles'
  | 'security'
  | 'academic'
  | 'audit-logs';

interface OverviewData {
  counts: {
    activeAdmins: number;
    activeRoles: number;
    permissionCount: number;
    activeSessions: number;
    auditLogCount: number;
    academicYearCount: number;
    levelCount: number;
    subjectCount: number;
  };
  securityPosture: {
    passwordHashing: string;
    jwtAccessTtl: string;
    jwtRefreshTtl: string;
    throttleTtlMs: number;
    throttleLimit: number;
  };
}

interface AdminDirectoryData {
  items: Array<{
    id: string;
    name: string;
    email: string | null;
    accountStatus: string;
    roles: Array<{ id: string; code: string; name: string }>;
    createdAt: string;
  }>;
  total: number;
}

interface RoleItem {
  id: string;
  roleKey: string;
  roleName: string;
  description: string | null;
  scopeType: string;
  isSystem: boolean;
  isActive: boolean;
  permissions?: string[];
}

interface SecurityData {
  policy: {
    passwordHashing: string;
    jwtAccessTtl: string;
    jwtRefreshTtl: string;
    rateLimitWindowMs: number;
    rateLimitMaxRequests: number;
    sessionRevocationSupported: boolean;
  };
  activeSessions: Array<{
    id: string;
    userId: string;
    ipAddress: string | null;
    userAgent: string | null;
    createdAt: string;
    expiresAt: string;
  }>;
  recentSecurityEvents: Array<{
    id: string;
    actorUserId: string;
    action: string;
    resourceType: string;
    createdAt: string;
  }>;
}

interface AcademicData {
  academicYears: Array<{
    id: string;
    name: string;
    startDate: string;
    endDate: string;
    isCurrent: boolean;
    status: string;
  }>;
  educationLevels: Array<{ id: string; code: string; name: string; status: string }>;
  subjects: Array<{ id: string; code: string; name: string; status: string }>;
  gradingIntegrityNote: string;
}

interface AuditLogsData {
  items: Array<{
    id: string;
    timestamp: string;
    actorUserId: string;
    actorEmail: string | null;
    action: string;
    resourceType: string;
    resourceId: string | null;
    immutable: boolean;
  }>;
  total: number;
}

const LINKS: Array<{ id: SettingsSection; label: string; href: string }> = [
  { id: 'overview', label: 'General & Overview', href: '/admin/settings' },
  { id: 'administrators', label: 'Administrators', href: '/admin/settings/administrators' },
  { id: 'roles', label: 'Roles & Permissions', href: '/admin/settings/roles' },
  { id: 'security', label: 'Security', href: '/admin/settings/security' },
  { id: 'academic', label: 'Academic Config', href: '/admin/settings/academic' },
  { id: 'audit-logs', label: 'Audit Logs', href: '/admin/settings/audit-logs' },
];

export function AdminSettingsCenter({ section = 'overview' }: { section?: SettingsSection }) {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const overview = useApi<OverviewData>(
    section === 'overview' ? '/api/v1/admin/settings/overview' : null,
  );

  const adminsPath = useMemo(() => {
    if (section !== 'administrators') return null;
    const p = new URLSearchParams({ page: String(page), pageSize: '20' });
    if (search.trim()) p.set('q', search.trim());
    return `/api/v1/admin/settings/administrators?${p.toString()}`;
  }, [section, page, search]);
  const admins = useApi<AdminDirectoryData>(adminsPath);

  const roles = useApi<RoleItem[]>(
    section === 'roles' ? '/api/v1/authorization/roles' : null,
  );
  const security = useApi<SecurityData>(
    section === 'security' ? '/api/v1/admin/settings/security' : null,
  );
  const academic = useApi<AcademicData>(
    section === 'academic' ? '/api/v1/admin/settings/academic' : null,
  );
  const auditPath = useMemo(() => {
    if (section !== 'audit-logs') return null;
    const p = new URLSearchParams({ page: String(page), pageSize: '25' });
    if (search.trim()) p.set('action', search.trim());
    return `/api/v1/admin/settings/audit-logs?${p.toString()}`;
  }, [section, page, search]);
  const auditLogs = useApi<AuditLogsData>(auditPath);

  async function triggerAdminAction(userId: string, action: 'reset-password' | 'revoke-sessions') {
    setBusyId(`${userId}:${action}`);
    setNotice(null);
    try {
      await api(`/api/v1/admin/users/${userId}/${action}`, { method: 'POST' });
      setNotice(
        action === 'reset-password'
          ? 'Password reset link initiated.'
          : 'Active user sessions revoked.',
      );
      await Promise.all([admins.refetch(), security.refetch()]);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Action failed');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">System Settings & Access Governance</h1>
        <p className="text-sm text-slate-600">
          Manage administrator accounts, RBAC roles and permissions, security posture, academic config, and immutable audit logs.
        </p>
      </div>

      <nav className="flex flex-wrap gap-2 border-b border-slate-200 pb-2" aria-label="Settings sections">
        {LINKS.map((item) => (
          <Link
            key={item.id}
            href={item.href}
            className={cx(
              'rounded-lg px-3 py-1.5 text-sm font-semibold transition',
              section === item.id
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
            )}
          >
            {item.label}
          </Link>
        ))}
      </nav>

      {notice && (
        <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-800">
          {notice}
        </div>
      )}

      {section === 'overview' && (
        overview.isLoading ? (
          <LoadingState label="Loading platform settings..." />
        ) : overview.error ? (
          <ErrorState message={overview.error.message} onRetry={() => void overview.refetch()} />
        ) : overview.data ? (
          <div className="space-y-6">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard label="Active Administrators" value={overview.data.counts.activeAdmins} href="/admin/settings/administrators" icon={Users} />
              <StatCard label="Active Roles" value={overview.data.counts.activeRoles} href="/admin/settings/roles" icon={ShieldCheck} />
              <StatCard label="Permissions" value={overview.data.counts.permissionCount} href="/admin/settings/roles" icon={KeyRound} />
              <StatCard label="Active Sessions" value={overview.data.counts.activeSessions} href="/admin/settings/security" icon={Lock} />
              <StatCard label="Audit Log Events" value={overview.data.counts.auditLogCount} href="/admin/settings/audit-logs" icon={Activity} />
              <StatCard label="Academic Years" value={overview.data.counts.academicYearCount} href="/admin/settings/academic" icon={BookOpen} />
              <StatCard label="Education Levels" value={overview.data.counts.levelCount} href="/admin/settings/academic" icon={Settings} />
              <StatCard label="Subjects" value={overview.data.counts.subjectCount} href="/admin/settings/academic" icon={BookOpen} />
            </div>

            <Card title="Authentication & Rate-Limiting Posture">
              <dl className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-5">
                <div>
                  <dt className="text-xs text-slate-500">Password Hashing</dt>
                  <dd className="font-semibold">{overview.data.securityPosture.passwordHashing}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">JWT Access TTL</dt>
                  <dd className="font-semibold">{overview.data.securityPosture.jwtAccessTtl}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">JWT Refresh TTL</dt>
                  <dd className="font-semibold">{overview.data.securityPosture.jwtRefreshTtl}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Throttle Window</dt>
                  <dd className="font-semibold">{overview.data.securityPosture.throttleTtlMs} ms</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Throttle Limit</dt>
                  <dd className="font-semibold">{overview.data.securityPosture.throttleLimit} req</dd>
                </div>
              </dl>
            </Card>
          </div>
        ) : null
      )}

      {section === 'administrators' && (
        <Card
          title="Administrator Directory"
          action={
            <Link href="/admin/users" className="text-xs font-semibold text-blue-700 hover:underline">
              Create / Edit via User Management →
            </Link>
          }
        >
          <div className="mb-4">
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search administrators by name or email..."
              className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
            />
          </div>
          {admins.isLoading ? (
            <LoadingState label="Loading administrators..." />
          ) : admins.error ? (
            <ErrorState message={admins.error.message} onRetry={() => void admins.refetch()} />
          ) : !admins.data || admins.data.items.length === 0 ? (
            <EmptyState title="No administrators found" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-semibold uppercase text-slate-500">
                    <th className="py-2 pr-4">Administrator</th>
                    <th className="py-2 pr-4">Roles</th>
                    <th className="py-2 pr-4">Status</th>
                    <th className="py-2 text-right">Security Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {admins.data.items.map((a) => (
                    <tr key={a.id}>
                      <td className="py-2.5 pr-4">
                        <div className="font-semibold text-slate-900">{a.name}</div>
                        <div className="text-xs text-slate-500">{a.email ?? a.id}</div>
                      </td>
                      <td className="py-2.5 pr-4 text-xs">
                        {a.roles.map((r) => r.code).join(', ')}
                      </td>
                      <td className="py-2.5 pr-4 text-xs font-semibold">{a.accountStatus}</td>
                      <td className="py-2.5 text-right">
                        <div className="flex justify-end gap-2">
                          <Button
                            variant="outline"
                            busy={busyId === `${a.id}:reset-password`}
                            onClick={() => void triggerAdminAction(a.id, 'reset-password')}
                          >
                            Reset Password
                          </Button>
                          <Button
                            variant="outline"
                            busy={busyId === `${a.id}:revoke-sessions`}
                            onClick={() => void triggerAdminAction(a.id, 'revoke-sessions')}
                          >
                            Revoke Sessions
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {section === 'roles' && (
        <Card title="Roles & Permissions Matrix">
          {roles.isLoading ? (
            <LoadingState label="Loading roles..." />
          ) : roles.error ? (
            <ErrorState message={roles.error.message} onRetry={() => void roles.refetch()} />
          ) : !roles.data || roles.data.length === 0 ? (
            <EmptyState title="No roles configured" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-semibold uppercase text-slate-500">
                    <th className="py-2 pr-4">Role</th>
                    <th className="py-2 pr-4">Scope</th>
                    <th className="py-2 pr-4">System Role</th>
                    <th className="py-2 pr-4">Permissions</th>
                    <th className="py-2 text-right">Configure</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {roles.data.map((r) => (
                    <tr key={r.id}>
                      <td className="py-2.5 pr-4">
                        <div className="font-semibold text-slate-900">{r.roleName}</div>
                        <div className="text-xs text-slate-500">{r.roleKey}</div>
                      </td>
                      <td className="py-2.5 pr-4 text-xs">{r.scopeType}</td>
                      <td className="py-2.5 pr-4 text-xs">{r.isSystem ? 'Protected System' : 'Custom'}</td>
                      <td className="py-2.5 pr-4 text-xs">{r.permissions?.length ?? 0} assigned</td>
                      <td className="py-2.5 text-right">
                        <Link
                          href={`/admin/settings/roles/${r.id}`}
                          className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          Manage Matrix
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {section === 'security' && (
        security.isLoading ? (
          <LoadingState label="Loading security configuration..." />
        ) : security.error ? (
          <ErrorState message={security.error.message} onRetry={() => void security.refetch()} />
        ) : security.data ? (
          <div className="space-y-6">
            <Card title="Backend Security Policy">
              <dl className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-3">
                <div>
                  <dt className="text-xs text-slate-500">Password Hashing</dt>
                  <dd className="font-semibold">{security.data.policy.passwordHashing}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">JWT Access / Refresh TTL</dt>
                  <dd className="font-semibold">
                    {security.data.policy.jwtAccessTtl} / {security.data.policy.jwtRefreshTtl}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Rate Limiting</dt>
                  <dd className="font-semibold">
                    {security.data.policy.rateLimitMaxRequests} requests / {security.data.policy.rateLimitWindowMs}ms
                  </dd>
                </div>
              </dl>
            </Card>

            <Card title={`Active Sessions (${security.data.activeSessions.length})`}>
              {security.data.activeSessions.length === 0 ? (
                <EmptyState title="No active sessions" />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[640px] border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 font-semibold uppercase text-slate-500">
                        <th className="py-2 pr-4">User ID</th>
                        <th className="py-2 pr-4">IP Address</th>
                        <th className="py-2 pr-4">Created</th>
                        <th className="py-2">Expires</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {security.data.activeSessions.map((s) => (
                        <tr key={s.id}>
                          <td className="py-2 pr-4 font-mono">{s.userId}</td>
                          <td className="py-2 pr-4">{s.ipAddress ?? '-'}</td>
                          <td className="py-2 pr-4">{new Date(s.createdAt).toLocaleString()}</td>
                          <td className="py-2">{new Date(s.expiresAt).toLocaleString()}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          </div>
        ) : null
      )}

      {section === 'academic' && (
        academic.isLoading ? (
          <LoadingState label="Loading academic configuration..." />
        ) : academic.error ? (
          <ErrorState message={academic.error.message} onRetry={() => void academic.refetch()} />
        ) : academic.data ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              {academic.data.gradingIntegrityNote}
            </div>
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              <Card title={`Academic Years (${academic.data.academicYears.length})`}>
                <ul className="divide-y divide-slate-100 text-xs">
                  {academic.data.academicYears.map((y) => (
                    <li key={y.id} className="flex items-center justify-between py-2">
                      <span className="font-semibold">{y.name}</span>
                      <span>{y.isCurrent ? 'Current' : y.status}</span>
                    </li>
                  ))}
                </ul>
              </Card>
              <Card title={`Education Levels (${academic.data.educationLevels.length})`}>
                <ul className="divide-y divide-slate-100 text-xs">
                  {academic.data.educationLevels.map((l) => (
                    <li key={l.id} className="flex items-center justify-between py-2">
                      <span className="font-semibold">{l.name}</span>
                      <span>{l.code}</span>
                    </li>
                  ))}
                </ul>
              </Card>
              <Card title={`Subjects (${academic.data.subjects.length})`}>
                <ul className="divide-y divide-slate-100 text-xs">
                  {academic.data.subjects.map((s) => (
                    <li key={s.id} className="flex items-center justify-between py-2">
                      <span className="font-semibold">{s.name}</span>
                      <span>{s.code}</span>
                    </li>
                  ))}
                </ul>
              </Card>
            </div>
          </div>
        ) : null
      )}

      {section === 'audit-logs' && (
        <Card title="Immutable Administrative Audit Logs">
          <div className="mb-4">
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Filter by action (e.g. ROLE_PERMISSIONS_UPDATED)..."
              className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
            />
          </div>
          {auditLogs.isLoading ? (
            <LoadingState label="Loading audit logs..." />
          ) : auditLogs.error ? (
            <ErrorState message={auditLogs.error.message} onRetry={() => void auditLogs.refetch()} />
          ) : !auditLogs.data || auditLogs.data.items.length === 0 ? (
            <EmptyState title="No audit log entries found" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 font-semibold uppercase text-slate-500">
                    <th className="py-2 pr-4">Timestamp</th>
                    <th className="py-2 pr-4">Administrator</th>
                    <th className="py-2 pr-4">Action</th>
                    <th className="py-2 pr-4">Resource</th>
                    <th className="py-2">Integrity</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {auditLogs.data.items.map((l) => (
                    <tr key={l.id}>
                      <td className="py-2 pr-4 text-slate-600">
                        {new Date(l.timestamp).toLocaleString()}
                      </td>
                      <td className="py-2 pr-4 font-semibold">{l.actorEmail ?? l.actorUserId}</td>
                      <td className="py-2 pr-4 font-semibold text-blue-700">{l.action}</td>
                      <td className="py-2 pr-4">
                        {l.resourceType} {l.resourceId ? `(${l.resourceId})` : ''}
                      </td>
                      <td className="py-2 text-emerald-700">Immutable</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
