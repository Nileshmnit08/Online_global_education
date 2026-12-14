'use client';

import { Download } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { apiFile } from '@/lib/api';
import type { Certificate } from '@/lib/certificates';
import { Badge } from '../student/badge';
import { Button } from '../ui';

export const CertificateStatus = ({ status }: { status: Certificate['status'] }) =>
  status === 'ISSUED' ? <Badge label="Valid" tone="good" /> : <Badge label="Revoked" tone="bad" />;

export function Facts({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
      {rows.map(([term, value]) => (
        <div key={term} className="min-w-0">
          <dt className="text-xs font-semibold uppercase text-slate-500">{term}</dt>
          <dd className="break-words text-sm font-semibold">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function DownloadButton({ certificate }: { certificate: Certificate }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const download = async () => {
    setBusy(true);
    setError('');
    try {
      const url = URL.createObjectURL(await apiFile(`/students/me/certificates/${certificate.id}/pdf`));
      const link = document.createElement('a');
      link.href = url;
      link.download = `certificate-${certificate.certificateNumber}.pdf`;
      link.click();
      // Some browsers start reading the file after the click returns.
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The download failed. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <Button busy={busy} onClick={() => void download()} aria-label={`Download certificate for ${certificate.courseTitle}`}>
        <Download className="size-4" aria-hidden /> Download PDF
      </Button>
      {error && <p role="alert" className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  );
}
