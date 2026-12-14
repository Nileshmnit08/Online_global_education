'use client';

import { useQuery } from '@tanstack/react-query';
import { BadgeCheck, ShieldX } from 'lucide-react';
import { useParams } from 'next/navigation';
import { Facts } from '@/components/certificates/parts';
import { Card, EmptyState, ErrorState, LoadingState } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { certificateDate, type Verification } from '@/lib/certificates';

export default function VerifyCertificatePage() {
  const { certificateNumber } = useParams<{ certificateNumber: string }>();
  // Always asked afresh: a certificate can be revoked at any time.
  const query = useQuery({
    queryKey: ['verify-certificate', certificateNumber],
    queryFn: () => api<Verification>(`/certificates/verify/${certificateNumber}`),
    retry: false,
    staleTime: 0,
    gcTime: 0,
  });
  const unknown = query.error instanceof ApiError && query.error.status === 404;
  const c = query.data;
  const valid = c?.status === 'VALID';

  return (
    <div className="mx-auto max-w-2xl space-y-4 px-4 py-10">
      <h1 className="text-2xl font-bold">Certificate verification</h1>
      {unknown ? (
        <Card><EmptyState title="Not a certificate we issued">No certificate has this number. Check that it was copied completely.</EmptyState></Card>
      ) : query.isError ? (
        <ErrorState message={query.error.message} onRetry={() => void query.refetch()} />
      ) : !c ? (
        <LoadingState label="Checking the certificate" />
      ) : (
        <Card>
          <p role="status" className={`mb-4 flex items-center gap-2 rounded-lg p-3 font-bold ${valid ? 'bg-green-50 text-green-800' : 'bg-red-50 text-red-800'}`}>
            {valid ? <BadgeCheck className="size-6 shrink-0" aria-hidden /> : <ShieldX className="size-6 shrink-0" aria-hidden />}
            {valid ? 'Valid certificate' : 'Invalid: this certificate has been revoked'}
          </p>
          <Facts rows={[
            ['Awarded to', c.recipientName],
            ['Course', c.courseTitle],
            ['Completed', certificateDate(c.completedAt)],
            ['Issued', certificateDate(c.issuedAt)],
            ['Issued by', c.issuerName],
            ['Certificate number', <span key="n" className="break-all font-mono">{c.certificateNumber}</span>],
          ]} />
        </Card>
      )}
    </div>
  );
}
