'use client';

import { useState, type FormEvent } from 'react';
import { useCourseChange, usePrerequisiteCandidates } from '@/hooks/courseAdmin';
import { formErrors, payloadOf, type CourseForm, type CourseOptions, type FormErrors, type Named } from '@/lib/courseAdmin';
import { DIFFICULTIES, words } from '@/lib/discovery';
import { Button } from '../ui';
import { control, Labelled, Problem } from './shared';
import { TutorPicker } from './tutor-picker';

export type SetField = <K extends keyof CourseForm>(key: K, value: CourseForm[K]) => void;

/** Adds a subject or level without leaving the form: a new platform starts with neither. */
function QuickAdd({ what, pathways, onAdded }: { what: 'subject' | 'level'; pathways?: CourseOptions['pathways']; onAdded: (id: string) => void }) {
  const change = useCourseChange();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [extra, setExtra] = useState('');
  if (!open) {
    return <button type="button" className="min-h-11 text-sm font-semibold text-(--accent)" onClick={() => setOpen(true)}>+ Add {what}</button>;
  }
  const ready = !!name.trim() && (what === 'subject' || !!extra);
  const add = () =>
    change.mutate(
      {
        path: `/admin/courses/${what}s`,
        body: what === 'subject' ? { name: name.trim(), ...(extra.trim() ? { category: extra.trim() } : {}) } : { name: name.trim(), pathwayId: extra },
      },
      { onSuccess: (created) => { onAdded(created.id); setOpen(false); setName(''); setExtra(''); } },
    );

  return (
    <div role="group" aria-label={`Add ${what}`} className="mt-2 space-y-2 rounded-lg border border-slate-200 p-3">
      <input aria-label={`New ${what} name`} placeholder={`${words(what.toUpperCase())} name`} maxLength={what === 'subject' ? 150 : 120} className={control} value={name} onChange={(e) => setName(e.target.value)} />
      {what === 'subject' ? (
        <input aria-label="Category" placeholder="Category (optional)" maxLength={100} className={control} value={extra} onChange={(e) => setExtra(e.target.value)} />
      ) : (
        <select aria-label="Pathway" className={control} value={extra} onChange={(e) => setExtra(e.target.value)}>
          <option value="">Choose a pathway</option>
          {pathways?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      )}
      <div className="flex gap-2">
        <Button type="button" variant="accent" busy={change.isPending} disabled={!ready} onClick={add}>Save {what}</Button>
        <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
      </div>
      <Problem error={change.error} />
    </div>
  );
}

export function BasicFields({ form, set, errors, options, readOnly }: {
  form: CourseForm; set: SetField; errors: FormErrors; options: CourseOptions; readOnly?: boolean;
}) {
  return (
    <>
      <Labelled label="Title" error={errors.title} className="md:col-span-2">
        <input className={control} maxLength={200} value={form.title} onChange={(e) => set('title', e.target.value)} />
      </Labelled>
      <Labelled label="Description" error={errors.description} className="md:col-span-2">
        <textarea className={`${control} min-h-32 py-2`} maxLength={4000} value={form.description} onChange={(e) => set('description', e.target.value)} />
      </Labelled>
      <div>
        <Labelled label="Subject" error={errors.subjectId}>
          <select className={control} value={form.subjectId} onChange={(e) => set('subjectId', e.target.value)}>
            <option value="">Choose a subject</option>
            {options.subjects.map((s) => <option key={s.id} value={s.id}>{s.category ? `${s.category} · ${s.name}` : s.name}</option>)}
          </select>
        </Labelled>
        {!readOnly && <QuickAdd what="subject" onAdded={(id) => set('subjectId', id)} />}
      </div>
      <div>
        <Labelled label="Education level" error={errors.educationLevelId}>
          <select className={control} value={form.educationLevelId} onChange={(e) => set('educationLevelId', e.target.value)}>
            <option value="">Choose a level</option>
            {options.levels.map((l) => <option key={l.id} value={l.id}>{l.pathwayName ? `${l.name} · ${l.pathwayName}` : l.name}</option>)}
          </select>
        </Labelled>
        {!readOnly && <QuickAdd what="level" pathways={options.pathways} onAdded={(id) => set('educationLevelId', id)} />}
      </div>
      <Labelled label="Difficulty">
        <select className={control} value={form.difficultyLevel} onChange={(e) => set('difficultyLevel', e.target.value)}>
          {DIFFICULTIES.map((d) => <option key={d} value={d}>{words(d)}</option>)}
        </select>
      </Labelled>
      <Labelled label="Duration (hours)" error={errors.estimatedDurationHours}>
        <input className={control} inputMode="decimal" value={form.estimatedDurationHours} onChange={(e) => set('estimatedDurationHours', e.target.value)} />
      </Labelled>
      <Labelled label="Language code" error={errors.languageCode}>
        <input className={control} maxLength={5} value={form.languageCode} onChange={(e) => set('languageCode', e.target.value)} />
      </Labelled>
    </>
  );
}

export function PrerequisiteFields({ form, set, courseId }: { form: CourseForm; set: SetField; courseId?: string }) {
  const others = usePrerequisiteCandidates();
  const candidates = (others.data?.items ?? []).filter((c) => c.id !== courseId);
  if (!candidates.length) return null;
  return (
    <div className="md:col-span-2">
      <p className="mb-1 text-sm font-semibold">Prerequisite courses (optional)</p>
      <div className="max-h-40 overflow-y-auto rounded-lg border border-slate-200 p-2">
        {candidates.map((c) => (
          <label key={c.id} className="flex min-h-9 items-center gap-2 text-sm">
            <input type="checkbox" checked={form.prerequisiteCourseIds.includes(c.id)}
              onChange={(e) => set('prerequisiteCourseIds', e.target.checked ? [...form.prerequisiteCourseIds, c.id] : form.prerequisiteCourseIds.filter((id) => id !== c.id))} />
            {c.title}
          </label>
        ))}
      </div>
    </div>
  );
}

export function CourseFields({ initial, options, courseId, currentTutor, readOnly, submitLabel, busy, error, onSave }: {
  initial: CourseForm;
  options: CourseOptions;
  courseId?: string;
  currentTutor?: Named;
  readOnly?: boolean;
  submitLabel: string;
  busy: boolean;
  error: Error | null;
  onSave: (body: ReturnType<typeof payloadOf>) => void;
}) {
  const [form, setForm] = useState(initial);
  const [errors, setErrors] = useState<FormErrors>({});
  const set: SetField = (key, value) => setForm((f) => ({ ...f, [key]: value }));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const found = formErrors(form);
    setErrors(found);
    if (!Object.keys(found).length) onSave(payloadOf(form, courseId ? initial : undefined));
  };

  return (
    <form onSubmit={submit} noValidate>
      <fieldset disabled={readOnly} className="grid gap-4 md:grid-cols-2">
        <BasicFields form={form} set={set} errors={errors} options={options} readOnly={readOnly} />
        <TutorPicker value={form.tutorId} current={currentTutor} disabled={readOnly} onChange={(id) => set('tutorId', id)} />
        <PrerequisiteFields form={form} set={set} courseId={courseId} />
      </fieldset>
      <div className="mt-4 space-y-2">
        <Problem error={error} />
        {!readOnly && <Button type="submit" variant="accent" busy={busy}>{submitLabel}</Button>}
      </div>
    </form>
  );
}
