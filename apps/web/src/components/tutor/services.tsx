'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { ConfirmButton, Problem } from '@/components/admin-courses/shared';
import { CATALOGUE_STALE_MS, useApi } from '@/components/query';
import { Button, buttonClass, Card, cx, EmptyState, ErrorState, LoadingState } from '@/components/ui';
import { TUTOR_COURSES, useTutorProfile } from '@/hooks/tutor';
import { api } from '@/lib/api';
import {
  CURRENCIES, type Expertise, FORMATS, listOf, money, PRICING, SERVICE_TYPES, serviceActions, serviceState, type TeachingService, toMinor,
} from '@/lib/teaching';
import type { TutorWorkspaceCourse } from '@/lib/tutor';
import { field } from './course/shared';

const SERVICES = '/tutors/me/services';
const EXPERTISE = '/tutors/me/expertise';
const TONE: Record<string, string> = {
  Live: 'bg-emerald-50 text-emerald-800', Deactivated: 'bg-slate-100 text-slate-700', 'Waiting for approval': 'bg-amber-50 text-amber-900',
  Draft: 'bg-slate-100 text-slate-700', Rejected: 'bg-red-50 text-red-800', Suspended: 'bg-red-50 text-red-800',
};

type Named = { items: { id: string; name?: string; pathwayName?: string }[] };

/** The tutor's services, with a wrong-shaped answer treated as a failure rather than as "none". */
export function useTeachingServices() {
  const q = useApi<unknown>(SERVICES);
  let services: TeachingService[] | undefined;
  let error = q.isError ? q.error.message : '';
  if (q.data !== undefined) {
    try {
      services = listOf<TeachingService>(q.data, 'services');
    } catch (e) {
      error = (e as Error).message;
    }
  }
  return { services, error, retry: () => void q.refetch() };
}

function useWrite() {
  const client = useQueryClient();
  const [done, setDone] = useState('');
  const save = useMutation({
    mutationFn: ({ path, method = 'POST', body }: { path: string; method?: string; body?: unknown; message: string; after?: () => void }) =>
      api(path, { method, body: JSON.stringify(body ?? {}) }),
    onMutate: () => setDone(''),
    onSuccess: (_, { message, after }) => { setDone(message); after?.(); void client.invalidateQueries(); },
  });
  const notice = (
    <>
      {done && <p role="status" className="rounded-lg border border-emerald-300 bg-emerald-50 p-2 text-sm font-semibold text-emerald-900">{done}</p>}
      <Problem error={save.error} />
    </>
  );
  return { save, notice };
}

export function TeachingServices() {
  const profile = useTutorProfile();
  const { services, error, retry } = useTeachingServices();
  const expertiseQuery = useApi<unknown>(EXPERTISE);
  const subjects = useApi<Named>('/academic/subjects?limit=100', { staleTime: CATALOGUE_STALE_MS });
  const pathways = useApi<Named>('/academic/pathways?limit=100', { staleTime: CATALOGUE_STALE_MS });
  const levels = useApi<Named>('/academic/levels?limit=100', { staleTime: CATALOGUE_STALE_MS });
  const courses = useApi<TutorWorkspaceCourse[]>(TUTOR_COURSES);
  const { save, notice } = useWrite();
  const [adding, setAdding] = useState(false);
  const [managing, setManaging] = useState(false);

  const retryAll = () => { retry(); void expertiseQuery.refetch(); void profile.refetch(); void subjects.refetch(); void pathways.refetch(); };
  let expertise: Expertise[] | undefined;
  let shapeError = '';
  if (expertiseQuery.data !== undefined) {
    try { expertise = listOf<Expertise>(expertiseQuery.data, 'expertise'); } catch (e) { shapeError = (e as Error).message; }
  }
  const failure = error || shapeError || profile.error?.message || expertiseQuery.error?.message || subjects.error?.message || pathways.error?.message;

  if (failure) return <Card title="Teaching services"><ErrorState message={`Teaching services could not be loaded. ${failure}`} onRetry={retryAll} /></Card>;
  if (!services || !expertise || !profile.data || !subjects.data || !pathways.data) return <Card title="Teaching services"><LoadingState className="min-h-44" /></Card>; // roughly the height of the loaded card, so the list below it does not jump when this arrives last

  const name = (list: Named | undefined, id: string | null) => {
    const found = list?.items?.find((x) => x.id === id);
    return found?.name ?? found?.pathwayName ?? null;
  };
  const approved = profile.data.profile.verificationStatus === 'APPROVED';
  const missing = [
    ...(approved ? [] : ['Your tutor profile has not been approved yet. Complete verification under Profile & Settings.']),
    ...(expertise.length ? [] : ['No subject is recorded for you. Add one under “Manage subjects”.']),
  ];
  const canAdd = !missing.length;
  const subjectLabel = (e: { subjectId: string; educationPathwayId: string }) =>
    [name(subjects.data, e.subjectId) ?? 'Subject', name(pathways.data, e.educationPathwayId)].filter(Boolean).join(' · ');

  return (
    <Card title="Teaching services">
      <div className="space-y-3">
        <div className="flex flex-wrap gap-2">
          {canAdd ? (
            <Button variant="accent" aria-expanded={adding} onClick={() => setAdding(!adding)}>
              {adding ? 'Close service form' : 'Add teaching service'}
            </Button>
          ) : (
            <Button variant="accent" disabled title="Complete tutor verification and add at least one subject first">
              Add teaching service
            </Button>
          )}
          <Button variant="outline" aria-expanded={managing} onClick={() => setManaging(!managing)}>
            {managing ? 'Hide subjects' : 'Manage subjects'}
          </Button>
        </div>
        {missing.length > 0 && (
          <div role="note" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
            <p className="font-semibold">Your profile is incomplete for adding a teaching service:</p>
            <ul className="list-disc pl-5">{missing.map((m) => <li key={m}>{m}</li>)}</ul>
            {!approved && (
              <div className="mt-2">
                <Link href="/tutor/profile" className={buttonClass('outline')}>Complete Profile &amp; Verification</Link>
              </div>
            )}
          </div>
        )}
        {notice}

        {managing && <Subjects expertise={expertise} pathways={pathways.data} subjects={subjects.data} label={subjectLabel} save={save} />}

        {adding && canAdd && (
          <AddService expertise={expertise} courses={courses.data} levels={levels.data} label={subjectLabel} busy={save.isPending}
            onCancel={() => setAdding(false)}
            onSubmit={(body) => save.mutate({ path: SERVICES, body, message: 'Service saved as a draft. Set a price, then submit it for approval.', after: () => setAdding(false) })} />
        )}

        {!services.length ? (
          <EmptyState title="No teaching services configured yet">
            {canAdd ? 'Add a service to describe what you offer. Availability and courses do not create one by themselves.' : 'Complete the items above, then add your first service.'}
          </EmptyState>
        ) : (
          <ul aria-label="Your teaching services" className="grid gap-3 lg:grid-cols-2">
            {services.map((s) => (
              <Service key={s.id} s={s} save={save} approved={approved}
                about={[
                  SERVICE_TYPES[s.serviceType] ?? s.serviceType, FORMATS[s.teachingFormat] ?? s.teachingFormat,
                  subjectLabel({ subjectId: s.subjectId, educationPathwayId: s.academicPathwayId }),
                  courses.data?.find((c) => c.courseId === s.courseId)?.title, name(levels.data, s.educationLevelId),
                ].filter(Boolean).join(' · ')} />
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}

type Save = ReturnType<typeof useWrite>['save'];

function Service({ s, about, save, approved }: { s: TeachingService; about: string; save: Save; approved: boolean }) {
  const [open, setOpen] = useState<'edit' | 'price' | null>(null);
  const state = serviceState(s);
  const can = serviceActions(s);
  const price = s.activePricing;
  const at = `${SERVICES}/${s.id}`;
  return (
    <li className="rounded-xl border border-slate-200 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="min-w-0 break-words text-sm font-bold">{s.serviceTitle}</h3>
        <span className={cx('rounded-full px-2 py-0.5 text-xs font-semibold', TONE[state])}>{state}</span>
      </div>
      <p className="text-xs text-slate-600">{about}</p>
      {s.serviceDescription && <p className="mt-1 text-sm">{s.serviceDescription}</p>}
      <p className="mt-1 text-sm">{price ? `${money(price.amountMinor, price.currencyCode)} ${PRICING[price.pricingModel] ?? ''}` : 'No price set'}</p>
      {can.submit && !price && <p className="text-xs text-slate-500">Set a price before submitting for approval.</p>}
      <div className="mt-2 flex flex-wrap gap-2">
        {can.edit && <Button variant="outline" aria-expanded={open === 'edit'} onClick={() => setOpen(open === 'edit' ? null : 'edit')}>Edit</Button>}
        {can.price && approved && <Button variant="outline" aria-expanded={open === 'price'} onClick={() => setOpen(open === 'price' ? null : 'price')}>{price ? 'Change price' : 'Set price'}</Button>}
        {can.submit && approved && <Button variant="accent" disabled={!price || save.isPending} onClick={() => save.mutate({ path: `${at}/publish`, message: 'Submitted for approval.' })}>Submit for approval</Button>}
        {can.deactivate && <ConfirmButton label="Deactivate" question="Students will no longer see it." keep="Keep it" busy={save.isPending} onConfirm={() => save.mutate({ path: `${at}/deactivate`, message: 'Service deactivated.' })} />}
        {can.activate && approved && <Button variant="accent" disabled={save.isPending} onClick={() => save.mutate({ path: `${at}/activate`, message: 'Service activated.' })}>Activate</Button>}
        {can.archive && <ConfirmButton label="Remove" question="Remove this service?" keep="Keep it" busy={save.isPending} onConfirm={() => save.mutate({ path: at, method: 'DELETE', message: 'Service removed.' })} />}
      </div>
      {open === 'edit' && can.edit && <EditService s={s} busy={save.isPending} onSubmit={(body) => save.mutate({ path: at, method: 'PUT', body, message: 'Service updated.', after: () => setOpen(null) })} />}
      {open === 'price' && can.price && <Price current={price} busy={save.isPending} onSubmit={(body) => save.mutate({ path: `${at}/pricing`, body, message: 'Price saved.', after: () => setOpen(null) })} />}
    </li>
  );
}

const Options = ({ of }: { of: Record<string, string> }) => <>{Object.entries(of).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</>;

function AddService({ expertise, courses, levels, label, busy, onCancel, onSubmit }: {
  expertise: Expertise[]; courses?: TutorWorkspaceCourse[]; levels?: Named; label: (e: Expertise) => string; busy: boolean; onCancel: () => void; onSubmit: (body: Record<string, string>) => void;
}) {
  const [v, setV] = useState({ serviceTitle: '', serviceType: 'ONE_TO_ONE', teachingFormat: 'LIVE_ONLINE', subject: '', courseId: '', educationLevelId: '', serviceDescription: '' });
  const set = (key: keyof typeof v) => (e: { target: { value: string } }) => setV({ ...v, [key]: e.target.value });
  // One choice per subject and pathway, however many courses share it.
  const subjects = [...new Map(expertise.map((e) => [`${e.educationPathwayId}:${e.subjectId}`, e])).entries()];
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const chosen = subjects.find(([key]) => key === v.subject)?.[1];
    if (!chosen || !v.serviceTitle.trim()) return;
    onSubmit({
      serviceTitle: v.serviceTitle.trim(), serviceType: v.serviceType, teachingFormat: v.teachingFormat,
      academicPathwayId: chosen.educationPathwayId, subjectId: chosen.subjectId,
      ...(v.courseId ? { courseId: v.courseId } : {}), ...(v.educationLevelId ? { educationLevelId: v.educationLevelId } : {}),
      ...(v.serviceDescription.trim() ? { serviceDescription: v.serviceDescription.trim() } : {}),
    });
  };
  return (
    <form aria-label="Add teaching service" onSubmit={submit} className="grid gap-3 rounded-xl border border-slate-200 p-3 sm:grid-cols-2">
      <label className="text-sm font-semibold sm:col-span-2">Service title<input className={field} required maxLength={200} value={v.serviceTitle} onChange={set('serviceTitle')} /></label>
      <label className="text-sm font-semibold">Service type<select className={field} value={v.serviceType} onChange={set('serviceType')}><Options of={SERVICE_TYPES} /></select></label>
      <label className="text-sm font-semibold">Delivery mode<select className={field} value={v.teachingFormat} onChange={set('teachingFormat')}><Options of={FORMATS} /></select></label>
      <label className="text-sm font-semibold">Subject you teach
        <select className={field} required value={v.subject} onChange={set('subject')}>
          <option value="">Choose a subject</option>
          {subjects.map(([key, e]) => <option key={key} value={key}>{label(e)}</option>)}
        </select>
      </label>
      <label className="text-sm font-semibold">Linked course (optional)
        <select className={field} value={v.courseId} onChange={set('courseId')}>
          <option value="">No course</option>
          {courses?.map((c) => <option key={c.courseId} value={c.courseId}>{c.title}</option>)}
        </select>
      </label>
      <label className="text-sm font-semibold">Level (optional)
        <select className={field} value={v.educationLevelId} onChange={set('educationLevelId')}>
          <option value="">Any level</option>
          {levels?.items?.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
        </select>
      </label>
      <label className="text-sm font-semibold sm:col-span-2">Description (optional)<textarea className={field} rows={2} maxLength={2000} value={v.serviceDescription} onChange={set('serviceDescription')} /></label>
      <div className="flex flex-wrap gap-2 sm:col-span-2">
        <Button type="submit" busy={busy}>Save draft</Button>
        <Button type="button" variant="outline" disabled={busy} onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  );
}

function EditService({ s, busy, onSubmit }: { s: TeachingService; busy: boolean; onSubmit: (body: Record<string, string>) => void }) {
  const [v, setV] = useState({ serviceTitle: s.serviceTitle, teachingFormat: s.teachingFormat as string, serviceDescription: s.serviceDescription ?? '' });
  return (
    <form aria-label={`Edit ${s.serviceTitle}`} className="mt-3 space-y-2" onSubmit={(e) => { e.preventDefault(); if (v.serviceTitle.trim()) onSubmit({ ...v, serviceTitle: v.serviceTitle.trim() }); }}>
      <label className="block text-sm font-semibold">Service title<input className={field} required maxLength={200} value={v.serviceTitle} onChange={(e) => setV({ ...v, serviceTitle: e.target.value })} /></label>
      <label className="block text-sm font-semibold">Delivery mode<select className={field} value={v.teachingFormat} onChange={(e) => setV({ ...v, teachingFormat: e.target.value })}><Options of={FORMATS} /></select></label>
      <label className="block text-sm font-semibold">Description<textarea className={field} rows={2} maxLength={2000} value={v.serviceDescription} onChange={(e) => setV({ ...v, serviceDescription: e.target.value })} /></label>
      <Button type="submit" busy={busy}>Save changes</Button>
    </form>
  );
}

function Price({ current, busy, onSubmit }: { current: TeachingService['activePricing']; busy: boolean; onSubmit: (body: Record<string, unknown>) => void }) {
  const [amount, setAmount] = useState(current ? String(current.amountMinor / 100) : '');
  const [currency, setCurrency] = useState<string>(current?.currencyCode ?? 'INR');
  const [model, setModel] = useState<string>(current?.pricingModel ?? 'PER_SESSION');
  const minor = toMinor(amount);
  return (
    <form aria-label="Price" className="mt-3 grid gap-2 sm:grid-cols-3" onSubmit={(e) => {
      e.preventDefault();
      if (minor) onSubmit({ pricingModel: model, amountMinor: minor, currencyCode: currency, ...(model === 'PER_STUDENT' ? { pricePerStudentMinor: minor } : {}) });
    }}>
      <label className="text-sm font-semibold">Amount<input className={field} inputMode="decimal" required value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
      <label className="text-sm font-semibold">Currency<select className={field} value={currency} onChange={(e) => setCurrency(e.target.value)}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select></label>
      <label className="text-sm font-semibold">Charged<select className={field} value={model} onChange={(e) => setModel(e.target.value)}><Options of={PRICING} /></select></label>
      <div><Button type="submit" busy={busy} disabled={!minor}>Save price</Button></div>
    </form>
  );
}

function Subjects({ expertise, pathways, subjects, label, save }: { expertise: Expertise[]; pathways: Named; subjects: Named; label: (e: Expertise) => string; save: Save }) {
  const [pathwayId, setPathway] = useState('');
  const [subjectId, setSubject] = useState('');
  const isDuplicate = Boolean(
    pathwayId && subjectId && expertise.some((e) => e.educationPathwayId === pathwayId && e.subjectId === subjectId),
  );
  return (
    <section aria-label="Your subjects" className="space-y-2 rounded-xl border border-slate-200 p-3">
      {expertise.length ? (
        <ul className="space-y-1">
          {expertise.map((e) => (
            <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span>{label(e)}{e.courseId && <span className="text-xs text-slate-500"> · course assigned by an administrator</span>}</span>
              {!e.courseId && <ConfirmButton label="Remove subject" question="Remove it?" keep="Keep it" busy={save.isPending} onConfirm={() => save.mutate({ path: `${EXPERTISE}/${e.id}`, method: 'DELETE', message: 'Subject removed.' })} />}
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-slate-600">No subjects recorded.</p>}
      <form aria-label="Add a subject" className="grid gap-2 sm:grid-cols-3" onSubmit={(e) => {
        e.preventDefault();
        if (pathwayId && subjectId && !isDuplicate) save.mutate({ path: EXPERTISE, body: { educationPathwayId: pathwayId, subjectId }, message: 'Subject added.', after: () => setSubject('') });
      }}>
        <label className="text-sm font-semibold">Pathway
          <select className={field} required value={pathwayId} onChange={(e) => setPathway(e.target.value)}>
            <option value="">Choose a pathway</option>
            {pathways.items?.map((p) => <option key={p.id} value={p.id}>{p.pathwayName ?? p.name}</option>)}
          </select>
        </label>
        <label className="text-sm font-semibold">Subject
          <select className={field} required value={subjectId} onChange={(e) => setSubject(e.target.value)}>
            <option value="">Choose a subject</option>
            {subjects.items?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        <div className="self-end"><Button type="submit" busy={save.isPending} disabled={!pathwayId || !subjectId || isDuplicate}>Add subject</Button></div>
      </form>
      {isDuplicate && <p role="alert" className="text-xs font-semibold text-amber-800">This subject and pathway is already in your list.</p>}
    </section>
  );
}
