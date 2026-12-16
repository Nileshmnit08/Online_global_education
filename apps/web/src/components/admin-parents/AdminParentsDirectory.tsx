'use client';

import { Clock, HeartHandshake, ShieldCheck, XCircle } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { control, Labelled } from '@/components/admin-courses/shared';
import { State } from '@/components/admin-academic/shared';
import { figure, Query, useApi } from '@/components/query';
import { Button, Card, EmptyState, StatCard, Table } from '@/components/ui';
import { ACCOUNT_STATUSES, day } from '@/lib/oversight';
import { words } from '@/lib/discovery';

interface ParentSummary {
  totalParents: number;
  verifiedRelationships: number;
  pendingVerification: number;
  rejectedRelationships: number;
}

interface ParentListResponse {
  items: Array<{
    id: string;
    email: string | null;
    name: string | null;
    accountStatus: string;
    guardianStatus: string;
    linkedStudentsCount: number;
    pendingVerificationCount: number;
    registeredAt: string;
  }>;
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export function AdminParentsDirectory() {
  const [text, setText] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [relationshipStatus, setRelationshipStatus] = useState('');
  const [page, setPage] = useState(1);

  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(text.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [text]);

  const params = new URLSearchParams({ page: String(page), limit: '20' });
  if (search) params.set('search', search);
  if (status) params.set('status', status);
  if (relationshipStatus) params.set('relationshipStatus', relationshipStatus);

  const summary = useApi<ParentSummary>('/admin/parents/summary');
  const list = useApi<ParentListResponse>(`/admin/parents?${params}`, { keepPrevious: true });

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard icon={HeartHandshake} label="Total Parents" value={figure(summary, (s) => s.totalParents)} />
        <StatCard icon={ShieldCheck} label="Verified Relationships" value={figure(summary, (s) => s.verifiedRelationships)} />
        <StatCard icon={Clock} label="Pending Verification" value={figure(summary, (s) => s.pendingVerification)} />
        <StatCard icon={XCircle} label="Rejected Relationships" value={figure(summary, (s) => s.rejectedRelationships)} />
      </div>

      <Card>
        <div className="mb-3 grid gap-3 sm:grid-cols-3">
          <Labelled label="Search by name or email">
            <input
              type="search"
              className={control}
              value={text}
              maxLength={100}
              onChange={(e) => setText(e.target.value)}
            />
          </Labelled>
          <Labelled label="Account status">
            <select
              className={control}
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
            >
              <option value="">Any status</option>
              {ACCOUNT_STATUSES.map((s) => (
                <option key={s} value={s}>{words(s)}</option>
              ))}
            </select>
          </Labelled>
          <Labelled label="Relationship verification">
            <select
              className={control}
              value={relationshipStatus}
              onChange={(e) => {
                setRelationshipStatus(e.target.value);
                setPage(1);
              }}
            >
              <option value="">Any verification</option>
              <option value="ACTIVE">Verified</option>
              <option value="PENDING_VERIFICATION">Pending verification</option>
              <option value="REJECTED">Rejected</option>
              <option value="REVOKED">Revoked</option>
            </select>
          </Labelled>
        </div>

        <Query query={list}>
          {(data) => (
            <>
              {data.items.length ? (
                <Table
                  head={['Parent', 'Email', 'Account', 'Linked Students', 'Pending', 'Registered', 'Details']}
                  rows={data.items.map((p) => [
                    p.name ?? 'Unnamed parent',
                    <span key="e" className="break-all">{p.email ?? '—'}</span>,
                    <State key="s" value={p.accountStatus} />,
                    p.linkedStudentsCount,
                    p.pendingVerificationCount,
                    day(p.registeredAt),
                    <Link key="v" href={`/admin/parents/${p.id}`} className="font-semibold text-(--accent) underline">
                      View<span className="sr-only"> {p.name ?? p.email ?? 'parent'}</span>
                    </Link>,
                  ])}
                />
              ) : (
                <EmptyState title="No parents match" />
              )}
              <div className="mt-3 flex items-center gap-2">
                <Button variant="outline" disabled={data.page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
                  Previous
                </Button>
                <span className="text-sm">Page {data.page} of {data.totalPages}</span>
                <Button variant="outline" disabled={data.page >= data.totalPages} onClick={() => setPage((p) => p + 1)}>
                  Next
                </Button>
              </div>
            </>
          )}
        </Query>
      </Card>
    </div>
  );
}
