'use client';

import { ArrowDown, ArrowUp } from 'lucide-react';
import { useState, type FormEvent, type KeyboardEvent } from 'react';
import { useCourseChange } from '@/hooks/courseAdmin';
import { blockInput, blocksWithText, isWebLink, lessonText, linesOf, type AdminCourse, type AdminLesson, type AdminModule } from '@/lib/courseAdmin';
import { Button, Card, EmptyState } from '../ui';
import { ConfirmButton, control, Labelled, Problem } from './shared';

/** Up and down controls. Positions are 1-based, as the API expects. */
function Move({ name, index, count, busy, onMove }: { name: string; index: number; count: number; busy: boolean; onMove: (position: number) => void }) {
  return (
    <>
      <Button variant="outline" aria-label={`Move ${name} up`} disabled={index === 0 || busy} onClick={() => onMove(index)}><ArrowUp className="size-4" aria-hidden /></Button>
      <Button variant="outline" aria-label={`Move ${name} down`} disabled={index === count - 1 || busy} onClick={() => onMove(index + 2)}><ArrowDown className="size-4" aria-hidden /></Button>
    </>
  );
}

/** Links only: files need secure storage, which is not set up. */
function Resources({ lesson }: { lesson: AdminLesson }) {
  const change = useCourseChange();
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const resources = lesson.resources ?? [];
  const ready = !!title.trim() && isWebLink(url.trim());

  const add = async () => {
    try {
      const resource = await change.mutateAsync({ path: '/resources/external', body: { resourceType: 'REFERENCE_LINK', title: title.trim(), externalUrl: url.trim() } });
      await change.mutateAsync({ path: `/lessons/${lesson.id}/resources`, body: { resourceId: resource.id } });
      setTitle('');
      setUrl('');
    } catch {
      // The message is shown below.
    }
  };

  // These fields sit inside the lesson form: Enter adds the link rather than saving the lesson.
  const onEnter = (event: KeyboardEvent) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    if (ready && !change.isPending) void add();
  };

  return (
    <div role="group" aria-label="Resources" className="space-y-2 rounded-lg border border-slate-200 bg-white p-3">
      <p className="text-sm font-semibold">Resources</p>
      {!resources.length && <p className="text-xs text-slate-500">No links yet.</p>}
      <ul className="space-y-1">
        {resources.map((r) => (
          <li key={r.resourceId} className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="min-w-0 break-all">{r.title}{r.url && <span className="ml-2 text-xs text-slate-500">{r.url}</span>}</span>
            <Button type="button" variant="outline" busy={change.isPending} onClick={() => change.mutate({ path: `/lessons/${lesson.id}/resources/${r.resourceId}`, method: 'DELETE' })}>
              Remove<span className="sr-only"> {r.title}</span>
            </Button>
          </li>
        ))}
      </ul>
      <input aria-label="Resource title" placeholder="Resource title" maxLength={255} className={control} value={title} onKeyDown={onEnter} onChange={(e) => setTitle(e.target.value)} />
      <input aria-label="Resource link" placeholder="https://…" maxLength={1000} inputMode="url" className={control} value={url} onKeyDown={onEnter} onChange={(e) => setUrl(e.target.value)} />
      <Button type="button" variant="outline" busy={change.isPending} disabled={!ready} onClick={() => void add()}>Add link</Button>
      <Problem error={change.error} />
    </div>
  );
}

function LessonForm({ moduleId, lesson, onDone }: { moduleId: string; lesson?: AdminLesson; onDone: () => void }) {
  const change = useCourseChange();
  const [title, setTitle] = useState(lesson?.title ?? '');
  const [text, setText] = useState(lessonText(lesson));
  const [outcomes, setOutcomes] = useState((lesson?.learningObjectives ?? []).join('\n'));
  const [minutes, setMinutes] = useState(String(lesson?.durationMinutes ?? 0));
  const [preview, setPreview] = useState(lesson?.isPreview ?? false);
  const [required, setRequired] = useState(lesson?.isMandatory ?? true);
  const [summary, setSummary] = useState(lesson?.description ?? '');

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const body = {
      title: title.trim(),
      durationMinutes: Math.min(1440, Math.max(0, Math.round(Number(minutes) || 0))),
      isPreview: preview,
      isMandatory: required,
      description: summary.trim(),
      learningObjectives: linesOf(outcomes),
      contentBlocks: blocksWithText(lesson?.contentBlocks ?? [], text).map(blockInput),
    };
    change.mutate(
      lesson
        ? { path: `/lessons/${lesson.id}`, method: 'PATCH', body }
        : { path: `/modules/${moduleId}/lessons`, body: { ...body, lessonType: 'TEXT' } },
      { onSuccess: onDone },
    );
  };

  return (
    <form onSubmit={submit} aria-label={lesson ? `Edit lesson ${lesson.title}` : 'New lesson'} className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
      <Labelled label="Lesson title"><input required maxLength={255} className={control} value={title} onChange={(e) => setTitle(e.target.value)} /></Labelled>
      <Labelled label="Short description of the lesson"><textarea maxLength={4000} className={`${control} min-h-16 py-2`} value={summary} onChange={(e) => setSummary(e.target.value)} /></Labelled>
      <Labelled label="Lesson content"><textarea className={`${control} min-h-32 py-2`} value={text} onChange={(e) => setText(e.target.value)} /></Labelled>
      <Labelled label="Learning outcomes (one per line)"><textarea className={`${control} min-h-20 py-2`} value={outcomes} onChange={(e) => setOutcomes(e.target.value)} /></Labelled>
      <div className="flex flex-wrap items-end gap-4">
        <Labelled label="Minutes"><input type="number" min={0} max={1440} className={control} value={minutes} onChange={(e) => setMinutes(e.target.value)} /></Labelled>
        <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={preview} onChange={(e) => setPreview(e.target.checked)} /> Free preview for visitors</label>
        <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={required} onChange={(e) => setRequired(e.target.checked)} /> Required to complete the course</label>
      </div>
      {lesson ? <Resources lesson={lesson} /> : <p className="text-xs text-slate-500">Save the lesson first, then edit it to add resource links.</p>}
      <Problem error={change.error} />
      <div className="flex gap-2">
        <Button type="submit" variant="accent" busy={change.isPending} disabled={!title.trim()}>Save lesson</Button>
        <Button type="button" variant="outline" onClick={onDone}>Cancel</Button>
      </div>
    </form>
  );
}

function ModuleBlock({ module: mod, locked, index, count }: { module: AdminModule; locked: boolean; index: number; count: number }) {
  const change = useCourseChange();
  const [editing, setEditing] = useState<string | null>(null);
  const [title, setTitle] = useState<string | null>(null);
  const [description, setDescription] = useState('');

  return (
    <li className="rounded-xl border border-slate-200 p-3">
      {title === null ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <h3 className="break-words text-sm font-bold">{mod.title}</h3>
            {mod.description && <p className="whitespace-pre-line break-words text-xs text-slate-600">{mod.description}</p>}
          </div>
          {!locked && (
            <span className="flex flex-wrap gap-2">
              <Move name={mod.title} index={index} count={count} busy={change.isPending}
                onMove={(position) => change.mutate({ path: `/modules/${mod.id}/reorder`, method: 'PATCH', body: { sequenceNumber: position } })} />
              <Button variant="outline" onClick={() => { setDescription(mod.description ?? ''); setTitle(mod.title); }}>Edit module</Button>
              <ConfirmButton label="Delete module" question="Delete it and its lessons?" busy={change.isPending}
                onConfirm={() => change.mutate({ path: `/modules/${mod.id}`, method: 'DELETE' })} />
            </span>
          )}
        </div>
      ) : (
        <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); change.mutate({ path: `/modules/${mod.id}`, method: 'PATCH', body: { title: title.trim(), description: description.trim() } }, { onSuccess: () => setTitle(null) }); }}>
          <input aria-label="Module title" maxLength={255} className={`${control} flex-1`} value={title} onChange={(e) => setTitle(e.target.value)} />
          <textarea aria-label="Module description" placeholder="What this module covers (optional)" maxLength={4000} className={`${control} min-h-20 py-2`} value={description} onChange={(e) => setDescription(e.target.value)} />
          <Button type="submit" variant="accent" busy={change.isPending} disabled={!title.trim()}>Save</Button>
          <Button type="button" variant="outline" onClick={() => setTitle(null)}>Cancel</Button>
        </form>
      )}
      <Problem error={change.error} />
      <ul className="mt-2 space-y-2">
        {mod.lessons.map((l, i) => (
          <li key={l.id}>
            {editing === l.id ? <LessonForm moduleId={mod.id} lesson={l} onDone={() => setEditing(null)} /> : (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-sm">
                <span className="min-w-0 break-words">
                  {l.title}
                  <span className="ml-2 text-xs text-slate-500">
                    {[l.durationMinutes ? `${l.durationMinutes} min` : null, l.isPreview ? 'free preview' : null, l.isMandatory === false ? 'optional' : null, l.resources?.length ? `${l.resources.length} ${l.resources.length === 1 ? 'resource' : 'resources'}` : null, l.contentBlocks.length ? null : 'no content yet'].filter(Boolean).join(' · ')}
                  </span>
                </span>
                {!locked && (
                  <span className="flex flex-wrap gap-2">
                    <Move name={l.title} index={i} count={mod.lessons.length} busy={change.isPending}
                      onMove={(position) => change.mutate({ path: `/lessons/${l.id}/reorder`, method: 'PATCH', body: { sequenceNumber: position } })} />
                    <Button variant="outline" onClick={() => setEditing(l.id)}>Edit lesson</Button>
                    <ConfirmButton label="Delete lesson" question="Delete this lesson?" busy={change.isPending}
                      onConfirm={() => change.mutate({ path: `/lessons/${l.id}`, method: 'DELETE' })} />
                  </span>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
      {!locked && (editing === 'new'
        ? <div className="mt-2"><LessonForm moduleId={mod.id} onDone={() => setEditing(null)} /></div>
        : <button type="button" className="mt-2 min-h-11 text-sm font-semibold text-(--accent)" onClick={() => setEditing('new')}>+ Add lesson</button>)}
    </li>
  );
}

export function CurriculumEditor({ course }: { course: AdminCourse }) {
  const change = useCourseChange();
  const [title, setTitle] = useState('');
  // A published or archived version is immutable: changes go into a new draft copy of it.
  const locked = course.version?.status === 'PUBLISHED' || course.version?.status === 'ARCHIVED';

  return (
    <Card title="Curriculum" action={course.version && <span className="text-xs text-slate-500">Version {course.version.number} · {course.version.status.toLowerCase()}</span>}>
      {locked && (
        <div className="mb-3 space-y-2 rounded-lg bg-slate-50 p-3 text-sm">
          <p>
            This version has been published and cannot change. Start a new draft to edit a copy.
            {course.status === 'PUBLISHED' && ' Visitors keep seeing this version until you publish again.'}
          </p>
          <Button variant="outline" busy={change.isPending}
            onClick={() => change.mutate({ path: `/courses/${course.id}/versions`, body: { cloneFromVersionId: course.version!.id } })}>
            Start a new draft version
          </Button>
        </div>
      )}
      {!course.modules.length && <EmptyState title="No modules yet">A course needs at least one module with a lesson before it can be published.</EmptyState>}
      <ul className="space-y-3">
        {course.modules.map((m, i) => <ModuleBlock key={m.id} module={m} locked={locked} index={i} count={course.modules.length} />)}
      </ul>
      {!locked && (
        <form className="mt-3 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); change.mutate({ path: `/courses/${course.id}/modules`, body: { title: title.trim() } }, { onSuccess: () => setTitle('') }); }}>
          <input aria-label="New module title" placeholder="New module title" maxLength={255} className={`${control} flex-1`} value={title} onChange={(e) => setTitle(e.target.value)} />
          <Button type="submit" variant="accent" busy={change.isPending} disabled={!title.trim()}>Add module</Button>
        </form>
      )}
      <div className="mt-2"><Problem error={change.error} /></div>
    </Card>
  );
}
