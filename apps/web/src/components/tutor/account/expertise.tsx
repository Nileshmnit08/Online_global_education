'use client';

import { useMutation, useQueries, useQueryClient } from '@tanstack/react-query';
import { Search, Trash2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { CATALOGUE_STALE_MS, useApi } from '@/components/query';
import { Button, cx, ErrorState, LoadingState } from '@/components/ui';
import { ConfirmDialog, field } from '@/components/tutor/course/shared';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import {
  emptyChoice, entriesToCreate, entryTitle, filterSubjects, profileStatus, validateChoice,
  type CatalogueSubject, type ExpertiseEntry, type SubjectChoice, type SubjectOptions,
} from '@/lib/tutorExpertise';

const EXPERTISE = '/tutors/me/expertise';
const msg = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);
const when = (iso: string) => new Date(iso).toLocaleDateString(undefined, { dateStyle: 'medium' });
const TONE = { good: 'bg-emerald-50 text-emerald-800', wait: 'bg-amber-50 text-amber-900', bad: 'bg-red-50 text-red-800' } as const;

/** Subjects and specialisations on the tutor's profile: list, add from the catalogue, edit details, remove. */
export function ExpertiseManager({ verificationStatus }: { verificationStatus: string }) {
  const list = useApi<{ expertise: ExpertiseEntry[] }>(EXPERTISE);
  const catalogue = useApi<{ items: CatalogueSubject[] }>('/academic/subjects?limit=100', { staleTime: CATALOGUE_STALE_MS });
  const pathways = useApi<{ items: { id: string; pathwayName: string }[] }>('/academic/pathways?limit=100', { staleTime: CATALOGUE_STALE_MS });
  const levels = useApi<{ items: { id: string; name: string }[] }>('/academic/levels?limit=100', { staleTime: CATALOGUE_STALE_MS });
  const [adding, setAdding] = useState(false);
  const [notice, setNotice] = useState('');

  const failed = list.error ?? catalogue.error ?? pathways.error ?? levels.error;
  if (failed) return <ErrorState message={failed.message} onRetry={() => { void list.refetch(); void catalogue.refetch(); void pathways.refetch(); void levels.refetch(); }} />;
  if (!list.data || !catalogue.data || !pathways.data || !levels.data) return <LoadingState label="Loading your subjects" className="min-h-48" />;

  const entries = list.data.expertise;
  const subjects = catalogue.data.items;
  const status = profileStatus(verificationStatus);
  const nameOf = (items: { id: string; name?: string; pathwayName?: string }[], id: string | null) => items.find((x) => x.id === id);

  return (
    <div className="space-y-3">
      {notice && <p role="status" className="rounded-lg border border-emerald-300 bg-emerald-50 p-2 text-sm font-semibold text-emerald-900">{notice}</p>}
      {entries.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 p-5 text-center">
          <p className="font-bold">You haven’t added your teaching subjects yet.</p>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-600">Add your subjects and specialisations to help students and the platform understand what you teach.</p>
          <Button className="mt-3" variant="accent" onClick={() => setAdding(true)}>Add My Subjects</Button>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm">{entries.length} {entries.length === 1 ? 'entry' : 'entries'} on your profile.</p>
            <Button variant="accent" onClick={() => setAdding(true)}>+ Add Subject / Specialisation</Button>
          </div>
          <ul aria-label="Your subjects and specialisations" className="grid gap-3 md:grid-cols-2">
            {entries.map((e) => (
              <ExpertiseCard key={e.id} entry={e} subjects={subjects} title={entryTitle(e, subjects)}
                category={subjects.find((s) => s.id === e.subjectId)?.subjectCategory ?? null}
                pathway={nameOf(pathways.data.items, e.educationPathwayId)?.pathwayName ?? null}
                level={nameOf(levels.data.items, e.educationLevelId)?.name ?? null}
                status={status} onDone={setNotice} />
            ))}
          </ul>
        </>
      )}
      <p className="text-xs text-slate-500">
        Subjects come from the platform’s academic catalogue. They are reviewed together with your tutor profile — there is no separate approval for each subject.
        You can create courses in the subjects listed here.
      </p>
      {adding && <AddDialog subjects={subjects} existing={entries} onClose={() => setAdding(false)} onSaved={(m) => { setAdding(false); setNotice(m); }} />}
    </div>
  );
}

function ExpertiseCard({ entry, title, category, pathway, level, status, onDone }: {
  entry: ExpertiseEntry; subjects: CatalogueSubject[]; title: string; category: string | null; pathway: string | null; level: string | null;
  status: ReturnType<typeof profileStatus>; onDone: (m: string) => void;
}) {
  const client = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [d, setD] = useState({ description: entry.expertiseDescription ?? '', years: String(entry.experienceYears) });
  const [failure, setFailure] = useState('');
  const save = useMutation({
    mutationFn: () => api(`${EXPERTISE}/${entry.id}`, { method: 'PATCH', body: JSON.stringify({ expertiseDescription: d.description.trim(), experienceYears: Number(d.years || 0) }) }),
    onSuccess: () => { setEditing(false); onDone('Subject details saved.'); void client.invalidateQueries(); },
    onError: (e) => setFailure(msg(e, 'The details could not be saved.')),
  });
  const remove = useMutation({
    mutationFn: () => api(`${EXPERTISE}/${entry.id}`, { method: 'DELETE' }),
    onSuccess: () => { setRemoving(false); onDone(`${title} removed from your profile.`); void client.invalidateQueries(); },
    onError: (e) => setFailure(msg(e, 'It could not be removed.')),
  });
  const linked = !!entry.courseId;
  return (
    <li className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="font-bold wrap-anywhere">{title}</h3>
          <p className="text-xs text-slate-500">{[category, pathway].filter(Boolean).join(' · ') || 'Academic catalogue'}</p>
        </div>
        <span className={cx('rounded-full px-2 py-1 text-xs font-semibold', TONE[status.tone])}>{status.label}</span>
      </div>
      <dl className="space-y-1 text-sm">
        <div><dt className="inline text-slate-500">Specialisation: </dt><dd className="inline font-semibold">{level ?? 'All levels'}</dd></div>
        {entry.expertiseDescription && <div><dt className="inline text-slate-500">Focus: </dt><dd className="inline wrap-anywhere">{entry.expertiseDescription}</dd></div>}
        <div><dt className="inline text-slate-500">Experience: </dt><dd className="inline">{entry.experienceYears} {entry.experienceYears === 1 ? 'year' : 'years'}</dd></div>
        <div><dt className="inline text-slate-500">Added: </dt><dd className="inline">{when(entry.createdAt)}</dd></div>
      </dl>
      {linked && <p className="text-xs text-slate-500">Linked to a course, so it cannot be removed here.</p>}

      {editing ? (
        <form aria-label={`Edit ${title}`} className="space-y-2 rounded-xl bg-slate-50 p-3" onSubmit={(ev) => {
          ev.preventDefault(); setFailure('');
          if (d.years.trim() && !/^\d{1,2}$/.test(d.years.trim())) { setFailure('Years of experience must be a whole number from 0 to 80.'); return; }
          save.mutate();
        }}>
          <label className="block text-sm font-semibold">Focus areas<textarea rows={2} maxLength={500} className={`${field} py-2`} value={d.description} onChange={(ev) => setD({ ...d, description: ev.target.value })} /></label>
          <label className="block text-sm font-semibold">Years of experience<input inputMode="numeric" className={field} value={d.years} onChange={(ev) => setD({ ...d, years: ev.target.value })} /></label>
          {failure && <p role="alert" className="text-sm font-semibold text-red-700">{failure}</p>}
          <div className="flex gap-2"><Button type="submit" busy={save.isPending}>Save details</Button><button type="button" onClick={() => { setEditing(false); setFailure(''); }} className="min-h-11 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold">Cancel</button></div>
        </form>
      ) : (
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setEditing(true)} className="min-h-11 rounded-lg border border-slate-300 px-3 text-sm font-semibold">Edit details<span className="sr-only"> of {title}</span></button>
          {!linked && <button type="button" aria-label={`Remove ${title}`} onClick={() => { setFailure(''); setRemoving(true); }} className="flex min-h-11 items-center gap-1 rounded-lg border border-red-300 px-3 text-sm font-semibold text-red-700"><Trash2 className="size-4" aria-hidden />Remove</button>}
        </div>
      )}
      {removing && (
        <ConfirmDialog title="Remove this subject?" confirm="Remove subject" busy={remove.isPending} error={failure} onCancel={() => { setRemoving(false); setFailure(''); }} onConfirm={() => remove.mutate()}>
          <p><strong>{title}</strong>{level ? ` (${level})` : ''} will be removed from your profile. You will no longer be able to create new courses in it unless you add it again.</p>
        </ConfirmDialog>
      )}
    </li>
  );
}

function AddDialog({ subjects, existing, onClose, onSaved }: { subjects: CatalogueSubject[]; existing: ExpertiseEntry[]; onClose: () => void; onSaved: (message: string) => void }) {
  const client = useQueryClient();
  const [query, setQuery] = useState('');
  const [choices, setChoices] = useState<Record<string, SubjectChoice>>({});
  const [failure, setFailure] = useState('');
  const [busy, setBusy] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  useEffect(() => { searchRef.current?.focus(); }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !busy) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  const shown = filterSubjects(subjects, query);
  const chosenIds = Object.keys(choices);
  const toggle = (id: string) => setChoices((c) => { const next = { ...c }; if (next[id]) delete next[id]; else next[id] = emptyChoice(); return next; });

  const submit = async () => {
    setFailure('');
    for (const id of chosenIds) {
      const problem = validateChoice(choices[id]);
      if (problem) { setFailure(`${subjects.find((s) => s.id === id)?.name ?? 'Subject'}: ${problem}`); return; }
    }
    const { create, alreadyHave } = entriesToCreate(choices, existing);
    if (!create.length) { setFailure(alreadyHave.length ? 'You already have everything you selected.' : 'Select at least one subject.'); return; }
    setBusy(true);
    const errors: string[] = [];
    let added = 0;
    const nameOf = (id: string) => subjects.find((s) => s.id === id)?.name ?? 'Subject';
    try {
      // One request for everything selected (it was one request per subject, one after another). Each entry still
      // succeeds or fails on its own, and the answer says which.
      const res = await api<{ results: ({ index: number; ok: true } | { index: number; ok: false; message: string })[] }>(`${EXPERTISE}/batch`, {
        method: 'POST', body: JSON.stringify({ items: create.map((c) => c.body) }),
      });
      for (const r of res.results) {
        if (r.ok) added += 1; else errors.push(`${nameOf(create[r.index].subjectId)}: ${r.message || 'could not be added'}`);
      }
    } catch (e) {
      // Nothing is claimed as saved when the request itself failed.
      for (const c of create) errors.push(`${nameOf(c.subjectId)}: ${msg(e, 'could not be added')}`);
    }
    setBusy(false);
    await client.invalidateQueries();
    if (errors.length) { setFailure(`${added ? `${added} added. ` : ''}Not added — ${errors.join('; ')}`); return; }
    onSaved(`${added} ${added === 1 ? 'entry' : 'entries'} added to your profile.`);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4">
      <div role="dialog" aria-modal="true" aria-labelledby="add-subject-title" className="flex max-h-[92vh] w-full max-w-2xl flex-col rounded-t-2xl bg-white shadow-xl sm:rounded-2xl">
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 p-4">
          <h2 id="add-subject-title" className="text-lg font-bold">Add subjects and specialisations</h2>
          <button type="button" aria-label="Close" disabled={busy} onClick={onClose} className="flex size-11 items-center justify-center rounded-lg border border-slate-300"><X className="size-4" aria-hidden /></button>
        </div>
        <div className="space-y-3 overflow-y-auto p-4">
          <label className="relative block text-sm font-semibold">Search subjects
            <Search className="pointer-events-none absolute bottom-3 left-3 size-4 text-slate-400" aria-hidden />
            <input ref={searchRef} type="search" className={`${field} pl-9`} placeholder="Search by name or category" value={query} onChange={(e) => setQuery(e.target.value)} />
          </label>
          {subjects.length === 0 ? <p className="text-sm text-slate-600">The academic catalogue has no subjects yet. An administrator adds them.</p>
            : shown.length === 0 ? <p role="status" className="text-sm text-slate-600">No subject matches “{query}”.</p>
            : (
              <ul aria-label="Subjects in the academic catalogue" className="space-y-2">
                {shown.map((s) => {
                  const picked = !!choices[s.id];
                  return (
                    <li key={s.id} className={cx('rounded-xl border p-3', picked ? 'border-(--accent) bg-(--accent-soft)' : 'border-slate-200')}>
                      <label className="flex min-h-11 cursor-pointer items-center gap-3">
                        <input type="checkbox" className="size-5" checked={picked} onChange={() => toggle(s.id)} />
                        <span className="min-w-0"><span className="block font-semibold wrap-anywhere">{s.name}</span><span className="block text-xs text-slate-500">{s.subjectCategory ?? 'No category'}</span></span>
                      </label>
                      {picked && <SubjectDetails subject={s} choice={choices[s.id]} onChange={(c) => setChoices((all) => ({ ...all, [s.id]: c }))} existing={existing} />}
                    </li>
                  );
                })}
              </ul>
            )}
        </div>
        <div className="space-y-2 border-t border-slate-200 p-4">
          {failure && <p role="alert" className="text-sm font-semibold text-red-700">{failure}</p>}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-slate-600">{chosenIds.length} {chosenIds.length === 1 ? 'subject' : 'subjects'} selected</p>
            <div className="flex gap-2">
              <button type="button" disabled={busy} onClick={onClose} className="min-h-11 rounded-lg border border-slate-300 px-4 text-sm font-semibold">Cancel</button>
              <Button type="button" busy={busy} disabled={!chosenIds.length} onClick={() => void submit()}>{busy ? 'Adding…' : 'Add selected'}</Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Pathway and specialisation choices for one selected subject, as the catalogue offers them for that subject. */
function SubjectDetails({ subject, choice, onChange, existing }: { subject: CatalogueSubject; choice: SubjectChoice; onChange: (c: SubjectChoice) => void; existing: ExpertiseEntry[] }) {
  const { user } = useSession();
  const [opts] = useQueries({ queries: [{ queryKey: [user?.id, `${EXPERTISE}/options`, subject.id], queryFn: ({ signal }: { signal: AbortSignal }) => api<SubjectOptions>(`${EXPERTISE}/options?subjectId=${subject.id}`, { signal }) }] });
  const id = `sub-${subject.id}`;
  if (opts.isError) return <p role="alert" className="mt-2 text-sm text-red-700">{opts.error.message}</p>;
  if (!opts.data) return <p className="mt-2 text-xs text-slate-500">Loading options…</p>;
  const pathway = opts.data.pathways.find((p) => p.id === choice.pathwayId);
  const have = (levelId: string) => existing.some((e) => e.subjectId === subject.id && e.educationPathwayId === choice.pathwayId && e.educationLevelId === levelId);
  return (
    <div className="mt-2 space-y-2 border-t border-slate-200 pt-2">
      {opts.data.pathways.length === 0 ? <p className="text-sm text-slate-600">This subject is not offered in any pathway yet.</p> : (
        <label className="block text-sm font-semibold" htmlFor={`${id}-pathway`}>Pathway
          <select id={`${id}-pathway`} className={field} value={choice.pathwayId} onChange={(e) => onChange({ ...choice, pathwayId: e.target.value, levelIds: [] })}>
            <option value="">Choose a pathway</option>
            {opts.data.pathways.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
      )}
      {pathway && (
        <fieldset>
          <legend className="text-sm font-semibold">Specialisation (optional)</legend>
          {pathway.levels.length === 0 ? <p className="text-xs text-slate-500">This pathway has no levels to choose from; the subject is added for the whole pathway.</p> : (
            <div className="mt-1 flex flex-wrap gap-2">
              {pathway.levels.map((l) => {
                const taken = have(l.id);
                const on = choice.levelIds.includes(l.id);
                return (
                  <label key={l.id} className={cx('flex min-h-11 items-center gap-2 rounded-lg border px-3 text-sm', taken ? 'border-slate-200 text-slate-400' : on ? 'border-(--accent) bg-white font-semibold' : 'border-slate-300 bg-white')}>
                    <input type="checkbox" disabled={taken} checked={on || taken} onChange={() => onChange({ ...choice, levelIds: on ? choice.levelIds.filter((x) => x !== l.id) : [...choice.levelIds, l.id] })} />
                    {l.name}{taken && <span className="text-xs"> (already added)</span>}
                  </label>
                );
              })}
            </div>
          )}
          <p className="mt-1 text-xs text-slate-500">Leave all unchecked to add the subject for every level of this pathway.</p>
        </fieldset>
      )}
      <label className="block text-sm font-semibold" htmlFor={`${id}-focus`}>Focus areas (optional)
        <textarea id={`${id}-focus`} rows={2} maxLength={500} className={`${field} py-2`} value={choice.description} onChange={(e) => onChange({ ...choice, description: e.target.value })} />
      </label>
      <label className="block text-sm font-semibold" htmlFor={`${id}-years`}>Years of experience (optional)
        <input id={`${id}-years`} inputMode="numeric" className={field} value={choice.years} onChange={(e) => onChange({ ...choice, years: e.target.value })} />
      </label>
    </div>
  );
}
