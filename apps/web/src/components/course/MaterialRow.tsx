'use client';

import { FileText } from 'lucide-react';
import { api } from '@/lib/api';
import { fileKind, formatBytes, type ResourceLink } from '@/lib/course';
import { Button } from '../ui';
import { useOpenInTab } from './useOpenInTab';

/**
 * One material. Every open asks the API again, so access is re-checked and a signed
 * link is never stale. Nothing is linked until the student asks for it.
 */
export function MaterialRow({ lessonId, link, context }: { lessonId: string; link: ResourceLink; context?: string }) {
  const resource = link.resource!;
  const file = useOpenInTab(async () => {
    const fresh = await api<(ResourceLink & { signedUrl: string | null })[]>(`/learning/lessons/${encodeURIComponent(lessonId)}/resources`);
    const found = fresh.find((r) => r.resourceId === link.resourceId);
    return found?.signedUrl ?? found?.resource?.externalUrl;
  });
  return (
    <li className="flex flex-wrap items-center gap-3 py-2">
      <FileText className="size-5 shrink-0 text-slate-400" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold break-words">{resource.title}</p>
        <p className="text-xs text-slate-500">{[fileKind(resource), formatBytes(resource.fileSizeBytes), context].filter(Boolean).join(' · ')}</p>
        {file.error && <p role="alert" className="text-xs text-red-600">{file.error}</p>}
      </div>
      <Button variant="outline" busy={file.busy} onClick={file.open} aria-label={`Open ${resource.title}`}>
        {link.isDownloadable && !resource.externalUrl ? 'Download' : 'Open'}
      </Button>
    </li>
  );
}
