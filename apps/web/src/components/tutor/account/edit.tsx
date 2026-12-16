'use client';

import { useEffect, useMemo, useState } from 'react';
import { Query } from '@/components/query';
import { Button, Card, LoadingState, Unavailable } from '@/components/ui';
import { ConfirmDialog, field, Labelled } from '@/components/tutor/course/shared';
import { ExpertiseManager } from './expertise';
import { Outcome, message } from '@/components/tutor/account/shared';
import { useCountries } from '@/hooks/account';
import { useTutorProfile } from '@/hooks/tutor';
import {
  useAddExperience, useAddQualification, useOwnAccount, useRemoveExperience, useRemoveQualification, useSaveLanguages, useSaveOwnProfile, useSaveTutorProfile, useUpdateExperience, useUpdateQualification,
} from '@/hooks/tutorAccount';
import { LANGUAGES, timeZones } from '@/lib/account';
import { verificationLabel, type Experience, type Qualification, type TeachingLanguage, type TutorProfile } from '@/lib/tutor';
import {
  ADMIN_CONTROLLED, BIO_LIMIT, EMPTY_EXPERIENCE, EMPTY_QUALIFICATION, experienceBody, experienceValues, isLocked, validateExperience, type ExperienceErrors, type ExperienceValues, personalPatch, personalValues, PROFICIENCY, profilePatch, profileValues, qualificationBody,
  qualificationValues, sameLanguages, validateLanguages, validatePersonal, validateProfile, validateQualification,
  type OwnAccount, type PersonalErrors, type PersonalValues, type ProfileErrors, type ProfileValues, type QualificationErrors, type QualificationValues,
} from '@/lib/tutorAccount';

const text = `${field}`;

// ---------------------------------------------------------------- personal information

function PersonalForm({ account }: { account: OwnAccount }) {
  const saved = useMemo(() => personalValues(account), [account]);
  const [v, setV] = useState<PersonalValues>(saved);
  const [errors, setErrors] = useState<PersonalErrors>({});
  const [failure, setFailure] = useState('');
  const [done, setDone] = useState('');
  const save = useSaveOwnProfile();
  const countries = useCountries();
  const list = countries.data;
  const patch = personalPatch(v, saved);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFailure(''); setDone('');
    const found = validatePersonal(v);
    setErrors(found);
    if (Object.keys(found).length) return;
    try { await save.mutateAsync(patch); setDone('Your personal information was saved.'); }
    catch (err) { setFailure(message(err, 'Your personal information could not be saved.')); }
  };
  const set = (k: keyof PersonalValues, val: string) => { setV({ ...v, [k]: val }); setDone(''); };
  return (
    <form noValidate onSubmit={submit} aria-label="Personal information" className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Labelled id="pi-first" label="First name" error={errors.firstName}><input id="pi-first" className={text} value={v.firstName} onChange={(e) => set('firstName', e.target.value)} autoComplete="given-name" /></Labelled>
        <Labelled id="pi-last" label="Last name" error={errors.lastName}><input id="pi-last" className={text} value={v.lastName} onChange={(e) => set('lastName', e.target.value)} autoComplete="family-name" /></Labelled>
        <Labelled id="pi-country" label="Country" error={errors.countryCode} hint={list.length ? undefined : 'Use a 2-letter country code, for example IN.'}>
          {list.length ? (
            <select id="pi-country" className={text} value={v.countryCode} onChange={(e) => set('countryCode', e.target.value)}>
              <option value="">Not selected</option>
              {list.map((c) => <option key={c.isoCode2} value={c.isoCode2}>{c.name}</option>)}
              {v.countryCode && !list.some((c) => c.isoCode2 === v.countryCode) && <option value={v.countryCode}>{v.countryCode}</option>}
            </select>
          ) : <input id="pi-country" className={text} value={v.countryCode} maxLength={3} onChange={(e) => set('countryCode', e.target.value)} />}
        </Labelled>
        <Labelled id="pi-lang" label="Preferred language" error={errors.preferredLanguage}>
          <select id="pi-lang" className={text} value={v.preferredLanguage} onChange={(e) => set('preferredLanguage', e.target.value)}>
            <option value="">Not selected</option>
            {LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
            {v.preferredLanguage && !LANGUAGES.some((l) => l.code === v.preferredLanguage) && <option value={v.preferredLanguage}>{v.preferredLanguage}</option>}
          </select>
        </Labelled>
      </div>
      <dl className="grid gap-3 text-sm sm:grid-cols-2">
        <div><dt className="text-xs text-slate-500">Email address</dt><dd className="break-words font-semibold">{account.email ?? 'Not provided'}</dd><dd className="text-xs text-slate-600">{account.email ? (account.emailVerified ? 'Verified' : 'Not verified') : ''} · changed through account support, not here</dd></div>
        <div><dt className="text-xs text-slate-500">Mobile number</dt><dd className="font-semibold">{account.mobileNumber ?? 'Not provided'}</dd><dd className="text-xs text-slate-600">{account.mobileNumber ? (account.mobileVerified ? 'Verified' : 'Not verified') : ''}</dd></div>
      </dl>
      <Outcome failure={failure} done={done} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" busy={save.isPending} disabled={!Object.keys(patch).length}>{save.isPending ? 'Saving…' : 'Save personal information'}</Button>
        {!!Object.keys(patch).length && <Button type="button" variant="outline" disabled={save.isPending} onClick={() => { setV(saved); setErrors({}); setFailure(''); }}>Discard changes</Button>}
      </div>
    </form>
  );
}

// ---------------------------------------------------------------- professional information

function ProfessionalForm({ profile }: { profile: TutorProfile }) {
  const saved = useMemo(() => profileValues(profile), [profile]);
  const [v, setV] = useState<ProfileValues>(saved);
  const [errors, setErrors] = useState<ProfileErrors>({});
  const [failure, setFailure] = useState('');
  const [done, setDone] = useState('');
  const save = useSaveTutorProfile();
  const zones = useMemo(() => timeZones(), []);
  const patch = profilePatch(v, saved);
  const set = (k: keyof ProfileValues, val: string) => { setV({ ...v, [k]: val }); setDone(''); };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFailure(''); setDone('');
    const found = validateProfile(v);
    setErrors(found);
    if (Object.keys(found).length) return;
    try { await save.mutateAsync(patch); setDone('Your professional profile was saved.'); }
    catch (err) { setFailure(message(err, 'Your professional profile could not be saved.')); }
  };
  const zone = v.timezone && !zones.includes(v.timezone) ? [v.timezone, ...zones] : zones;
  return (
    <form noValidate onSubmit={submit} aria-label="Professional information" className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Labelled id="pr-name" label="Name shown to students" error={errors.displayName}><input id="pr-name" className={text} value={v.displayName} onChange={(e) => set('displayName', e.target.value)} /></Labelled>
        <Labelled id="pr-headline" label="Professional headline" error={errors.headline} hint="One line under your name."><input id="pr-headline" className={text} value={v.headline} onChange={(e) => set('headline', e.target.value)} /></Labelled>
        <Labelled id="pr-designation" label="Current role" error={errors.designation}><input id="pr-designation" className={text} value={v.designation} onChange={(e) => set('designation', e.target.value)} /></Labelled>
        <Labelled id="pr-org" label="Organisation" error={errors.organisation}><input id="pr-org" className={text} value={v.organisation} onChange={(e) => set('organisation', e.target.value)} /></Labelled>
        <Labelled id="pr-years" label="Years of teaching experience" error={errors.experienceYears}><input id="pr-years" inputMode="numeric" className={text} value={v.experienceYears} onChange={(e) => set('experienceYears', e.target.value)} /></Labelled>
        <Labelled id="pr-city" label="City" error={errors.city}><input id="pr-city" className={text} value={v.city} onChange={(e) => set('city', e.target.value)} /></Labelled>
        <Labelled id="pr-tz" label="Time zone" error={errors.timezone} hint="Used for your profile and class scheduling.">
          <select id="pr-tz" className={text} value={v.timezone} onChange={(e) => set('timezone', e.target.value)}>
            <option value="">Not selected</option>
            {zone.map((z) => <option key={z} value={z}>{z}</option>)}
          </select>
        </Labelled>
      </div>
      <Labelled id="pr-bio" label="Biography" error={errors.bio} hint={`${v.bio.length} / ${BIO_LIMIT} characters`}>
        <textarea id="pr-bio" rows={6} className={`${text} py-2`} value={v.bio} onChange={(e) => set('bio', e.target.value)} />
      </Labelled>
      <Outcome failure={failure} done={done} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" busy={save.isPending} disabled={!Object.keys(patch).length}>{save.isPending ? 'Saving…' : 'Save professional information'}</Button>
        {!!Object.keys(patch).length && <Button type="button" variant="outline" disabled={save.isPending} onClick={() => { setV(saved); setErrors({}); setFailure(''); }}>Discard changes</Button>}
      </div>
    </form>
  );
}

// ---------------------------------------------------------------- teaching languages

function LanguagesForm({ saved }: { saved: TeachingLanguage[] }) {
  const [rows, setRows] = useState<TeachingLanguage[]>(saved);
  const [shown, setShown] = useState(false);
  const [failure, setFailure] = useState('');
  const [done, setDone] = useState('');
  const save = useSaveLanguages();
  useEffect(() => setRows(saved), [saved]);
  const problem = validateLanguages(rows);
  const dirty = !sameLanguages(rows, saved);
  const update = (i: number, patch: Partial<TeachingLanguage>) => { setRows(rows.map((r, n) => (n === i ? { ...r, ...patch } : patch.isPrimary ? { ...r, isPrimary: false } : r))); setDone(''); };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setShown(true); setFailure(''); setDone('');
    if (problem) return;
    try { await save.mutateAsync(rows.map((r) => ({ languageCode: r.languageCode, proficiencyLevel: r.proficiencyLevel, isPrimary: r.isPrimary }))); setDone('Your teaching languages were saved.'); setShown(false); }
    catch (err) { setFailure(message(err, 'Your teaching languages could not be saved.')); }
  };
  return (
    <form noValidate onSubmit={submit} aria-label="Languages of instruction" className="space-y-3">
      {!rows.length && <p className="text-sm text-slate-600">No teaching languages yet.</p>}
      <ul className="space-y-2">
        {rows.map((r, i) => (
          <li key={i} className="grid items-end gap-2 rounded-xl border border-slate-200 p-3 sm:grid-cols-[1fr_1fr_auto_auto]">
            <Labelled id={`lg-code-${i}`} label="Language">
              <select id={`lg-code-${i}`} className={text} value={r.languageCode} onChange={(e) => update(i, { languageCode: e.target.value })}>
                <option value="">Choose…</option>
                {LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
                {r.languageCode && !LANGUAGES.some((l) => l.code === r.languageCode) && <option value={r.languageCode}>{r.languageCode}</option>}
              </select>
            </Labelled>
            <Labelled id={`lg-level-${i}`} label="Proficiency">
              <select id={`lg-level-${i}`} className={text} value={r.proficiencyLevel} onChange={(e) => update(i, { proficiencyLevel: e.target.value })}>
                {PROFICIENCY.map(([code, label]) => <option key={code} value={code}>{label}</option>)}
                {!PROFICIENCY.some(([code]) => code === r.proficiencyLevel) && <option value={r.proficiencyLevel}>{r.proficiencyLevel}</option>}
              </select>
            </Labelled>
            <label className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold"><input type="radio" name="primary-language" className="size-5" checked={r.isPrimary} onChange={() => update(i, { isPrimary: true })} />Primary</label>
            <button type="button" onClick={() => { setRows(rows.filter((_, n) => n !== i)); setDone(''); }} className="min-h-11 rounded-lg border border-slate-300 px-3 text-sm font-semibold">Remove<span className="sr-only"> language {i + 1}</span></button>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" onClick={() => { setRows([...rows, { languageCode: '', proficiencyLevel: 'FLUENT', isPrimary: !rows.length }]); setDone(''); }}>Add a language</Button>
      </div>
      {shown && problem && <p role="alert" className="text-sm font-semibold text-red-700">{problem}</p>}
      <Outcome failure={failure} done={done} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" busy={save.isPending} disabled={!dirty}>{save.isPending ? 'Saving…' : 'Save teaching languages'}</Button>
        {dirty && <Button type="button" variant="outline" disabled={save.isPending} onClick={() => { setRows(saved); setShown(false); setFailure(''); }}>Discard changes</Button>}
      </div>
    </form>
  );
}

// ---------------------------------------------------------------- qualifications

function QualificationForm({ initial, submitLabel, onCancel, onDone }: { initial: QualificationValues; submitLabel: string; onCancel?: () => void; onDone: (v: QualificationValues) => Promise<void> }) {
  const [v, setV] = useState(initial);
  const [errors, setErrors] = useState<QualificationErrors>({});
  const [failure, setFailure] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k: keyof QualificationValues, val: string) => setV({ ...v, [k]: val });
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFailure('');
    const found = validateQualification(v);
    setErrors(found);
    if (Object.keys(found).length) return;
    setBusy(true);
    try { await onDone(v); setV(initial); }
    catch (err) { setFailure(message(err, 'The qualification could not be saved.')); }
    finally { setBusy(false); }
  };
  const id = initial.qualificationName ? 'qe' : 'qn';
  return (
    <form noValidate onSubmit={submit} aria-label={submitLabel} className="space-y-3 rounded-xl border border-slate-200 p-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Labelled id={`${id}-name`} label="Qualification or certificate" error={errors.qualificationName}><input id={`${id}-name`} className={text} value={v.qualificationName} onChange={(e) => set('qualificationName', e.target.value)} /></Labelled>
        <Labelled id={`${id}-inst`} label="Institution" error={errors.institutionName}><input id={`${id}-inst`} className={text} value={v.institutionName} onChange={(e) => set('institutionName', e.target.value)} /></Labelled>
        <Labelled id={`${id}-spec`} label="Specialisation (optional)" error={errors.specialisation}><input id={`${id}-spec`} className={text} value={v.specialisation} onChange={(e) => set('specialisation', e.target.value)} /></Labelled>
        <Labelled id={`${id}-year`} label="Year completed (optional)" error={errors.completionYear}><input id={`${id}-year`} inputMode="numeric" className={text} value={v.completionYear} onChange={(e) => set('completionYear', e.target.value)} /></Labelled>
      </div>
      {failure && <p role="alert" className="text-sm font-semibold text-red-700">{failure}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" busy={busy}>{busy ? 'Saving…' : submitLabel}</Button>
        {onCancel && <Button type="button" variant="outline" onClick={onCancel} disabled={busy}>Cancel</Button>}
      </div>
    </form>
  );
}

function QualificationsManager({ list }: { list: Qualification[] }) {
  const add = useAddQualification();
  const update = useUpdateQualification();
  const remove = useRemoveQualification();
  const [editing, setEditing] = useState<string | null>(null);
  const [removing, setRemoving] = useState<Qualification | null>(null);
  const [removeError, setRemoveError] = useState('');
  const [done, setDone] = useState('');
  return (
    <div className="space-y-3">
      {!list.length && <p className="text-sm text-slate-600">No qualifications added yet.</p>}
      <ul className="space-y-2">
        {list.map((q) => (
          <li key={q.id} className="rounded-xl border border-slate-200 p-3 text-sm">
            {editing === q.id ? (
              <QualificationForm initial={qualificationValues(q)} submitLabel="Save changes" onCancel={() => setEditing(null)}
                onDone={async (v) => { await update.mutateAsync({ id: q.id, data: qualificationBody(v) }); setEditing(null); setDone('Qualification updated.'); }} />
            ) : (
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-semibold">{q.qualificationName}</p>
                  <p className="text-xs text-slate-600">{[q.institutionName, q.specialisation, q.completionYear].filter(Boolean).join(' · ')}</p>
                  <p className="text-xs font-semibold text-slate-700">{verificationLabel(q.verificationStatus)}{isLocked(q) ? ' · approved by the platform, so it cannot be changed here' : ''}</p>
                </div>
                {!isLocked(q) && (
                  <div className="flex gap-2">
                    <button type="button" onClick={() => { setEditing(q.id); setDone(''); }} className="min-h-11 rounded-lg border border-slate-300 px-3 text-sm font-semibold">Edit<span className="sr-only"> {q.qualificationName}</span></button>
                    <button type="button" onClick={() => { setRemoving(q); setRemoveError(''); }} className="min-h-11 rounded-lg border border-red-300 px-3 text-sm font-semibold text-red-700">Remove<span className="sr-only"> {q.qualificationName}</span></button>
                  </div>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
      <h3 className="text-sm font-bold">Add a qualification</h3>
      <QualificationForm initial={EMPTY_QUALIFICATION} submitLabel="Add qualification" onDone={async (v) => { await add.mutateAsync(qualificationBody(v)); setDone('Qualification added. It stays pending until the platform verifies it.'); }} />
      <Outcome failure="" done={done} />
      <p className="text-xs text-slate-500">New qualifications start as pending. Only an administrator can verify one, and verified qualifications are read-only here.</p>
      {removing && (
        <ConfirmDialog title="Remove this qualification?" confirm="Remove qualification" busy={remove.isPending} error={removeError} onCancel={() => setRemoving(null)}
          onConfirm={() => { setRemoveError(''); remove.mutateAsync(removing.id).then(() => { setRemoving(null); setDone('Qualification removed.'); }).catch((e) => setRemoveError(message(e, 'It could not be removed.'))); }}>
          <p><strong>{removing.qualificationName}</strong> will be removed from your profile.</p>
        </ConfirmDialog>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- teaching experience

function ExperienceForm({ id, initial, submitLabel, onCancel, onDone }: { id: string; initial: ExperienceValues; submitLabel: string; onCancel?: () => void; onDone: (v: ExperienceValues) => Promise<void> }) {
  const [v, setV] = useState(initial);
  const [errors, setErrors] = useState<ExperienceErrors>({});
  const [failure, setFailure] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k: keyof ExperienceValues, val: string | boolean) => setV({ ...v, [k]: val });
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFailure('');
    const found = validateExperience(v);
    setErrors(found);
    if (Object.keys(found).length) return;
    setBusy(true);
    try { await onDone(v); setV(initial); }
    catch (err) { setFailure(message(err, 'The experience entry could not be saved.')); }
    finally { setBusy(false); }
  };
  return (
    <form noValidate onSubmit={submit} aria-label={submitLabel} className="space-y-3 rounded-xl border border-slate-200 p-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Labelled id={`${id}-role`} label="Role" error={errors.designation}><input id={`${id}-role`} className={text} value={v.designation} onChange={(e) => set('designation', e.target.value)} /></Labelled>
        <Labelled id={`${id}-org`} label="School or organisation" error={errors.organisationName}><input id={`${id}-org`} className={text} value={v.organisationName} onChange={(e) => set('organisationName', e.target.value)} /></Labelled>
        <Labelled id={`${id}-start`} label="Start date" error={errors.startDate}><input id={`${id}-start`} type="date" className={text} value={v.startDate} onChange={(e) => set('startDate', e.target.value)} /></Labelled>
        <Labelled id={`${id}-end`} label="End date" error={errors.endDate}><input id={`${id}-end`} type="date" className={text} disabled={v.currentlyWorking} value={v.currentlyWorking ? '' : v.endDate} onChange={(e) => set('endDate', e.target.value)} /></Labelled>
      </div>
      <label className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold"><input type="checkbox" className="size-5" checked={v.currentlyWorking} onChange={(e) => set('currentlyWorking', e.target.checked)} />I still work here</label>
      {failure && <p role="alert" className="text-sm font-semibold text-red-700">{failure}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" busy={busy}>{busy ? 'Saving…' : submitLabel}</Button>
        {onCancel && <Button type="button" variant="outline" onClick={onCancel} disabled={busy}>Cancel</Button>}
      </div>
    </form>
  );
}

function ExperienceManager({ list }: { list: Experience[] }) {
  const add = useAddExperience();
  const update = useUpdateExperience();
  const remove = useRemoveExperience();
  const [editing, setEditing] = useState<string | null>(null);
  const [removing, setRemoving] = useState<Experience | null>(null);
  const [removeError, setRemoveError] = useState('');
  const [done, setDone] = useState('');
  return (
    <div className="space-y-3">
      {!list.length && <p className="text-sm text-slate-600">No teaching experience added yet.</p>}
      <ul className="space-y-2">
        {list.map((x) => (
          <li key={x.id} className="rounded-xl border border-slate-200 p-3 text-sm">
            {editing === x.id ? (
              <ExperienceForm id="xe" initial={experienceValues(x)} submitLabel="Save experience" onCancel={() => setEditing(null)}
                onDone={async (v) => { await update.mutateAsync({ id: x.id, data: experienceBody(v) }); setEditing(null); setDone('Experience updated.'); }} />
            ) : (
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-semibold">{x.designation} at {x.organisationName}</p>
                  <p className="text-xs text-slate-600">{x.startDate.slice(0, 10)} to {x.currentlyWorking ? 'now' : (x.endDate?.slice(0, 10) ?? 'not recorded')}</p>
                </div>
                <div className="flex gap-2">
                  <button type="button" onClick={() => { setEditing(x.id); setDone(''); }} className="min-h-11 rounded-lg border border-slate-300 px-3 text-sm font-semibold">Edit<span className="sr-only"> {x.designation}</span></button>
                  <button type="button" onClick={() => { setRemoving(x); setRemoveError(''); }} className="min-h-11 rounded-lg border border-red-300 px-3 text-sm font-semibold text-red-700">Remove<span className="sr-only"> {x.designation}</span></button>
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
      <h3 className="text-sm font-bold">Add experience</h3>
      <ExperienceForm id="xn" initial={EMPTY_EXPERIENCE} submitLabel="Add experience" onDone={async (v) => { await add.mutateAsync(experienceBody(v)); setDone('Experience added.'); }} />
      <Outcome failure="" done={done} />
      {removing && (
        <ConfirmDialog title="Remove this experience?" confirm="Remove experience" busy={remove.isPending} error={removeError} onCancel={() => setRemoving(null)}
          onConfirm={() => { setRemoveError(''); remove.mutateAsync(removing.id).then(() => { setRemoving(null); setDone('Experience removed.'); }).catch((e) => setRemoveError(message(e, 'It could not be removed.'))); }}>
          <p><strong>{removing.designation}</strong> at {removing.organisationName} will be removed from your profile.</p>
        </ConfirmDialog>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- page

export function EditProfile() {
  const account = useOwnAccount();
  const profile = useTutorProfile();
  // One placeholder for the whole page until both reads have answered. Cards that arrive one at a time push the
  // ones below them (the photo and platform cards) down the screen; a single block that is replaced moves nothing.
  const waiting = (q: { data?: unknown; isError: boolean }) => q.data === undefined && !q.isError;
  if (waiting(account) || waiting(profile)) return <LoadingState label="Loading your profile" className="min-h-[70vh]" />;
  return (
    <div className="space-y-4">
      <Card title="Personal information"><Query query={account}>{(a) => <PersonalForm account={a} />}</Query></Card>
      <Query query={profile}>
        {(p) => (
          <>
            <Card title="Professional information"><ProfessionalForm profile={p.profile} /></Card>
            <Card title="Languages of instruction"><LanguagesForm saved={p.languages ?? []} /></Card>
            <Card title="Qualifications and certifications"><QualificationsManager list={p.qualifications ?? []} /></Card>
            <Card title="Teaching experience"><ExperienceManager list={p.experiences ?? []} /></Card>
            <Card title="Subjects and specialisations">
              <ExpertiseManager verificationStatus={p.profile.verificationStatus} />
            </Card>
          </>
        )}
      </Query>
      <Card title="Profile photo">
        <Unavailable title="Profile photo changes are not available for tutors">The platform returns a photo reference for tutors, not a picture that can be shown, so an upload could not be displayed afterwards. Your initials are used instead.</Unavailable>
      </Card>
      <Card title="Controlled by the platform">
        <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700">{ADMIN_CONTROLLED.map((x) => <li key={x}>{x}</li>)}</ul>
        <p className="mt-2 text-xs text-slate-500">These are set by an administrator. They are shown on your profile but cannot be changed here.</p>
      </Card>
    </div>
  );
}
