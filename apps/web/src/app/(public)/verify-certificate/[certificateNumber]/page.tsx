'use client';

import { useQuery } from '@tanstack/react-query';
import { BadgeCheck, ShieldX } from 'lucide-react';
import { useParams } from 'next/navigation';
import { Facts } from '@/components/certificates/parts';
import { Card, EmptyState, ErrorState, LoadingState } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { useT } from '@/i18n/client';
import { certificateDate, type Verification } from '@/lib/certificates';

export default function VerifyCertificatePage() {
  const { certificateNumber } = useParams<{ certificateNumber: string }>();
  const t = useT();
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
      <h1 className="text-2xl font-bold">{t('certificate.title')}</h1>
      {unknown ? (
        <Card><EmptyState title={t('certificate.unknown')}>{t('certificate.unknownHint')}</EmptyState></Card>
      ) : query.isError ? (
        <ErrorState message={query.error.message} onRetry={() => void query.refetch()} />
      ) : !c ? (
        <LoadingState label={t('certificate.checking')} />
      ) : (
        <Card>
          <p role="status" className={`mb-4 flex items-center gap-2 rounded-lg p-3 font-bold ${valid ? 'bg-green-50 text-green-800' : 'bg-red-50 text-red-800'}`}>
            {valid ? <BadgeCheck className="size-6 shrink-0" aria-hidden /> : <ShieldX className="size-6 shrink-0" aria-hidden />}
            {t(valid ? 'certificate.valid' : 'certificate.revoked')}
          </p>
          <Facts rows={[
            [t('certificate.awardedTo'), c.recipientName],
            [t('certificate.course'), c.courseTitle],
            [t('certificate.completed'), certificateDate(c.completedAt)],
            [t('certificate.issued'), certificateDate(c.issuedAt)],
            [t('certificate.issuedBy'), c.issuerName],
            [t('certificate.number'), <span key="n" className="break-all font-mono">{c.certificateNumber}</span>],
          ]} />
        </Card>
      )}
    </div>
  );
}
