'use client';

import Link from 'next/link';
import { useParams, usePathname } from 'next/navigation';
import { CertificateStatus, DownloadButton, Facts } from '@/components/certificates/parts';
import { useApi } from '@/components/query';
import { buttonClass, Card, EmptyState, ErrorState, LoadingState } from '@/components/ui';
import { ApiError } from '@/lib/api';
import { certificateDate, verifyPath, type Certificate } from '@/lib/certificates';
import { learningPaths } from '@/lib/course';

export default function CertificatePage() {
  const { certificateId } = useParams<{ certificateId: string }>();
  const query = useApi<Certificate>(`/students/me/certificates/${encodeURIComponent(certificateId)}`);
  const missing = query.error instanceof ApiError && [400, 403, 404].includes(query.error.status);
  const c = query.data;
  const back = learningPaths(usePathname()).certificatesHref;

  return (
    <>
      <Link href={back} className="inline-flex min-h-11 items-center text-sm font-semibold text-(--accent)">← Certificates</Link>
      {missing ? (
        <Card><EmptyState title="Certificate not found">There is no certificate with this address on your account.</EmptyState></Card>
      ) : query.isError ? (
        <ErrorState message={query.error.message} onRetry={() => void query.refetch()} />
      ) : !c ? (
        <LoadingState />
      ) : (
        <Card title="Certificate of Completion" action={<CertificateStatus status={c.status} />}>
          {c.status === 'REVOKED' && (
            <p role="alert" className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-800">
              This certificate was revoked{c.revokedAt ? ` on ${certificateDate(c.revokedAt)}` : ''} and is no longer valid. Reason: {c.revocationReason}
            </p>
          )}
          <Facts rows={[
            ['Awarded to', c.recipientName],
            ['Course', c.courseTitle],
            ['Completed', certificateDate(c.completedAt)],
            ['Issued', certificateDate(c.issuedAt)],
            ['Issued by', c.issuerName],
            ['Certificate number', <span key="n" className="break-all font-mono">{c.certificateNumber}</span>],
          ]} />
          <div className="mt-4 flex flex-wrap gap-2">
            {c.status === 'ISSUED' && <DownloadButton certificate={c} />}
            <Link href={verifyPath(c.certificateNumber)} className={buttonClass('outline')}>Public verification page</Link>
          </div>
          <p className="mt-3 text-xs text-slate-500">
            Anyone with the certificate number can check it. They see the name, course, issuer, dates and whether it is valid.
            The name is the one on your profile when the certificate was issued.
          </p>
        </Card>
      )}
    </>
  );
}
