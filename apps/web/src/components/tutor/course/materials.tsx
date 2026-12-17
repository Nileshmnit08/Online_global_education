'use client';

import { Download, FileUp, Link2, UploadCloud, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { ConfirmButton } from '@/components/admin-courses/shared';
import { Button, Card, EmptyState, ErrorState, LoadingState, cx } from '@/components/ui';
import {
  useAttachResource,
  useCompleteUpload,
  useContentTree,
  useCreateLinkResource,
  useDeleteResource,
  useDetachResource,
  useInitiateUpload,
  useMyResources,
  useUpdateResource,
  useVersions,
} from '@/hooks/course-content';
import { apiFile, apiUploadBinary } from '@/lib/api';
import {
  ACCESS_LEVELS,
  accessLabel,
  availability,
  bySequence,
  changedFields,
  editState,
  fileSize,
  isWebUrl,
  lessonsUsing,
  RESOURCE_LABEL,
  type ContentTree,
  type Resource,
} from '@/lib/course-content';
import { Labelled, field } from './shared';

const msg = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);
const date = (iso: string) => new Date(iso).toLocaleDateString(undefined, { dateStyle: 'medium' });

type UploadCategory = 'PDF' | 'WORKSHEET' | 'SLIDES' | 'IMAGE' | 'AUDIO' | 'VIDEO';

const CATEGORY_CONFIG: Record<
  UploadCategory,
  { label: string; accept: string; maxBytes: number; maxLabel: string; mimes: string[] }
> = {
  PDF: {
    label: 'PDF Document',
    accept: '.pdf,application/pdf',
    maxBytes: 50 * 1024 * 1024,
    maxLabel: '50 MB',
    mimes: ['application/pdf'],
  },
  WORKSHEET: {
    label: 'Word / Worksheet (.doc, .docx, .pdf, .csv)',
    accept: '.pdf,.doc,.docx,.csv,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/csv',
    maxBytes: 50 * 1024 * 1024,
    maxLabel: '50 MB',
    mimes: [
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'text/csv',
    ],
  },
  SLIDES: {
    label: 'Presentation (.ppt, .pptx, .pdf)',
    accept: '.pdf,.ppt,.pptx,application/pdf,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation',
    maxBytes: 100 * 1024 * 1024,
    maxLabel: '100 MB',
    mimes: [
      'application/pdf',
      'application/vnd.ms-powerpoint',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    ],
  },
  IMAGE: {
    label: 'Image (.png, .jpg, .webp)',
    accept: '.png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp',
    maxBytes: 15 * 1024 * 1024,
    maxLabel: '15 MB',
    mimes: ['image/png', 'image/jpeg', 'image/webp'],
  },
  AUDIO: {
    label: 'Audio (.mp3, .m4a, .ogg, .wav, .webm)',
    accept: '.mp3,.m4a,.ogg,.wav,.webm,audio/mpeg,audio/mp4,audio/ogg,audio/wav,audio/webm',
    maxBytes: 200 * 1024 * 1024,
    maxLabel: '200 MB',
    mimes: ['audio/mpeg', 'audio/mp4', 'audio/ogg', 'audio/wav', 'audio/webm'],
  },
  VIDEO: {
    label: 'Video (.mp4, .webm, .mov)',
    accept: '.mp4,.webm,.mov,video/mp4,video/webm,video/quicktime',
    maxBytes: 2 * 1024 * 1024 * 1024,
    maxLabel: '2 GB',
    mimes: ['video/mp4', 'video/webm', 'video/quicktime'],
  },
};

export function MaterialUpload() {
  const [mode, setMode] = useState<'file' | 'link'>('file');
  const createLink = useCreateLinkResource();
  const initiateUpload = useInitiateUpload();
  const completeUpload = useCompleteUpload();

  const [category, setCategory] = useState<UploadCategory>('PDF');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [progress, setProgress] = useState(0);
  const [uploading, setUploading] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const [v, setV] = useState({ title: '', url: '', description: '', accessLevel: 'ENROLLED' });
  const [failure, setFailure] = useState('');
  const [done, setDone] = useState('');

  const cfg = CATEGORY_CONFIG[category];

  const handleFilePick = (file: File | null) => {
    setFailure('');
    setDone('');
    if (!file) {
      setSelectedFile(null);
      return;
    }
    if (file.size <= 0) {
      setFailure('The selected file is empty (0 bytes).');
      return;
    }
    if (file.size > cfg.maxBytes) {
      setFailure(`File exceeds the ${cfg.maxLabel} maximum size for ${cfg.label}.`);
      return;
    }
    if (file.type && !cfg.mimes.includes(file.type)) {
      setFailure(`Unsupported MIME type "${file.type}" for ${cfg.label}.`);
      return;
    }
    setSelectedFile(file);
    if (!v.title.trim()) {
      setV((prev) => ({ ...prev, title: file.name.replace(/\.[^.]+$/, '') }));
    }
  };

  const uploadFile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (uploading) return;
    setFailure('');
    setDone('');
    if (!selectedFile) {
      setFailure('Select a file to upload.');
      return;
    }
    if (!v.title.trim()) {
      setFailure('Enter a material title.');
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    setUploading(true);
    setProgress(5);

    try {
      const mimeType = selectedFile.type || cfg.mimes[0];
      const { resource, upload } = await initiateUpload.mutateAsync({
        resourceType: category,
        title: v.title.trim(),
        ...(v.description.trim() ? { description: v.description.trim() } : {}),
        fileName: selectedFile.name,
        mimeType,
        fileSizeBytes: selectedFile.size,
        accessLevel: v.accessLevel,
      });

      await apiUploadBinary(upload.uploadUrl, selectedFile, (pct) => setProgress(pct), controller.signal);

      await completeUpload.mutateAsync({ resourceId: resource.id });

      setSelectedFile(null);
      setV({ title: '', url: '', description: '', accessLevel: 'ENROLLED' });
      setProgress(0);
      setDone('File uploaded, verified, and saved. You can attach it to a lesson below.');
    } catch (err) {
      setFailure(msg(err, 'File upload failed. Please retry.'));
    } finally {
      abortRef.current = null;
      setUploading(false);
    }
  };

  const addLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setFailure('');
    setDone('');
    if (!v.title.trim()) {
      setFailure('Enter a title.');
      return;
    }
    if (!isWebUrl(v.url.trim())) {
      setFailure('Enter a link that starts with http:// or https://.');
      return;
    }
    try {
      await createLink.mutateAsync({
        resourceType: 'REFERENCE_LINK',
        title: v.title.trim(),
        externalUrl: v.url.trim(),
        accessLevel: v.accessLevel,
        ...(v.description.trim() ? { description: v.description.trim() } : {}),
      });
      setV({ title: '', url: '', description: '', accessLevel: 'ENROLLED' });
      setDone('Link material created. Add it to a lesson below.');
    } catch (err) {
      setFailure(msg(err, 'The link could not be saved.'));
    }
  };

  return (
    <Card title="Add course material">
      <div className="mb-4 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => {
            setMode('file');
            setFailure('');
            setDone('');
          }}
          className={cx(
            'inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-semibold transition',
            mode === 'file'
              ? 'border-violet-600 bg-violet-50 text-violet-700'
              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50',
          )}
        >
          <FileUp className="h-4 w-4" /> Upload File
        </button>
        <button
          type="button"
          onClick={() => {
            setMode('link');
            setFailure('');
            setDone('');
          }}
          className={cx(
            'inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-semibold transition',
            mode === 'link'
              ? 'border-violet-600 bg-violet-50 text-violet-700'
              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50',
          )}
        >
          <Link2 className="h-4 w-4" /> Web Link
        </button>
      </div>

      {mode === 'file' ? (
        <form onSubmit={uploadFile} aria-label="Upload file material" className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Labelled id="mat-category" label="Material type">
              <select
                id="mat-category"
                className={field}
                disabled={uploading}
                value={category}
                onChange={(e) => {
                  setCategory(e.target.value as UploadCategory);
                  setSelectedFile(null);
                  setFailure('');
                }}
              >
                {(Object.keys(CATEGORY_CONFIG) as UploadCategory[]).map((key) => (
                  <option key={key} value={key}>
                    {CATEGORY_CONFIG[key].label}
                  </option>
                ))}
              </select>
            </Labelled>
            <Labelled id="mat-visibility" label="Visible to">
              <select
                id="mat-visibility"
                className={field}
                disabled={uploading}
                value={v.accessLevel}
                onChange={(e) => setV({ ...v, accessLevel: e.target.value })}
              >
                {ACCESS_LEVELS.map(([code, label]) => (
                  <option key={code} value={code}>
                    {label}
                  </option>
                ))}
              </select>
            </Labelled>
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              handleFilePick(e.dataTransfer.files?.[0] ?? null);
            }}
            className={cx(
              'rounded-2xl border-2 border-dashed p-5 text-center transition',
              dragging ? 'border-violet-600 bg-violet-50/70' : 'border-slate-300 bg-slate-50/60',
            )}
          >
            <UploadCloud className="mx-auto h-7 w-7 text-violet-600" aria-hidden="true" />
            <p className="mt-2 text-sm font-semibold text-slate-900">
              {selectedFile ? `${selectedFile.name} (${fileSize(selectedFile.size)})` : 'Drag and drop a file here, or choose from your device'}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Max size: {cfg.maxLabel} · Private object storage
            </p>
            <div className="mt-3 flex flex-wrap justify-center gap-2">
              <label className="inline-flex cursor-pointer items-center rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50">
                Choose File
                <input
                  type="file"
                  accept={cfg.accept}
                  disabled={uploading}
                  className="sr-only"
                  onChange={(e) => handleFilePick(e.target.files?.[0] ?? null)}
                />
              </label>
              {selectedFile && !uploading && (
                <button
                  type="button"
                  onClick={() => setSelectedFile(null)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600"
                >
                  <X className="h-3.5 w-3.5" /> Clear
                </button>
              )}
            </div>
          </div>

          <Labelled id="file-title" label="Material title">
            <input
              id="file-title"
              className={field}
              disabled={uploading}
              value={v.title}
              onChange={(e) => setV({ ...v, title: e.target.value })}
            />
          </Labelled>

          <Labelled id="file-description" label="Description (optional)">
            <textarea
              id="file-description"
              rows={2}
              disabled={uploading}
              className={`${field} py-2`}
              value={v.description}
              onChange={(e) => setV({ ...v, description: e.target.value })}
            />
          </Labelled>

          {uploading && (
            <div className="space-y-1 rounded-xl border border-violet-200 bg-violet-50/60 p-3">
              <div className="flex items-center justify-between text-xs font-semibold text-violet-900">
                <span>Uploading {selectedFile?.name}…</span>
                <span>{progress}%</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-violet-200">
                <div className="h-full bg-violet-600 transition-all" style={{ width: `${progress}%` }} />
              </div>
            </div>
          )}

          {failure && (
            <p role="alert" className="text-sm font-semibold text-red-700">
              {failure}
            </p>
          )}
          {done && (
            <p role="status" className="text-sm font-semibold text-emerald-700">
              {done}
            </p>
          )}

          <div className="flex flex-wrap gap-2">
            <Button type="submit" busy={uploading} disabled={!selectedFile || uploading}>
              {uploading ? `Uploading (${progress}%)…` : 'Upload & Save Material'}
            </Button>
            {uploading && (
              <Button type="button" variant="outline" onClick={() => abortRef.current?.abort()}>
                Cancel Upload
              </Button>
            )}
          </div>
        </form>
      ) : (
        <form onSubmit={addLink} aria-label="Add link material" className="space-y-3">
          <Labelled id="link-title" label="Title">
            <input id="link-title" className={field} value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} />
          </Labelled>
          <Labelled id="link-url" label="Web link" hint="Starts with https://">
            <input id="link-url" inputMode="url" className={field} value={v.url} onChange={(e) => setV({ ...v, url: e.target.value })} />
          </Labelled>
          <Labelled id="link-description" label="Description (optional)">
            <textarea id="link-description" rows={2} className={`${field} py-2`} value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} />
          </Labelled>
          {failure && (
            <p role="alert" className="text-sm font-semibold text-red-700">
              {failure}
            </p>
          )}
          {done && (
            <p role="status" className="text-sm font-semibold text-emerald-700">
              {done}
            </p>
          )}
          <Button type="submit" busy={createLink.isPending}>
            {createLink.isPending ? 'Saving…' : 'Add link'}
          </Button>
        </form>
      )}
    </Card>
  );
}

function MaterialRow({ r, tree, editable }: { r: Resource; tree: ContentTree | null; editable: boolean }) {
  const [editing, setEditing] = useState(false);
  const [v, setV] = useState({ title: r.title, description: r.description ?? '', accessLevel: r.accessLevel });
  const [attachTo, setAttachTo] = useState('');
  const [downloading, setDownloading] = useState(false);
  const [failure, setFailure] = useState('');
  const [done, setDone] = useState('');
  const update = useUpdateResource();
  const remove = useDeleteResource();
  const attach = useAttachResource();
  const detach = useDetachResource();
  const used = lessonsUsing(tree, r.id);
  const lessons = bySequence(
    (tree?.modules ?? []).flatMap((m) => m.lessons.map((l) => ({ ...l, moduleTitle: m.title, sequenceNumber: l.sequenceNumber }))),
  );

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setFailure('');
    setDone('');
    if (!v.title.trim()) {
      setFailure('Enter a title.');
      return;
    }
    const before = { title: r.title, description: r.description ?? '', accessLevel: r.accessLevel };
    const body = changedFields(
      { title: v.title.trim(), description: v.description.trim(), accessLevel: v.accessLevel } as Record<string, unknown>,
      before,
    );
    if (!Object.keys(body).length) {
      setEditing(false);
      return;
    }
    try {
      await update.mutateAsync({ id: r.id, body });
      setEditing(false);
      setDone('Material saved.');
    } catch (err) {
      setFailure(msg(err, 'The material could not be saved.'));
    }
  };

  const downloadFile = async () => {
    setFailure('');
    setDownloading(true);
    try {
      const blob = await apiFile(`/resources/${r.id}/download`);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = r.title || 'course-material';
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setFailure(msg(err, 'Could not download this file.'));
    } finally {
      setDownloading(false);
    }
  };

  const doAttach = async () => {
    setFailure('');
    setDone('');
    try {
      await attach.mutateAsync({ lessonId: attachTo, resourceId: r.id });
      setAttachTo('');
      setDone('Material added to the lesson.');
    } catch (err) {
      setFailure(msg(err, 'The material could not be added.'));
    }
  };

  const doDetach = async (lessonId: string) => {
    setFailure('');
    setDone('');
    try {
      await detach.mutateAsync({ lessonId, resourceId: r.id });
      setDone('Material removed from the lesson.');
    } catch (err) {
      setFailure(msg(err, 'The material could not be removed.'));
    }
  };

  return (
    <li className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="truncate font-bold">{r.title}</h3>
          <p className="text-xs text-slate-500">
            {RESOURCE_LABEL[r.resourceType] ?? r.resourceType} · {r.externalUrl ? 'Link' : r.mimeType ?? 'File'} ·{' '}
            {fileSize(r.fileSizeBytes)} · uploaded {date(r.createdAt)}
          </p>
        </div>
        <span className="rounded-full bg-slate-100 px-2 py-1 text-xs font-semibold">{availability(r)}</span>
      </div>
      {r.description && <p className="text-sm text-slate-700">{r.description}</p>}
      <dl className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
        <div>
          <dt className="inline text-slate-500">Visible to: </dt>
          <dd className="inline font-semibold">{accessLabel(r.accessLevel)}</dd>
        </div>
        <div>
          <dt className="inline text-slate-500">In this course: </dt>
          <dd className="inline font-semibold">
            {used.length ? used.map((u) => `${u.module} › ${u.lesson.title}`).join('; ') : 'Not attached to a lesson'}
          </dd>
        </div>
      </dl>

      <div className="flex flex-wrap items-center gap-2">
        {r.externalUrl && (
          <a
            href={r.externalUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-(--accent)"
          >
            Open link (new tab)
          </a>
        )}
        {r.storageKey && (
          <Button type="button" variant="outline" busy={downloading} onClick={() => void downloadFile()}>
            <Download className="h-4 w-4" /> Download file
          </Button>
        )}
        {!editing && (
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="min-h-11 rounded-lg border border-slate-300 px-4 text-sm font-semibold"
          >
            Edit details of {r.title}
          </button>
        )}
        <ConfirmButton
          label="Delete"
          question={`Delete “${r.title}” and remove its stored file?`}
          keep="Keep it"
          busy={remove.isPending}
          onConfirm={() => {
            setFailure('');
            void remove.mutateAsync(r.id).catch((err) => setFailure(msg(err, 'Could not delete material.')));
          }}
        />
      </div>

      {editing && (
        <form onSubmit={save} aria-label={`Edit ${r.title}`} className="space-y-3 rounded-xl bg-slate-50 p-3">
          <Labelled id={`t-${r.id}`} label="Title">
            <input id={`t-${r.id}`} className={field} value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} />
          </Labelled>
          <Labelled id={`d-${r.id}`} label="Description">
            <textarea id={`d-${r.id}`} rows={2} className={`${field} py-2`} value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} />
          </Labelled>
          <Labelled id={`a-${r.id}`} label="Visible to">
            <select id={`a-${r.id}`} className={field} value={v.accessLevel} onChange={(e) => setV({ ...v, accessLevel: e.target.value })}>
              {ACCESS_LEVELS.map(([c, l]) => (
                <option key={c} value={c}>
                  {l}
                </option>
              ))}
            </select>
          </Labelled>
          <div className="flex gap-2">
            <Button type="submit" busy={update.isPending}>
              {update.isPending ? 'Saving…' : 'Save material'}
            </Button>
            <button
              type="button"
              onClick={() => {
                setEditing(false);
                setV({ title: r.title, description: r.description ?? '', accessLevel: r.accessLevel });
              }}
              className="min-h-11 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {editable && (
        <div className="space-y-2">
          {used.map((u) => (
            <button
              key={u.lesson.id}
              type="button"
              disabled={detach.isPending}
              onClick={() => void doDetach(u.lesson.id)}
              className="mr-2 min-h-11 rounded-lg border border-red-300 px-3 text-sm font-semibold text-red-700"
            >
              Remove from {u.lesson.title}
            </button>
          ))}
          <div className="flex flex-wrap items-end gap-2">
            <div className="flex min-w-48 flex-1 flex-col gap-1 text-sm font-semibold">
              <label htmlFor={`l-${r.id}`}>Add {r.title} to a lesson</label>
              <select id={`l-${r.id}`} className={field} value={attachTo} onChange={(e) => setAttachTo(e.target.value)}>
                <option value="">Choose a lesson</option>
                {lessons
                  .filter((l) => !used.some((u) => u.lesson.id === l.id))
                  .map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.moduleTitle} › {l.title}
                    </option>
                  ))}
              </select>
            </div>
            <Button type="button" busy={attach.isPending} disabled={!attachTo} onClick={() => void doAttach()}>
              Add to lesson
            </Button>
          </div>
        </div>
      )}
      {failure && (
        <p role="alert" className="text-sm font-semibold text-red-700">
          {failure}
        </p>
      )}
      {done && (
        <p role="status" className="text-sm font-semibold text-emerald-700">
          {done}
        </p>
      )}
    </li>
  );
}

export function TeachingMaterialList({ courseId }: { courseId: string }) {
  const resources = useMyResources();
  const versions = useVersions(courseId);
  const state = versions.data ? editState(versions.data) : null;
  const shown = state?.draft ?? state?.inReview ?? state?.published ?? null;
  const tree = useContentTree(courseId, shown?.id ?? null);
  const [onlyCourse, setOnlyCourse] = useState(false);
  const [q, setQ] = useState('');

  if (resources.isError) return <ErrorState message={resources.error.message} onRetry={() => void resources.refetch()} />;
  if (!resources.data || !versions.data) return <LoadingState />;
  const list = resources.data
    .filter((r) => !q.trim() || r.title.toLowerCase().includes(q.trim().toLowerCase()))
    .filter((r) => !onlyCourse || lessonsUsing(tree.data ?? null, r.id).length > 0);
  const editable = state?.state === 'DRAFT';
  return (
    <div className="space-y-4">
      <MaterialUpload />
      <Card title="Your teaching materials">
        <form role="search" aria-label="Filter materials" className="mb-3 flex flex-wrap items-end gap-3" onSubmit={(e) => e.preventDefault()}>
          <div className="flex min-w-48 flex-1 flex-col gap-1 text-sm font-semibold">
            <label htmlFor="mat-search">Search by title</label>
            <input id="mat-search" type="search" className={field} value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input type="checkbox" checked={onlyCourse} onChange={(e) => setOnlyCourse(e.target.checked)} /> Only materials used in this course
          </label>
        </form>
        {!resources.data.length ? (
          <EmptyState title="You have no teaching materials">Materials you own appear here.</EmptyState>
        ) : list.length ? (
          <ul className="space-y-3">
            {list.map((r) => (
              <MaterialRow key={r.id} r={r} tree={tree.data ?? null} editable={editable} />
            ))}
          </ul>
        ) : (
          <EmptyState title="No materials match these filters" />
        )}
        {!editable && resources.data.length > 0 && (
          <p className="mt-3 text-xs text-slate-500">
            Adding or removing materials on lessons needs a draft version. Open Curriculum to create one.
          </p>
        )}
      </Card>
    </div>
  );
}
