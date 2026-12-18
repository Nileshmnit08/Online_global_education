'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Circle } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { CertificateStatus, DownloadButton } from '@/components/certificates/parts';
import { Query, useApi } from '@/components/query';
import { Button, buttonClass, Card, EmptyState } from '@/components/ui';
import { api } from '@/lib/api';
import { certificateDate, type Certificate, type CertificateOverview, type CourseRequirements } from '@/lib/certificates';
import { learningPaths } from '@/lib/course';

function Held({ certificates }: { certificates: Certificate[] }) {
  // A tutor in Learn Mode stays in the tutor portal.
  const base = learningPaths(usePathname()).certificatesHref;
  if (!certificates.length) return <EmptyState title="No certificates yet">A certificate appears here once you have earned and collected it.</EmptyState>;
  return (
    <ul className="divide-y divide-slate-100">
      {certificates.map((c) => (
        <li key={c.id} className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="break-words font-bold">{c.courseTitle}</h3>
              <CertificateStatus status={c.status} />
            </div>
            <p className="break-words text-sm">Awarded to {c.recipientName}</p>
            <p className="text-xs text-slate-600">Certificate of Completion · {c.issuerName} · issued {certificateDate(c.issuedAt)}</p>
            <p className="break-all font-mono text-xs text-slate-500">{c.certificateNumber}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href={`${base}/${c.id}`} className={buttonClass('outline')} aria-label={`View certificate for ${c.courseTitle}`}>View</Link>
            {c.status === 'ISSUED' && <DownloadButton certificate={c} />}
          </div>
        </li>
      ))}
    </ul>
  );
}

function Course({ course }: { course: CourseRequirements }) {
  const client = useQueryClient();
  const claim = useMutation({
    mutationFn: () => api<Certificate>(`/students/me/certificates/courses/${course.courseId}`, { method: 'POST' }),
    onSettled: () => client.invalidateQueries(),
  });
  return (
    <li className="py-3 first:pt-0 last:pb-0">
      <h3 className="break-words font-bold">{course.courseTitle}</h3>
      <ul className="my-2 space-y-1" aria-label={`Requirements for ${course.courseTitle}`}>
        {course.requirements.map((r) => (
          <li key={r.kind + r.label} className="flex items-start gap-2 text-sm">
            {r.met ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-green-700" aria-hidden /> : <Circle className="mt-0.5 size-4 shrink-0 text-slate-400" aria-hidden />}
            <span className="min-w-0 break-words">
              <span className="sr-only">{r.met ? 'Done: ' : 'Still needed: '}</span>
              {r.label}
            </span>
          </li>
        ))}
      </ul>
      {course.eligible && (
        <Button busy={claim.isPending} onClick={() => claim.mutate()} aria-label={`Get certificate for ${course.courseTitle}`}>Get certificate</Button>
      )}
      {claim.isError && <p role="alert" className="mt-1 text-xs text-red-600">{claim.error.message}</p>}
    </li>
  );
}

export default function CertificatesPage() {
  const query = useApi<CertificateOverview>('/students/me/certificates', { refetchOnMount: 'always' });
  return (
    <Query query={query}>
      {(data) => (
        <>
          <Card title="My certificates">
            <Held certificates={data.certificates} />
          </Card>
          <Card title="Courses that award a certificate">
            {data.courses.length ? (
              <ul className="divide-y divide-slate-100">
                {data.courses.map((course) => <Course key={course.courseId} course={course} />)}
              </ul>
            ) : (
              <EmptyState title="Nothing in progress">None of your other courses currently awards a certificate.</EmptyState>
            )}
          </Card>
        </>
      )}
    </Query>
  );
}
