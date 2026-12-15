'use client';

import { ChevronDown, ChevronRight, ChevronUp, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useApi } from '@/components/query';
import { Button, Card, EmptyState, ErrorState, LoadingState, Unavailable } from '@/components/ui';
import {
  useContentTree, useCreateDraft, useCreateLesson, useCreateModule, useDeleteLesson, useDeleteModule, useReorderLesson, useReorderModule,
  useSubmitVersionForReview, useUpdateLesson, useUpdateModule, useVersions,
} from '@/hooks/course-content';
import {
  blockForSave, blocksLink, blocksText, isWebUrl, setBlock, type LessonBlock,
  bySequence, changedFields, editState, emptyLesson, emptyModule, lessonPayload, lessonValues, LESSON_TYPES, moduleValues, modulePayload,
  moveTarget, validateLesson, validateModule, type CourseModule, type Lesson, type LessonValues, type ModuleValues,
} from '@/lib/course-content';
import { ConfirmDialog, Labelled, field } from './shared';

const msg = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

// ------------------------------------------------------------------ editors

export function ModuleEditor({ initial, submitLabel, onSubmit, onCancel }: {
  initial: ModuleValues; submitLabel: string; onSubmit: (v: ModuleValues) => Promise<void>; onCancel: () => void;
}) {
  const [v, setV] = useState(initial);
  const [errors, setErrors] = useState<Partial<Record<keyof ModuleValues, string>>>({});
  const [failure, setFailure] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const found = validateModule(v);
    setErrors(found); setFailure('');
    if (Object.keys(found).length) return;
    setBusy(true);
    try { await onSubmit(v); } catch (err) { setFailure(msg(err, 'The module could not be saved.')); } finally { setBusy(false); }
  };
  return (
    <form onSubmit={submit} aria-label="Module" className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
      <Labelled id="module-title" label="Module title" error={errors.title}><input id="module-title" className={field} value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} aria-invalid={!!errors.title} /></Labelled>
      <Labelled id="module-description" label="Description" error={errors.description}><textarea id="module-description" rows={2} className={`${field} py-2`} value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} /></Labelled>
      <Labelled id="module-minutes" label="Estimated minutes" error={errors.minutes}><input id="module-minutes" inputMode="numeric" className={field} value={v.minutes} onChange={(e) => setV({ ...v, minutes: e.target.value })} /></Labelled>
      {failure && <p role="alert" className="text-sm font-semibold text-red-700">{failure}</p>}
      <div className="flex gap-2"><Button type="submit" busy={busy}>{busy ? 'Saving…' : submitLabel}</Button><button type="button" disabled={busy} onClick={onCancel} className="min-h-11 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold">Cancel</button></div>
    </form>
  );
}

export function LessonEditor({ initial, submitLabel, onSubmit, onCancel }: {
  initial: LessonValues; submitLabel: string; onSubmit: (v: LessonValues) => Promise<void>; onCancel: () => void;
}) {
  const [v, setV] = useState(initial);
  const [errors, setErrors] = useState<Partial<Record<keyof LessonValues, string>>>({});
  const [failure, setFailure] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const found = validateLesson(v);
    setErrors(found); setFailure('');
    if (Object.keys(found).length) return;
    setBusy(true);
    try { await onSubmit(v); } catch (err) { setFailure(msg(err, 'The lesson could not be saved.')); } finally { setBusy(false); }
  };
  return (
    <form onSubmit={submit} aria-label="Lesson" className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
      <Labelled id="lesson-title" label="Lesson title" error={errors.title}><input id="lesson-title" className={field} value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} aria-invalid={!!errors.title} /></Labelled>
      <div className="grid gap-3 sm:grid-cols-2">
        <Labelled id="lesson-type" label="Lesson type" error={errors.lessonType}>
          <select id="lesson-type" className={field} value={v.lessonType} onChange={(e) => setV({ ...v, lessonType: e.target.value })}>{LESSON_TYPES.map(([c, l]) => <option key={c} value={c}>{l}</option>)}</select>
        </Labelled>
        <Labelled id="lesson-minutes" label="Estimated minutes" error={errors.minutes}><input id="lesson-minutes" inputMode="numeric" className={field} value={v.minutes} onChange={(e) => setV({ ...v, minutes: e.target.value })} /></Labelled>
      </div>
      <Labelled id="lesson-description" label="Description" error={errors.description}><textarea id="lesson-description" rows={2} className={`${field} py-2`} value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} /></Labelled>
      <Labelled id="lesson-objectives" label="Learning objectives" hint="One per line, up to 30." error={errors.objectives}><textarea id="lesson-objectives" rows={3} className={`${field} py-2`} value={v.objectives} onChange={(e) => setV({ ...v, objectives: e.target.value })} /></Labelled>
      <div className="flex flex-wrap gap-4 text-sm">
        <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={v.isMandatory} onChange={(e) => setV({ ...v, isMandatory: e.target.checked })} /> Required for completion</label>
        <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={v.isPreview} onChange={(e) => setV({ ...v, isPreview: e.target.checked })} /> Free preview lesson</label>
      </div>
      <p className="text-xs text-slate-500">Saving keeps this lesson in the draft. It is not shown to students until the course version is published by an administrator.</p>
      {failure && <p role="alert" className="text-sm font-semibold text-red-700">{failure}</p>}
      <div className="flex gap-2"><Button type="submit" busy={busy}>{busy ? 'Saving…' : submitLabel}</Button><button type="button" disabled={busy} onClick={onCancel} className="min-h-11 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold">Cancel</button></div>
    </form>
  );
}

/** Writes a lesson's text and an optional web link. Other content blocks are kept as they are. */
export function LessonContentEditor({ lessonId, onClose, onSaved }: { lessonId: string; onClose: () => void; onSaved: () => void }) {
  const lesson = useApi<{ contentBlocks: LessonBlock[] }>(`/lessons/${lessonId}`);
  const update = useUpdateLesson();
  const [text, setText] = useState<string | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const [failure, setFailure] = useState('');
  if (lesson.isError) return <ErrorState message={lesson.error.message} onRetry={() => void lesson.refetch()} />;
  if (!lesson.data) return <LoadingState />;
  const blocks = lesson.data.contentBlocks ?? [];
  const textValue = text ?? blocksText(blocks);
  const linkValue = link ?? blocksLink(blocks);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setFailure('');
    const url = linkValue.trim();
    if (url && !isWebUrl(url)) { setFailure('The link must start with http:// or https://.'); return; }
    let next = setBlock(blocks, 'TEXT', textValue.trim() ? { text: textValue.trim() } : null);
    next = setBlock(next, 'EXTERNAL_LINK', url ? { url } : null);
    try { await update.mutateAsync({ id: lessonId, body: { contentBlocks: next.map(blockForSave) } }); onSaved(); } catch (err) { setFailure(msg(err, 'The lesson content could not be saved.')); }
  };
  return (
    <form onSubmit={save} aria-label="Lesson content" className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
      <Labelled id={`content-text-${lessonId}`} label="Lesson text" hint="Shown to students above the materials."><textarea id={`content-text-${lessonId}`} rows={8} className={`${field} py-2`} value={textValue} onChange={(e) => setText(e.target.value)} /></Labelled>
      <Labelled id={`content-link-${lessonId}`} label="External link (optional)" hint="A web address students can open. Files cannot be uploaded yet."><input id={`content-link-${lessonId}`} inputMode="url" className={field} value={linkValue} onChange={(e) => setLink(e.target.value)} /></Labelled>
      {failure && <p role="alert" className="text-sm font-semibold text-red-700">{failure}</p>}
      <div className="flex gap-2"><Button type="submit" busy={update.isPending}>{update.isPending ? 'Saving…' : 'Save content'}</Button><button type="button" disabled={update.isPending} onClick={onClose} className="min-h-11 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold">Close</button></div>
    </form>
  );
}

// ------------------------------------------------------------------ tree

type Pending = { kind: 'module'; item: CourseModule } | { kind: 'lesson'; item: Lesson } | null;

function ModuleNode({ mod, index, count, editable }: { mod: CourseModule; index: number; count: number; editable: boolean }) {
  const [open, setOpen] = useState(true);
  const [mode, setMode] = useState<'idle' | 'edit' | 'addLesson'>('idle');
  const [editLesson, setEditLesson] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending>(null);
  const [failure, setFailure] = useState('');
  const [done, setDone] = useState('');
  const updateModule = useUpdateModule();
  const deleteModule = useDeleteModule();
  const reorder = useReorderModule();
  const createLesson = useCreateLesson();
  const updateLesson = useUpdateLesson();
  const deleteLesson = useDeleteLesson();
  const reorderLesson = useReorderLesson();
  const [contentLesson, setContentLesson] = useState<string | null>(null);
  const moveLesson = async (id: string, to: number | null) => {
    if (!to) return;
    setFailure(''); setDone('');
    try { await reorderLesson.mutateAsync({ id, sequenceNumber: to }); setDone('Lesson order updated.'); } catch (e) { setFailure(msg(e, 'The lesson could not be moved.')); }
  };
  const lessons = bySequence(mod.lessons);
  const up = moveTarget(index, count, -1);
  const down = moveTarget(index, count, 1);

  const move = async (to: number | null) => {
    if (!to) return;
    setFailure(''); setDone('');
    try { await reorder.mutateAsync({ id: mod.id, sequenceNumber: to }); setDone('Module order updated.'); } catch (e) { setFailure(msg(e, 'The module could not be moved.')); }
  };
  const confirmDelete = async () => {
    if (!pending) return;
    setFailure('');
    try {
      if (pending.kind === 'module') await deleteModule.mutateAsync(pending.item.id); else await deleteLesson.mutateAsync(pending.item.id);
      setPending(null);
    } catch (e) { setFailure(msg(e, 'The item could not be deleted.')); }
  };
  const deleting = deleteModule.isPending || deleteLesson.isPending;

  return (
    <li className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" aria-expanded={open} aria-controls={`mod-${mod.id}`} onClick={() => setOpen((o) => !o)} className="flex min-h-11 min-w-0 flex-1 items-center gap-2 text-left">
          {open ? <ChevronDown className="size-4 shrink-0" aria-hidden /> : <ChevronRight className="size-4 shrink-0" aria-hidden />}
          <span className="min-w-0">
            <span className="block truncate font-bold">{mod.title}</span>
            <span className="text-xs text-slate-500">Module {index + 1} · {lessons.length} lesson{lessons.length === 1 ? '' : 's'}{mod.estimatedDurationMinutes ? ` · ${mod.estimatedDurationMinutes} min` : ''}</span>
          </span>
        </button>
        {editable && (
          <div className="flex flex-wrap gap-1">
            <button type="button" aria-label={`Move module ${mod.title} up`} disabled={!up || reorder.isPending} onClick={() => void move(up)} className="flex size-11 items-center justify-center rounded-lg border border-slate-300 disabled:opacity-40"><ChevronUp className="size-4" /></button>
            <button type="button" aria-label={`Move module ${mod.title} down`} disabled={!down || reorder.isPending} onClick={() => void move(down)} className="flex size-11 items-center justify-center rounded-lg border border-slate-300 disabled:opacity-40"><ChevronDown className="size-4" /></button>
            <button type="button" aria-label={`Edit module ${mod.title}`} onClick={() => setMode('edit')} className="flex size-11 items-center justify-center rounded-lg border border-slate-300"><Pencil className="size-4" /></button>
            <button type="button" aria-label={`Delete module ${mod.title}`} onClick={() => setPending({ kind: 'module', item: mod })} className="flex size-11 items-center justify-center rounded-lg border border-red-300 text-red-700"><Trash2 className="size-4" /></button>
          </div>
        )}
      </div>
      {failure && <p role="alert" className="mt-2 text-sm font-semibold text-red-700">{failure}</p>}
      {done && <p role="status" className="mt-2 text-sm font-semibold text-emerald-700">{done}</p>}

      {mode === 'edit' && (
        <div className="mt-3">
          <ModuleEditor initial={moduleValues(mod)} submitLabel="Save module" onCancel={() => setMode('idle')}
            onSubmit={async (v) => {
              const body = changedFields(modulePayload(v) as Record<string, unknown>, modulePayload(moduleValues(mod)) as Record<string, unknown>);
              if (Object.keys(body).length) await updateModule.mutateAsync({ id: mod.id, body });
              setMode('idle'); setDone('Module saved.');
            }} />
        </div>
      )}

      {open && (
        <div id={`mod-${mod.id}`} className="mt-3 space-y-2 border-l-2 border-purple-100 pl-3">
          {mod.description && <p className="text-sm text-slate-600">{mod.description}</p>}
          {lessons.length ? (
            <ol className="space-y-2">
              {lessons.map((l, i) => (
                <li key={l.id} className="rounded-xl border border-slate-200 p-3">
                  {editLesson === l.id ? (
                    <LessonEditor initial={lessonValues(l)} submitLabel="Save lesson" onCancel={() => setEditLesson(null)}
                      onSubmit={async (v) => {
                        const body = changedFields(lessonPayload(v) as Record<string, unknown>, lessonPayload(lessonValues(l)) as Record<string, unknown>);
                        if (Object.keys(body).length) await updateLesson.mutateAsync({ id: l.id, body });
                        setEditLesson(null); setDone('Lesson saved.');
                      }} />
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold">{i + 1}. {l.title}</p>
                        <p className="text-xs text-slate-500">
                          {LESSON_TYPES.find(([c]) => c === l.lessonType)?.[1] ?? l.lessonType}{l.durationMinutes ? ` · ${l.durationMinutes} min` : ''}{l.isPreview ? ' · preview' : ''}{l.isMandatory ? '' : ' · optional'} · {l.status.toLowerCase()}
                          {(l.resources?.length ?? 0) > 0 && ` · ${l.resources!.length} material${l.resources!.length === 1 ? '' : 's'}`}
                        </p>
                      </div>
                      {editable && (
                        <div className="flex flex-wrap gap-1">
                          <button type="button" aria-label={`Move lesson ${l.title} up`} disabled={!moveTarget(i, lessons.length, -1) || reorderLesson.isPending} onClick={() => void moveLesson(l.id, moveTarget(i, lessons.length, -1))} className="flex size-11 items-center justify-center rounded-lg border border-slate-300 disabled:opacity-40"><ChevronUp className="size-4" /></button>
                          <button type="button" aria-label={`Move lesson ${l.title} down`} disabled={!moveTarget(i, lessons.length, 1) || reorderLesson.isPending} onClick={() => void moveLesson(l.id, moveTarget(i, lessons.length, 1))} className="flex size-11 items-center justify-center rounded-lg border border-slate-300 disabled:opacity-40"><ChevronDown className="size-4" /></button>
                          <button type="button" aria-label={`Edit content of ${l.title}`} onClick={() => setContentLesson(contentLesson === l.id ? null : l.id)} className="min-h-11 rounded-lg border border-slate-300 px-3 text-xs font-semibold">Content</button>
                          <button type="button" aria-label={`Edit lesson ${l.title}`} onClick={() => setEditLesson(l.id)} className="flex size-11 items-center justify-center rounded-lg border border-slate-300"><Pencil className="size-4" /></button>
                          <button type="button" aria-label={`Delete lesson ${l.title}`} onClick={() => setPending({ kind: 'lesson', item: l })} className="flex size-11 items-center justify-center rounded-lg border border-red-300 text-red-700"><Trash2 className="size-4" /></button>
                        </div>
                      )}
                    </div>
                  )}
                  {contentLesson === l.id && editable && (
                    <div className="mt-3"><LessonContentEditor lessonId={l.id} onClose={() => setContentLesson(null)} onSaved={() => { setContentLesson(null); setDone('Lesson content saved.'); }} /></div>
                  )}
                </li>
              ))}
            </ol>
          ) : <p className="text-sm text-slate-500">No lessons in this module yet.</p>}
          {editable && mode !== 'addLesson' && (
            <button type="button" onClick={() => setMode('addLesson')} className="flex min-h-11 items-center gap-2 rounded-lg border border-dashed border-slate-400 px-3 text-sm font-semibold"><Plus className="size-4" aria-hidden /> Add lesson to {mod.title}</button>
          )}
          {mode === 'addLesson' && (
            <LessonEditor initial={emptyLesson()} submitLabel="Add lesson" onCancel={() => setMode('idle')}
              onSubmit={async (v) => { await createLesson.mutateAsync({ moduleId: mod.id, body: lessonPayload(v) }); setMode('idle'); setDone('Lesson added to the draft.'); }} />
          )}
        </div>
      )}

      {pending && (
        <ConfirmDialog title={pending.kind === 'module' ? 'Delete this module?' : 'Delete this lesson?'} confirm="Delete" busy={deleting} error={failure}
          onCancel={() => { setPending(null); setFailure(''); }} onConfirm={() => void confirmDelete()}>
          <p><strong>{pending.item.title}</strong> will be removed from the draft{pending.kind === 'module' ? ', together with all of its lessons' : ''}. Published versions that students use are not touched. This cannot be undone.</p>
        </ConfirmDialog>
      )}
    </li>
  );
}

// ------------------------------------------------------------------ page body

export function CurriculumTree({ courseId }: { courseId: string }) {
  const versions = useVersions(courseId);
  const state = versions.data ? editState(versions.data) : null;
  const shown = state?.draft ?? state?.inReview ?? state?.published ?? null;
  const tree = useContentTree(courseId, shown?.id ?? null);
  const createDraft = useCreateDraft(courseId);
  const createModule = useCreateModule(courseId);
  const submitReview = useSubmitVersionForReview();
  const [submitted, setSubmitted] = useState('');
  const [adding, setAdding] = useState(false);
  const [failure, setFailure] = useState('');

  if (versions.isError) return <ErrorState message={versions.error.message} onRetry={() => void versions.refetch()} />;
  if (!versions.data || !state) return <LoadingState />;

  const startDraft = async () => {
    setFailure('');
    try { await createDraft.mutateAsync({ cloneFromVersionId: state.published?.id, changeSummary: 'Edited from the tutor portal' }); } catch (e) { setFailure(msg(e, 'A draft could not be created.')); }
  };
  const editable = state.state === 'DRAFT';
  const modules = bySequence(tree.data?.modules ?? []);

  return (
    <div className="space-y-4">
      <Card title="Version">
        {state.state === 'DRAFT' && (
          <div className="space-y-2">
            <p className="text-sm">You are editing <strong>draft version {state.draft!.versionNumber}</strong>. Students keep seeing the published version until an administrator reviews and publishes this one.</p>
            <Button type="button" busy={submitReview.isPending} disabled={!modules.length}
              onClick={async () => { setFailure(''); setSubmitted(''); try { await submitReview.mutateAsync({ versionId: state.draft!.id, notes: 'Submitted from the tutor portal' }); setSubmitted('Submitted for review. An administrator will review it.'); } catch (e) { setFailure(msg(e, 'The draft could not be submitted for review.')); } }}>
              {submitReview.isPending ? 'Submitting…' : 'Submit changes for review'}
            </Button>
            {!modules.length && <p className="text-xs text-slate-500">Add at least one module before submitting.</p>}
          </div>
        )}
        {submitted && <p role="status" className="mt-2 text-sm font-semibold text-emerald-700">{submitted}</p>}
        {state.state === 'IN_REVIEW' && <p className="text-sm">Version {state.inReview!.versionNumber} is <strong>in review</strong> and cannot be edited.</p>}
        {state.state === 'READ_ONLY' && (
          <div className="space-y-2">
            <p className="text-sm">Published version {state.published!.versionNumber} is read-only. Create a draft copy to make changes.</p>
            <Button type="button" busy={createDraft.isPending} onClick={() => void startDraft()}>{createDraft.isPending ? 'Creating…' : 'Create draft to edit'}</Button>
          </div>
        )}
        {state.state === 'EMPTY' && (
          <div className="space-y-2">
            <p className="text-sm">This course has no content version yet.</p>
            <Button type="button" busy={createDraft.isPending} onClick={() => void startDraft()}>{createDraft.isPending ? 'Creating…' : 'Start a draft'}</Button>
          </div>
        )}
        {failure && <p role="alert" className="mt-2 text-sm font-semibold text-red-700">{failure}</p>}
        <p className="mt-3 text-xs text-slate-500">
          Curriculum here is Course → Module → Lesson. The platform has no chapter level for tutors. A finished draft is sent for review, and an administrator approves and publishes it. Published versions are never overwritten while you edit.
        </p>
      </Card>

      {tree.isError ? <ErrorState message={tree.error.message} onRetry={() => void tree.refetch()} />
        : !tree.data && shown ? <LoadingState />
        : (
          <>
            {modules.length ? (
              <ol aria-label="Modules" className="space-y-3">
                {modules.map((m, i) => <ModuleNode key={m.id} mod={m} index={i} count={modules.length} editable={editable} />)}
              </ol>
            ) : <EmptyState title="This course has no modules yet">{editable ? 'Add the first module below.' : 'Create a draft to start building the curriculum.'}</EmptyState>}
            {editable && (adding ? (
              <ModuleEditor initial={emptyModule()} submitLabel="Add module" onCancel={() => setAdding(false)}
                onSubmit={async (v) => { await createModule.mutateAsync(modulePayload(v)); setAdding(false); }} />
            ) : (
              <button type="button" onClick={() => setAdding(true)} className="flex min-h-11 items-center gap-2 rounded-lg border border-dashed border-slate-400 px-3 text-sm font-semibold"><Plus className="size-4" aria-hidden /> Add module</button>
            ))}
          </>
        )}
      {!editable && state.state !== 'EMPTY' && <Unavailable title="Editing is switched off">Modules and lessons can be changed only in a draft version.</Unavailable>}
    </div>
  );
}
