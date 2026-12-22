'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Download, Paperclip, X } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { Button, cx } from '@/components/ui';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import {
  ATTACHMENT_MAX_BYTES, REPLY_MAX, STATUS_LABEL, STATUS_TONE, attachmentProblem, contextLine, formatSize,
  type AttachmentInit, type AttachmentRef, type QuestionDetail, type QueryStatus, type QuestionItem,
} from '@/lib/askTutor';

export function StatusBadge({ status }: { status: QueryStatus }) {
  return <span className={cx('inline-flex shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ring-inset', STATUS_TONE[status])}>{STATUS_LABEL[status]}</span>;
}

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

/** Uploads one file straight to private storage with the short-lived address the API gave, and returns its reference. */
export async function uploadAttachment(initPath: string, file: File): Promise<AttachmentRef> {
  const init = await api<AttachmentInit>(initPath, { method: 'POST', body: JSON.stringify({ fileName: file.name, mimeType: file.type, fileSize: file.size }) });
  let res: Response;
  try {
    res = await fetch(init.upload.uploadUrl, { method: 'PUT', headers: init.upload.requiredHeaders, body: file });
  } catch {
    throw new Error(`${file.name} could not be uploaded. Check your connection and try again.`);
  }
  if (!res.ok) throw new Error(`${file.name} could not be uploaded. Please try again.`);
  return { storageReference: init.storageReference, fileName: file.name, mimeType: file.type, fileSize: file.size };
}

/** Picks files, checks them, uploads them, and lists what is attached. Used by the question form and the reply box. */
export function Attachments({ initPath, enabled, value, onChange, maxFiles = 3, disabled }: {
  initPath: string; enabled: boolean; value: AttachmentRef[]; onChange: (v: AttachmentRef[]) => void; maxFiles?: number; disabled?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const id = useId();
  if (!enabled) return <p className="text-xs text-slate-500">Attachments are not available right now.</p>;
  const add = async (files: FileList | null) => {
    if (!files?.length) return;
    setProblem(null);
    if (value.length + files.length > maxFiles) { setProblem(`You can attach up to ${maxFiles} files.`); return; }
    const picked = [...files];
    for (const f of picked) { const p = attachmentProblem(f); if (p) { setProblem(p); return; } }
    setBusy(true);
    try {
      const done: AttachmentRef[] = [];
      for (const f of picked) done.push(await uploadAttachment(initPath, f));
      onChange([...value, ...done]);
    } catch (e) {
      setProblem(e instanceof Error ? e.message : 'The file could not be attached.');
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor={id} className={cx('inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-slate-300 px-3 text-sm font-semibold hover:bg-slate-50', (busy || disabled) && 'pointer-events-none opacity-60')}>
          <Paperclip className="size-4" aria-hidden />{busy ? 'Uploading…' : 'Attach a file'}
        </label>
        <input ref={input} id={id} type="file" className="sr-only" multiple accept=".pdf,.jpg,.jpeg,.png,.webp" disabled={busy || disabled} onChange={(e) => void add(e.target.files)} />
        <span className="text-xs text-slate-500">PDF, JPG, PNG or WebP, up to {Math.round(ATTACHMENT_MAX_BYTES / 1048576)} MB each</span>
      </div>
      {value.length > 0 && (
        <ul className="mt-2 space-y-1">
          {value.map((a) => (
            <li key={a.storageReference} className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-1.5 text-sm">
              <span className="min-w-0 truncate">{a.fileName} <span className="text-xs text-slate-500">({formatSize(a.fileSize)})</span></span>
              <button type="button" aria-label={`Remove ${a.fileName}`} onClick={() => onChange(value.filter((x) => x !== a))} className="rounded p-1 hover:bg-slate-200"><X className="size-4" aria-hidden /></button>
            </li>
          ))}
        </ul>
      )}
      {problem && <p role="alert" className="mt-1 text-xs text-red-700">{problem}</p>}
    </div>
  );
}

function AttachmentLink({ downloadBase, file }: { downloadBase: string; file: { id: string; fileName: string; fileSize: number } }) {
  const [problem, setProblem] = useState<string | null>(null);
  const open = async () => {
    setProblem(null);
    try {
      const r = await api<{ downloadUrl: string }>(`${downloadBase}/${file.id}/download`);
      window.open(r.downloadUrl, '_blank', 'noopener,noreferrer');
    } catch (e) {
      setProblem(e instanceof Error ? e.message : 'The file could not be opened.');
    }
  };
  return (
    <span className="inline-flex flex-col">
      <button type="button" onClick={() => void open()} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold hover:bg-slate-50">
        <Download className="size-3.5" aria-hidden />{file.fileName} ({formatSize(file.fileSize)})
      </button>
      {problem && <span role="alert" className="text-xs text-red-700">{problem}</span>}
    </span>
  );
}

/** One question's conversation, with a reply box. `role` decides whose messages sit on the right and which attachments path is used. */
export function Thread({ detail, role, basePath, attachBase, onChanged, canReply = true }: {
  detail: QuestionDetail; role: 'STUDENT' | 'TUTOR'; basePath: string; /** where attachments are started and downloaded */ attachBase: string; onChanged: () => void; canReply?: boolean;
}) {
  const { user } = useSession();
  const client = useQueryClient();
  const q: QuestionItem = detail.question;
  const [text, setText] = useState('');
  const [files, setFiles] = useState<AttachmentRef[]>([]);
  const id = useId();
  const sending = useRef(false);
  const send = useMutation({
    mutationFn: async () => {
      if (sending.current) throw new Error('Already sending.'); // set synchronously: a double click cannot start two sends
      sending.current = true;
      try { return await api<{ messageId: string }>(`${basePath}/${q.id}/messages`, { method: 'POST', body: JSON.stringify({ message: text.trim(), attachments: files.length ? files : undefined }) }); } finally { sending.current = false; }
    },
    onSuccess: () => { setText(''); setFiles([]); void client.invalidateQueries({ queryKey: [user?.id] }); onChanged(); },
  });
  const change = useMutation({
    mutationFn: (action: 'resolve' | 'reopen') => api(`${basePath}/${q.id}/${action}`, { method: 'POST' }),
    onSuccess: () => { void client.invalidateQueries({ queryKey: [user?.id] }); onChanged(); },
  });
  const mine = (m: { from: string }) => m.from === role;
  const resolved = q.status === 'RESOLVED';
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge status={q.status} />
        <span className="text-xs text-slate-600">{contextLine(q) || 'No chapter selected'}</span>
        {q.inputMethod === 'VOICE' && <span className="text-xs text-slate-500">· dictated{q.inputLanguage ? ` (${q.inputLanguage})` : ''}</span>}
      </div>
      <ol aria-label="Conversation" className="space-y-3">
        {detail.messages.map((m) => (
          <li key={m.id} className={cx('flex', mine(m) ? 'justify-end' : 'justify-start')}>
            <div className={cx('max-w-[85%] rounded-2xl px-3 py-2 text-sm', mine(m) ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-900')}>
              <p className={cx('text-xs font-semibold', mine(m) ? 'text-indigo-100' : 'text-slate-600')}>{m.senderName} · {when(m.sentAt)}</p>
              <p className="mt-0.5 wrap-anywhere whitespace-pre-line">{m.text}</p>
              {m.attachments.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-2 text-slate-900">
                  {m.attachments.map((f) => <AttachmentLink key={f.id} downloadBase={`${basePath}/attachments`} file={f} />)}
                </div>
              )}
            </div>
          </li>
        ))}
      </ol>
      {canReply && (
        <form
          aria-label="Reply" className="space-y-2 rounded-xl border border-slate-200 bg-white p-3"
          onSubmit={(e) => { e.preventDefault(); if (text.trim() && !send.isPending) send.mutate(); }}
        >
          <label htmlFor={`${id}-r`} className="text-sm font-semibold">{role === 'TUTOR' ? 'Your reply' : resolved ? 'Ask a follow-up (this reopens the question)' : 'Reply'}</label>
          <textarea id={`${id}-r`} rows={3} value={text} maxLength={REPLY_MAX} onChange={(e) => setText(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-indigo-600" />
          <Attachments initPath={`${basePath}/attachments`} enabled value={files} onChange={setFiles} disabled={send.isPending} />
          {send.isError && <p role="alert" className="text-sm text-red-700">{send.error.message}</p>}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant="accent" busy={send.isPending} disabled={!text.trim()} className="bg-indigo-600 hover:bg-indigo-700">Send reply</Button>
            {!resolved && <Button type="button" variant="outline" busy={change.isPending} onClick={() => change.mutate('resolve')}>Mark as resolved</Button>}
            {resolved && role === 'TUTOR' && <Button type="button" variant="outline" busy={change.isPending} onClick={() => change.mutate('reopen')}>Reopen</Button>}
          </div>
          {change.isError && <p role="alert" className="text-sm text-red-700">{change.error.message}</p>}
        </form>
      )}
    </div>
  );
}
