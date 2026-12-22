'use client';

import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { ACCEPT, checkFile, FORMATS_TEXT, MAX_FILES } from '@/lib/assignment';
import { formatBytes } from '@/lib/course';
import { uploadFile } from '@/lib/upload';
import { Button, Progress } from '../ui';

export interface UploadItem {
  key: string;
  name: string;
  size?: number;
  category: string;
  status: 'uploading' | 'done' | 'failed';
  progress: number;
  resourceId?: string;
  error?: string;
  file?: File;
}

export function FileUpload({ assignmentId, items, onChange }: { assignmentId: string; items: UploadItem[]; onChange: Dispatch<SetStateAction<UploadItem[]>> }) {
  const running = useRef(new Map<string, AbortController>());
  const [refused, setRefused] = useState<string[]>([]);
  // Leaving the page cancels whatever is still being sent.
  useEffect(() => () => running.current.forEach((c) => c.abort()), []);

  const update = (key: string, patch: Partial<UploadItem>) => onChange((list) => list.map((i) => (i.key === key ? { ...i, ...patch } : i)));
  const remove = (key: string) => {
    running.current.get(key)?.abort();
    onChange((list) => list.filter((i) => i.key !== key));
  };

  const send = (key: string, file: File) => {
    const rule = checkFile(file);
    if (rule.error !== null || running.current.has(key)) return;
    const controller = new AbortController();
    running.current.set(key, controller);
    update(key, { status: 'uploading', progress: 0, error: undefined });
    uploadFile(file, { ...rule, assignmentId }, controller.signal, (progress) => update(key, { progress }))
      .then((resourceId) => update(key, { status: 'done', progress: 100, resourceId }))
      // A cancelled item has already left the list, so updating it does nothing.
      .catch((error: Error) => update(key, { status: 'failed', error: error.message }))
      .finally(() => running.current.delete(key));
  };

  const add = (files: File[]) => {
    const problems: string[] = [];
    files.forEach((file, index) => {
      const rule = checkFile(file);
      if (rule.error !== null) return problems.push(`${file.name}: ${rule.error}`);
      if (items.length + index >= MAX_FILES) return problems.push(`${file.name}: a submission can hold ${MAX_FILES} files.`);
      const key = crypto.randomUUID();
      onChange((list) => [...list, { key, name: file.name, size: file.size, category: rule.fileCategory, status: 'uploading', progress: 0, file }]);
      send(key, file);
    });
    setRefused(problems);
  };

  return (
    <div>
      <label htmlFor="submission-files" className="mb-1 block text-sm font-semibold">Files</label>
      <input id="submission-files" type="file" multiple accept={ACCEPT} aria-describedby="submission-files-help"
        className="block min-h-11 w-full text-sm file:mr-3 file:min-h-11 file:rounded-lg file:border file:border-slate-300 file:bg-white file:px-4 file:font-semibold"
        onChange={(e) => { add([...(e.target.files ?? [])]); e.target.value = ''; }} />
      <p id="submission-files-help" className="mt-1 text-xs text-slate-500">{FORMATS_TEXT}.</p>
      {refused.length > 0 && <ul role="alert" className="mt-2 text-xs text-red-600">{refused.map((r) => <li key={r}>{r}</li>)}</ul>}
      <ul aria-label="Selected files" className="divide-y divide-slate-100">
        {items.map((item) => (
          <li key={item.key} className="flex flex-wrap items-center gap-2 py-2">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold break-all">{item.name}</p>
              <p className="text-xs text-slate-500">
                {[formatBytes(item.size), item.status === 'done' ? 'Uploaded' : item.status === 'uploading' ? 'Uploading' : null].filter(Boolean).join(' · ')}
              </p>
              {item.status === 'uploading' && <Progress value={item.progress} label={`Uploading ${item.name}`} />}
              {item.status === 'failed' && <p role="alert" className="text-xs text-red-600">{item.error}</p>}
            </div>
            {item.status === 'failed' && item.file && <Button type="button" variant="outline" onClick={() => send(item.key, item.file!)} aria-label={`Retry ${item.name}`}>Retry</Button>}
            <Button type="button" variant="outline" onClick={() => remove(item.key)} aria-label={`${item.status === 'uploading' ? 'Cancel' : 'Remove'} ${item.name}`}>
              {item.status === 'uploading' ? 'Cancel' : 'Remove'}
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}
