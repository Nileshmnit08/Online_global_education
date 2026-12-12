'use client';

import { FileText } from 'lucide-react';
import { api } from '@/lib/api';
import { Button } from '../ui';
import { useOpenInTab } from '../course/useOpenInTab';

/** A reference attachment or a submitted file, opened through the API's resource endpoint. */
export function FileRow({ resourceId, name }: { resourceId: string; name: string }) {
  const file = useOpenInTab(async () => {
    const found = await api<{ externalUrl: string | null; signedDownload?: { downloadUrl: string } }>(`/resources/${encodeURIComponent(resourceId)}`);
    return found.signedDownload?.downloadUrl ?? found.externalUrl;
  });
  return (
    <li className="flex flex-wrap items-center gap-3 py-2">
      <FileText className="size-5 shrink-0 text-slate-400" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold break-all">{name}</p>
        {file.error && <p role="alert" className="text-xs text-red-600">{file.error}</p>}
      </div>
      <Button variant="outline" busy={file.busy} onClick={file.open} aria-label={`Open ${name}`}>Open</Button>
    </li>
  );
}
