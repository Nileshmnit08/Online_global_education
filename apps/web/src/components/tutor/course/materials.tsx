'use client';

import { useState } from 'react';
import { Button, Card, EmptyState, ErrorState, LoadingState, Unavailable } from '@/components/ui';
import { useAttachResource, useContentTree, useCreateLinkResource, useDetachResource, useMyResources, useUpdateResource, useVersions } from '@/hooks/course-content';
import {
  ACCESS_LEVELS, accessLabel, availability, bySequence, changedFields, editState, fileSize, isWebUrl, lessonsUsing, RESOURCE_LABEL,
  type ContentTree, type Resource,
} from '@/lib/course-content';
import { Labelled, field } from './shared';

const msg = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);
const date = (iso: string) => new Date(iso).toLocaleDateString(undefined, { dateStyle: 'medium' });

/** Upload is shown as unavailable because there is no connected storage service; links work. */
export function MaterialUpload() {
  const create = useCreateLinkResource();
  const [v, setV] = useState({ title: '', url: '', description: '' });
  const [failure, setFailure] = useState('');
  const [done, setDone] = useState('');
  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    setFailure(''); setDone('');
    if (!v.title.trim()) { setFailure('Enter a title.'); return; }
    if (!isWebUrl(v.url.trim())) { setFailure('Enter a link that starts with http:// or https://.'); return; }
    try {
      await create.mutateAsync({ resourceType: 'REFERENCE_LINK', title: v.title.trim(), externalUrl: v.url.trim(), accessLevel: 'ENROLLED', ...(v.description.trim() ? { description: v.description.trim() } : {}) });
      setV({ title: '', url: '', description: '' }); setDone('Link material created. Add it to a lesson below.');
    } catch (err) { setFailure(msg(err, 'The link could not be saved.')); }
  };
  return (
    <Card title="Add material">
      <form onSubmit={add} aria-label="Add link material" className="space-y-3">
        <Labelled id="link-title" label="Title"><input id="link-title" className={field} value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} /></Labelled>
        <Labelled id="link-url" label="Web link" hint="Starts with https://"><input id="link-url" inputMode="url" className={field} value={v.url} onChange={(e) => setV({ ...v, url: e.target.value })} /></Labelled>
        <Labelled id="link-description" label="Description (optional)"><textarea id="link-description" rows={2} className={`${field} py-2`} value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} /></Labelled>
        {failure && <p role="alert" className="text-sm font-semibold text-red-700">{failure}</p>}
        {done && <p role="status" className="text-sm font-semibold text-emerald-700">{done}</p>}
        <Button type="submit" busy={create.isPending}>{create.isPending ? 'Saving…' : 'Add link'}</Button>
      </form>
      <div className="mt-4">
        <Unavailable title="Uploading files is not available yet">
          The platform checks file type, extension and size (PDF, Word, slides, images, audio, video; up to 50 MB for documents and 15 MB for images), but no file storage service is connected, so a file cannot be saved. Nothing is uploaded from this page so that no half-created material is left behind. Web links work.
        </Unavailable>
      </div>
    </Card>
  );
}

function MaterialRow({ r, tree, editable }: { r: Resource; tree: ContentTree | null; editable: boolean }) {
  const [editing, setEditing] = useState(false);
  const [v, setV] = useState({ title: r.title, description: r.description ?? '', accessLevel: r.accessLevel });
  const [attachTo, setAttachTo] = useState('');
  const [failure, setFailure] = useState('');
  const [done, setDone] = useState('');
  const update = useUpdateResource();
  const attach = useAttachResource();
  const detach = useDetachResource();
  const used = lessonsUsing(tree, r.id);
  const lessons = bySequence((tree?.modules ?? []).flatMap((m) => m.lessons.map((l) => ({ ...l, moduleTitle: m.title, sequenceNumber: l.sequenceNumber }))));

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setFailure(''); setDone('');
    if (!v.title.trim()) { setFailure('Enter a title.'); return; }
    const before = { title: r.title, description: r.description ?? '', accessLevel: r.accessLevel };
    const body = changedFields({ title: v.title.trim(), description: v.description.trim(), accessLevel: v.accessLevel } as Record<string, unknown>, before);
    if (!Object.keys(body).length) { setEditing(false); return; }
    try { await update.mutateAsync({ id: r.id, body }); setEditing(false); setDone('Material saved.'); } catch (err) { setFailure(msg(err, 'The material could not be saved.')); }
  };
  const doAttach = async () => {
    setFailure(''); setDone('');
    try { await attach.mutateAsync({ lessonId: attachTo, resourceId: r.id }); setAttachTo(''); setDone('Material added to the lesson.'); } catch (err) { setFailure(msg(err, 'The material could not be added.')); }
  };
  const doDetach = async (lessonId: string) => {
    setFailure(''); setDone('');
    try { await detach.mutateAsync({ lessonId, resourceId: r.id }); setDone('Material removed from the lesson.'); } catch (err) { setFailure(msg(err, 'The material could not be removed.')); }
  };

  return (
    <li className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="truncate font-bold">{r.title}</h3>
          <p className="text-xs text-slate-500">{RESOURCE_LABEL[r.resourceType] ?? r.resourceType} · {r.externalUrl ? 'Link' : r.mimeType ?? 'File'} · {fileSize(r.fileSizeBytes)} · uploaded {date(r.createdAt)}</p>
        </div>
        <span className="rounded-full bg-slate-100 px-2 py-1 text-xs font-semibold">{availability(r)}</span>
      </div>
      {r.description && <p className="text-sm text-slate-700">{r.description}</p>}
      <dl className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
        <div><dt className="inline text-slate-500">Visible to: </dt><dd className="inline font-semibold">{accessLabel(r.accessLevel)}</dd></div>
        <div><dt className="inline text-slate-500">In this course: </dt><dd className="inline font-semibold">{used.length ? used.map((u) => `${u.module} › ${u.lesson.title}`).join('; ') : 'Not attached to a lesson'}</dd></div>
      </dl>
      {r.externalUrl && <a href={r.externalUrl} target="_blank" rel="noopener noreferrer" className="inline-block text-sm font-semibold text-(--accent) underline">Open link (new tab)</a>}
      {r.storageKey && <p className="text-xs text-slate-500">Stored files cannot be downloaded from this page: the platform’s storage service is not connected.</p>}

      {editing ? (
        <form onSubmit={save} aria-label={`Edit ${r.title}`} className="space-y-3 rounded-xl bg-slate-50 p-3">
          <Labelled id={`t-${r.id}`} label="Title"><input id={`t-${r.id}`} className={field} value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} /></Labelled>
          <Labelled id={`d-${r.id}`} label="Description"><textarea id={`d-${r.id}`} rows={2} className={`${field} py-2`} value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} /></Labelled>
          <Labelled id={`a-${r.id}`} label="Visible to"><select id={`a-${r.id}`} className={field} value={v.accessLevel} onChange={(e) => setV({ ...v, accessLevel: e.target.value })}>{ACCESS_LEVELS.map(([c, l]) => <option key={c} value={c}>{l}</option>)}</select></Labelled>
          <div className="flex gap-2"><Button type="submit" busy={update.isPending}>{update.isPending ? 'Saving…' : 'Save material'}</Button><button type="button" onClick={() => { setEditing(false); setV({ title: r.title, description: r.description ?? '', accessLevel: r.accessLevel }); }} className="min-h-11 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold">Cancel</button></div>
        </form>
      ) : <button type="button" onClick={() => setEditing(true)} className="min-h-11 rounded-lg border border-slate-300 px-4 text-sm font-semibold">Edit details of {r.title}</button>}

      {editable && (
        <div className="space-y-2">
          {used.map((u) => (
            <button key={u.lesson.id} type="button" disabled={detach.isPending} onClick={() => void doDetach(u.lesson.id)} className="mr-2 min-h-11 rounded-lg border border-red-300 px-3 text-sm font-semibold text-red-700">Remove from {u.lesson.title}</button>
          ))}
          <div className="flex flex-wrap items-end gap-2">
            <div className="flex min-w-48 flex-1 flex-col gap-1 text-sm font-semibold">
              <label htmlFor={`l-${r.id}`}>Add {r.title} to a lesson</label>
              <select id={`l-${r.id}`} className={field} value={attachTo} onChange={(e) => setAttachTo(e.target.value)}>
                <option value="">Choose a lesson</option>
                {lessons.filter((l) => !used.some((u) => u.lesson.id === l.id)).map((l) => <option key={l.id} value={l.id}>{l.moduleTitle} › {l.title}</option>)}
              </select>
            </div>
            <Button type="button" busy={attach.isPending} disabled={!attachTo} onClick={() => void doAttach()}>Add to lesson</Button>
          </div>
        </div>
      )}
      {failure && <p role="alert" className="text-sm font-semibold text-red-700">{failure}</p>}
      {done && <p role="status" className="text-sm font-semibold text-emerald-700">{done}</p>}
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
          <div className="flex min-w-48 flex-1 flex-col gap-1 text-sm font-semibold"><label htmlFor="mat-search">Search by title</label><input id="mat-search" type="search" className={field} value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={onlyCourse} onChange={(e) => setOnlyCourse(e.target.checked)} /> Only materials used in this course</label>
        </form>
        {!resources.data.length ? <EmptyState title="You have no teaching materials">Materials you own appear here.</EmptyState>
          : list.length ? <ul className="space-y-3">{list.map((r) => <MaterialRow key={r.id} r={r} tree={tree.data ?? null} editable={editable} />)}</ul>
          : <EmptyState title="No materials match these filters" />}
        {!editable && resources.data.length > 0 && <p className="mt-3 text-xs text-slate-500">Adding or removing materials on lessons needs a draft version. Open Curriculum to create one.</p>}
        <p className="mt-3 text-xs text-slate-500">The list shows every material you own, across courses. Replacing a file and deleting a material are not available: the platform has no operation for either.</p>
      </Card>
    </div>
  );
}
