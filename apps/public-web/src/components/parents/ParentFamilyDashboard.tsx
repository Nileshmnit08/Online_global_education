'use client';

import React, { useEffect, useState } from 'react';

interface ChildSummary {
  relationshipId: string;
  studentId: string;
  relationshipType: string;
  isPrimaryGuardian: boolean;
  accessStatus: string;
  studentName: string;
  enrolmentCount: number;
  grantedPermissions: string[];
}

interface ChildDashboardData {
  relationship: {
    id: string;
    relationshipType: string;
    isPrimaryGuardian: boolean;
    accessStatus: string;
  };
  grantedPermissions: string[];
  studentProfile: {
    displayName?: string;
    academicStatus?: string;
    restricted?: boolean;
    requiredPermission?: string;
  };
  academics: {
    enrolments?: Array<{ id: string; pathwayName: string; pathwayType: string; status: string }>;
    activeCourses?: Array<{ id: string; courseId: string; status: string }>;
    groups?: Array<{ groupId: string; groupName: string; groupType: string }>;
    restricted?: boolean;
    requiredPermission?: string;
  };
  attendance: { status: string; percentage?: number | null; requiredPermission?: string };
  assignments: { status: string; items?: unknown[]; requiredPermission?: string; totalAssigned?: number; pendingCount?: number };
  results: { status: string; items?: unknown[]; requiredPermission?: string };
  learningProgress: { status: string; percentage?: number | null; requiredPermission?: string };
  financialInfo: { status: string; invoices?: unknown[]; requiredPermission?: string };
}

interface ParentFamilyDashboardProps {
  apiBaseUrl: string;
  accessToken: string;
}

export function ParentFamilyDashboard({ apiBaseUrl, accessToken }: ParentFamilyDashboardProps) {
  const [children, setChildren] = useState<ChildSummary[]>([]);
  const [selectedStudentId, setSelectedStudentId] = useState<string>('');
  const [dashboard, setDashboard] = useState<ChildDashboardData | null>(null);
  const [targetEmail, setTargetEmail] = useState('');
  const [relationshipType, setRelationshipType] = useState('MOTHER');
  const [inviteMessage, setInviteMessage] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'DASHBOARD' | 'FAMILY' | 'CONSENT'>('DASHBOARD');
  const [loading, setLoading] = useState(true);

  const authHeaders = {
    Authorization: `Bearer ${accessToken}`,
    'Content-Type': 'application/json',
  };

  async function loadChildren() {
    setLoading(true);
    try {
      const res = await fetch(`${apiBaseUrl}/api/v1/parents/me/children`, { headers: authHeaders });
      if (res.ok) {
        const json = await res.json();
        const list: ChildSummary[] = json.data?.children ?? [];
        setChildren(list);
        const firstActive = list.find((c) => c.accessStatus === 'ACTIVE') ?? list[0];
        if (firstActive && !selectedStudentId) {
          setSelectedStudentId(firstActive.studentId);
        }
      }
    } finally {
      setLoading(false);
    }
  }

  async function loadChildDashboard(studentId: string) {
    const res = await fetch(`${apiBaseUrl}/api/v1/parents/me/children/${studentId}/dashboard`, {
      headers: authHeaders,
    });
    if (res.ok) {
      const json = await res.json();
      setDashboard(json.data ?? null);
    } else {
      setDashboard(null);
    }
  }

  useEffect(() => {
    void loadChildren();
  }, []);

  useEffect(() => {
    const active = children.find((c) => c.studentId === selectedStudentId && c.accessStatus === 'ACTIVE');
    if (active) {
      void loadChildDashboard(active.studentId);
    } else {
      setDashboard(null);
    }
  }, [selectedStudentId, children]);

  async function handleInviteChild(e: React.FormEvent) {
    e.preventDefault();
    setInviteMessage(null);
    const res = await fetch(`${apiBaseUrl}/api/v1/parents/me/invitations`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        direction: 'PARENT_TO_STUDENT',
        targetEmail,
        relationshipType,
      }),
    });
    const json = await res.json();
    setInviteMessage(json.data?.message ?? 'Invitation request processed.');
    setTargetEmail('');
    await loadChildren();
  }

  async function handleWithdrawConsent(studentId: string) {
    await fetch(`${apiBaseUrl}/api/v1/parents/me/children/${studentId}/consents`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        consentType: 'PARENTAL_LINKING',
        consentVersion: 'v1.0',
        consentStatus: 'WITHDRAWN',
      }),
    });
    await loadChildren();
  }

  async function handleRevoke(studentId: string) {
    await fetch(`${apiBaseUrl}/api/v1/parents/me/children/${studentId}/revoke`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ reason: 'Revoked from Family Management' }),
    });
    await loadChildren();
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 md:p-6">
      <header className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Family &amp; Parent Dashboard</h1>
          <p className="text-sm text-slate-600">
            Manage linked children, guardian permissions, and consent records.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {(['DASHBOARD', 'FAMILY', 'CONSENT'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setActiveTab(tab)}
              className={`rounded-lg px-3 py-2 text-sm font-medium ${
                activeTab === tab
                  ? 'bg-indigo-600 text-white'
                  : 'border border-slate-300 bg-white text-slate-700'
              }`}
            >
              {tab === 'DASHBOARD' ? 'Child Dashboard' : tab === 'FAMILY' ? 'Family Management' : 'Consent & Privacy'}
            </button>
          ))}
        </div>
      </header>

      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <label htmlFor="child-selector" className="mb-2 block text-xs font-semibold uppercase text-slate-500">
          Select Child
        </label>
        <div className="flex flex-wrap gap-2">
          {loading ? (
            <span className="text-sm text-slate-500">Loading linked children...</span>
          ) : children.length === 0 ? (
            <span className="text-sm text-slate-500">No linked children yet. Send an invitation below.</span>
          ) : (
            children.map((child) => (
              <button
                key={child.relationshipId}
                type="button"
                onClick={() => setSelectedStudentId(child.studentId)}
                className={`rounded-lg border px-4 py-2 text-left text-sm ${
                  selectedStudentId === child.studentId
                    ? 'border-indigo-600 bg-indigo-50 text-indigo-900'
                    : 'border-slate-200 bg-slate-50 text-slate-700'
                }`}
              >
                <div className="font-medium">{child.studentName}</div>
                <div className="text-xs text-slate-500">
                  {child.relationshipType} · {child.accessStatus}
                </div>
              </button>
            ))
          )}
        </div>
      </section>

      {activeTab === 'DASHBOARD' && dashboard && (
        <section className="grid gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-semibold text-slate-900">Academic Enrolments</h2>
            {dashboard.academics.restricted ? (
              <p className="mt-2 text-sm text-amber-700">Restricted: requires {dashboard.academics.requiredPermission}</p>
            ) : (
              <ul className="mt-3 space-y-2 text-sm text-slate-700">
                {(dashboard.academics.enrolments ?? []).map((enr) => (
                  <li key={enr.id} className="rounded-lg bg-slate-50 p-2">
                    {enr.pathwayName} ({enr.pathwayType}) — {enr.status}
                  </li>
                ))}
                {(dashboard.academics.enrolments ?? []).length === 0 && (
                  <li className="text-slate-500">No active academic enrolments.</li>
                )}
              </ul>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-semibold text-slate-900">Academic Monitoring</h2>
            <div className="mt-3 space-y-2 text-sm text-slate-600">
              <p>Attendance: {dashboard.attendance.status === 'NOT_INTEGRATED' ? 'Available once attendance module integrates' : dashboard.attendance.status}</p>
              <p>Assignments: {dashboard.assignments.status === 'AVAILABLE' ? `${dashboard.assignments.pendingCount} pending of ${dashboard.assignments.totalAssigned}` : dashboard.assignments.status === 'RESTRICTED' ? 'Not shared with you' : 'Not available'}</p>
              <p>Results: {dashboard.results.status === 'NOT_INTEGRATED' ? 'Available once assessment module integrates' : dashboard.results.status}</p>
              <p>Financial Info: {dashboard.financialInfo.status === 'RESTRICTED' ? 'Requires VIEW_FEES permission' : 'Available once finance integrates'}</p>
            </div>
          </div>
        </section>
      )}

      {activeTab === 'FAMILY' && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-semibold text-slate-900">Add Child / Send Linking Invitation</h2>
          <form onSubmit={handleInviteChild} className="mt-4 grid gap-3 md:grid-cols-3">
            <input
              type="email"
              required
              value={targetEmail}
              onChange={(e) => setTargetEmail(e.target.value)}
              placeholder="Student registered email"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <select
              value={relationshipType}
              onChange={(e) => setRelationshipType(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="MOTHER">Mother</option>
              <option value="FATHER">Father</option>
              <option value="LEGAL_GUARDIAN">Legal Guardian</option>
              <option value="OTHER_AUTHORISED_GUARDIAN">Other Authorised Guardian</option>
            </select>
            <button
              type="submit"
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white"
            >
              Send Invitation
            </button>
          </form>
          {inviteMessage && <p className="mt-3 text-sm text-emerald-700">{inviteMessage}</p>}
        </section>
      )}

      {activeTab === 'CONSENT' && selectedStudentId && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-semibold text-slate-900">Consent &amp; Relationship Controls</h2>
          <div className="mt-4 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => handleWithdrawConsent(selectedStudentId)}
              className="rounded-lg border border-amber-500 px-4 py-2 text-sm font-medium text-amber-700"
            >
              Withdraw Guardian Consent
            </button>
            <button
              type="button"
              onClick={() => handleRevoke(selectedStudentId)}
              className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-medium text-white"
            >
              Revoke Guardian Relationship
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
