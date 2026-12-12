'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { Button, Field } from '@/components/ui';
import { useCountries, useSaveProfile } from '@/hooks/account';
import { ApiError } from '@/lib/api';
import { useSession } from '@/lib/session';
import { LANGUAGES, profilePatch, profileValues, sameProfile, timeZones, unclearable, validateProfile, type AccountProfile, type ProfileErrors, type ProfileValues } from '@/lib/account';

const select = 'min-h-11 w-full rounded-lg border bg-white px-3 text-sm';
const LABEL: Record<keyof ProfileValues, string> = { firstName: 'First name', lastName: 'Last name', dateOfBirth: 'Date of birth', countryCode: 'Country', city: 'City', timezone: 'Time zone', preferredLanguage: 'Preferred language' };

/** Warns before the page or a link is left with unsaved changes. */
function useUnsavedGuard(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    const beforeUnload = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    const onClick = (e: MouseEvent) => {
      const a = (e.target as HTMLElement).closest('a[href]');
      if (!a || a.getAttribute('target') === '_blank' || a.getAttribute('href')?.startsWith('#')) return;
      if (!window.confirm('You have unsaved changes. Leave without saving?')) { e.preventDefault(); e.stopPropagation(); }
    };
    window.addEventListener('beforeunload', beforeUnload);
    document.addEventListener('click', onClick, true);
    return () => { window.removeEventListener('beforeunload', beforeUnload); document.removeEventListener('click', onClick, true); };
  }, [dirty]);
}

function Select({ id, label, value, onChange, error, children, hint }: { id: string; label: string; value: string; onChange: (v: string) => void; error?: string; children: React.ReactNode; hint?: string }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-semibold">{label}</label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} aria-invalid={!!error} aria-describedby={error ? `${id}-error` : undefined} className={`${select} ${error ? 'border-red-500' : 'border-slate-300'}`}>{children}</select>
      {hint && !error && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
      {error && <p id={`${id}-error`} className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  );
}

export function ProfileInformationForm({ account }: { account: AccountProfile }) {
  const saved = useMemo(() => profileValues(account), [account]);
  const [values, setValues] = useState<ProfileValues>(saved);
  const [errors, setErrors] = useState<ProfileErrors>({});
  const [failure, setFailure] = useState('');
  const [done, setDone] = useState('');
  const save = useSaveProfile();
  const router = useRouter();
  const { saveProfile: saveDisplayName } = useSession();
  const countries = useCountries();
  const zones = useMemo(() => timeZones(), []);
  const catalogue = Array.isArray(countries.data) ? countries.data : (countries.data?.items ?? []);
  const dirty = !sameProfile(values, saved);
  useUnsavedGuard(dirty && !save.isPending);

  const set = (k: keyof ProfileValues) => (v: string) => { setValues((x) => ({ ...x, [k]: v })); setErrors((x) => ({ ...x, [k]: undefined })); setDone(''); };
  const zoneList = values.timezone && !zones.includes(values.timezone) ? [values.timezone, ...zones] : zones;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (save.isPending) return;
    setFailure('');
    setDone('');
    const found = validateProfile(values, new Date(), zoneList);
    setErrors(found);
    if (Object.keys(found).length) return;
    const patch = profilePatch(values, saved);
    if (!Object.keys(patch).length) return setDone('There are no changes to save.');
    try {
      await save.mutateAsync(patch);
      // The header shows the display name. Keep it in step when it was just the full name.
      const oldFull = [saved.firstName, saved.lastName].filter(Boolean).join(' ');
      const display = account.commonProfile?.displayName;
      if ((patch.firstName || patch.lastName) && (!display || display === oldFull)) {
        const full = [patch.firstName ?? saved.firstName, patch.lastName ?? saved.lastName].filter(Boolean).join(' ');
        await saveDisplayName({ displayName: full }).catch(() => setFailure('Your details were saved, but the name shown in the header could not be updated.'));
      }
      setDone('Your profile was updated.');
    } catch (err) {
      setFailure(err instanceof ApiError && err.status === 409 ? `${err.message} Check the details and try again.` : err instanceof Error ? err.message : 'Your profile could not be saved.');
    }
  };

  const stuck = unclearable(values, saved);
  return (
    <form onSubmit={submit} noValidate className="space-y-5" aria-label="Edit profile">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="First name" name="firstName" autoComplete="given-name" value={values.firstName} onChange={(e) => set('firstName')(e.target.value)} error={errors.firstName} required />
        <Field label="Last name" name="lastName" autoComplete="family-name" value={values.lastName} onChange={(e) => set('lastName')(e.target.value)} error={errors.lastName} />
        <Field label="Date of birth" name="dateOfBirth" type="date" value={values.dateOfBirth} onChange={(e) => set('dateOfBirth')(e.target.value)} error={errors.dateOfBirth} />
        <Field label="City" name="city" autoComplete="address-level2" value={values.city} onChange={(e) => set('city')(e.target.value)} error={errors.city} />
        {catalogue.length ? (
          <Select id="countryCode" label="Country" value={values.countryCode} onChange={set('countryCode')} error={errors.countryCode}>
            <option value="">Not selected</option>
            {catalogue.map((c) => <option key={c.isoCode2} value={c.isoCode2}>{c.name}</option>)}
          </Select>
        ) : (
          <Field label="Country code" name="countryCode" maxLength={2} placeholder="IN" value={values.countryCode} onChange={(e) => set('countryCode')(e.target.value.toUpperCase())} error={errors.countryCode} />
        )}
        <Select id="timezone" label="Time zone" value={values.timezone} onChange={set('timezone')} error={errors.timezone}>
          <option value="">Not selected</option>
          {zoneList.map((z) => <option key={z} value={z}>{z}</option>)}
        </Select>
        <Select id="preferredLanguage" label="Preferred language" value={values.preferredLanguage} onChange={set('preferredLanguage')} error={errors.preferredLanguage} hint="Saved on your profile. The platform is shown in English for now.">
          <option value="">Not selected</option>
          {LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
          {values.preferredLanguage && !LANGUAGES.some((l) => l.code === values.preferredLanguage) && <option value={values.preferredLanguage}>{values.preferredLanguage}</option>}
        </Select>
      </div>
      <div className="rounded-xl bg-slate-50 p-3 text-sm">
        <p><b>Email:</b> {account.email ?? 'Not provided'} · <b>Mobile:</b> {account.mobileNumber ?? 'Not provided'}</p>
        <p className="mt-1 text-xs text-slate-600">Email and mobile number, your student ID, roles and verification status cannot be changed here.</p>
      </div>
      {stuck.length > 0 && <p className="text-xs text-amber-700">The platform cannot clear a saved value, so {stuck.map((k) => LABEL[k].toLowerCase()).join(', ')} will keep {stuck.length === 1 ? 'its' : 'their'} current value.</p>}
      <div aria-live="polite">
        {failure && <p role="alert" className="text-sm font-semibold text-red-700">{failure}</p>}
        {done && <p role="status" className="text-sm font-semibold text-emerald-700">{done}</p>}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" busy={save.isPending}>{save.isPending ? 'Saving…' : 'Save changes'}</Button>
        <Button type="button" variant="outline" onClick={() => router.push('/student/profile')}>{dirty ? 'Discard and go back' : 'Back to profile'}</Button>
      </div>
    </form>
  );
}
