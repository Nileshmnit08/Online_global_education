'use client';

import { onwardHref } from '@/lib/communications';
import { ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { ActiveSessions, PreferenceMatrix } from '@/components/account/settings';
import { NotificationCenter } from '@/components/account/notifications';
import { Query } from '@/components/query';
import { Button, Card, Unavailable } from '@/components/ui';
import { field, Labelled } from '@/components/tutor/course/shared';
import { Outcome, message, when } from '@/components/tutor/account/shared';
import { signOutEverywhere, useNotificationPreferences, useSaveUserPreferences, useUserPreferences } from '@/hooks/account';
import { useChangePassword, useOwnAccount } from '@/hooks/tutorAccount';
import { DATE_FORMATS, LANGUAGES, timeZones, type UserPreferences } from '@/lib/account';
import { applyAuth } from '@/lib/api';
import { useSession } from '@/lib/session';
import { MIN_PASSWORD, TUTOR_CATEGORIES, TUTOR_CATEGORY_LABEL, validatePasswordChange, validZone } from '@/lib/tutorAccount';

// ---------------------------------------------------------------- account preferences

function PreferencesForm({ saved }: { saved: UserPreferences }) {
  const [v, setV] = useState(saved);
  const [error, setError] = useState('');
  const [failure, setFailure] = useState('');
  const [done, setDone] = useState('');
  const save = useSaveUserPreferences();
  const zones = useMemo(() => timeZones(), []);
  const list = zones.includes(v.timezone) ? zones : [v.timezone, ...zones];
  const dirty = v.language !== saved.language || v.timezone !== saved.timezone || v.dateFormat !== saved.dateFormat;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFailure(''); setDone('');
    if (!validZone(v.timezone)) { setError('Choose a valid time zone.'); return; }
    setError('');
    try { await save.mutateAsync({ language: v.language, timezone: v.timezone, dateFormat: v.dateFormat }); setDone('Your preferences were saved.'); }
    catch (err) { setFailure(message(err, 'Your preferences could not be saved.')); }
  };
  const set = (k: keyof UserPreferences, val: string) => { setV({ ...v, [k]: val }); setDone(''); };
  return (
    <form noValidate onSubmit={submit} aria-label="Account preferences" className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-3">
        <Labelled id="ap-lang" label="Language" hint="Saved for your account. The platform is shown in English for now.">
          <select id="ap-lang" className={field} value={v.language} onChange={(e) => set('language', e.target.value)}>
            {LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
            {!LANGUAGES.some((l) => l.code === v.language) && <option value={v.language}>{v.language}</option>}
          </select>
        </Labelled>
        <Labelled id="ap-tz" label="Time zone" error={error}>
          <select id="ap-tz" className={field} value={v.timezone} onChange={(e) => set('timezone', e.target.value)}>{list.map((z) => <option key={z} value={z}>{z}</option>)}</select>
        </Labelled>
        <Labelled id="ap-date" label="Date format" hint="Saved for your account. Dates currently follow your device’s format.">
          <select id="ap-date" className={field} value={v.dateFormat} onChange={(e) => set('dateFormat', e.target.value)}>
            {DATE_FORMATS.map((f) => <option key={f} value={f}>{f}</option>)}
            {!DATE_FORMATS.includes(v.dateFormat) && <option value={v.dateFormat}>{v.dateFormat}</option>}
          </select>
        </Labelled>
      </div>
      <Outcome failure={failure} done={done} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" busy={save.isPending} disabled={!dirty}>{save.isPending ? 'Saving…' : 'Save preferences'}</Button>
        {dirty && <Button type="button" variant="outline" disabled={save.isPending} onClick={() => { setV(saved); setError(''); setFailure(''); }}>Discard changes</Button>}
      </div>
    </form>
  );
}

export function TutorAccountSettings() {
  const prefs = useUserPreferences();
  return (
    <>
      <Card title="Account preferences"><Query query={prefs}>{(p) => <PreferencesForm saved={p} />}</Query></Card>
      <Card title="Communication preferences">
        <p className="text-sm">Choose which kinds of message reach your inbox, and see which channels exist. Email and push are not available yet.</p>
        <Link href="/tutor/settings/notifications" className="mt-2 inline-flex min-h-11 items-center font-semibold text-(--accent) underline">Open notification preferences</Link>
      </Card>
      <Card title="Privacy">
        <Unavailable title="No privacy controls are available yet">The platform has no setting for who can see a tutor’s profile details, so none is shown here. Nothing on this page changes who can see your information.</Unavailable>
      </Card>
      <Card title="Profile and security">
        <ul className="grid gap-3 sm:grid-cols-2">
          {[['/tutor/profile/edit', 'Edit profile', 'Name, biography, experience, languages and qualifications.'], ['/tutor/settings/security', 'Security', 'Verification, password and signing out.']].map(([href, t, d]) => (
            <li key={href}><Link href={href} className="block h-full rounded-xl border border-slate-200 p-4 hover:border-(--accent) hover:bg-slate-50"><span className="block text-sm font-bold">{t}</span><span className="mt-1 block text-xs text-slate-600">{d}</span></Link></li>
          ))}
        </ul>
      </Card>
    </>
  );
}

// ---------------------------------------------------------------- security

const NO_PASSWORDS = { currentPassword: '', newPassword: '', confirmPassword: '' };
const PASSWORD_FIELDS = [['currentPassword', 'Current password', 'current-password'], ['newPassword', 'New password', 'new-password'], ['confirmPassword', 'Repeat the new password', 'new-password']] as const;

function ChangePasswordForm() {
  const [v, setV] = useState(NO_PASSWORDS);
  const [errors, setErrors] = useState<Partial<typeof NO_PASSWORDS>>({});
  const [failure, setFailure] = useState('');
  const [done, setDone] = useState('');
  const save = useChangePassword();
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFailure(''); setDone('');
    const found = validatePasswordChange(v);
    setErrors(found);
    if (Object.keys(found).length) return;
    try {
      await save.mutateAsync(v);
      setV(NO_PASSWORDS);
      setDone('Your password was changed. Any other devices have been signed out.');
    } catch (err) { setFailure(message(err, 'Your password could not be changed.')); }
  };
  return (
    <form noValidate onSubmit={submit} aria-label="Change password" className="space-y-3">
      <div className="grid gap-3 sm:max-w-sm">
        {PASSWORD_FIELDS.map(([key, label, autoComplete]) => (
          <Labelled key={key} id={`pw-${key}`} label={label} error={errors[key]} hint={key === 'newPassword' ? `At least ${MIN_PASSWORD} characters.` : undefined}>
            <input id={`pw-${key}`} type="password" autoComplete={autoComplete} className={field} value={v[key]} onChange={(e) => { setV({ ...v, [key]: e.target.value }); setDone(''); }} />
          </Labelled>
        ))}
      </div>
      <Outcome failure={failure} done={done} />
      <Button type="submit" busy={save.isPending} disabled={!v.currentPassword || !v.newPassword || !v.confirmPassword}><ShieldCheck className="size-4" aria-hidden />{save.isPending ? 'Saving…' : 'Change password'}</Button>
      <p className="text-xs text-slate-500">If you no longer know your current password, ask the platform’s support team: reset messages cannot be delivered until email is set up.</p>
    </form>
  );
}

export function TutorSecurity() {
  const account = useOwnAccount();
  const { logout } = useSession();
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const everywhere = async () => {
    setBusy(true); setFailure('');
    try { await signOutEverywhere(); applyAuth(null); router.replace('/login'); }
    catch (e) { setFailure(message(e, 'Signing out of all devices failed.')); setBusy(false); }
  };
  return (
    <>
      <Card title="Account details">
        <Query query={account}>
          {(a) => (
            <dl className="grid gap-4 sm:grid-cols-2">
              <div><dt className="text-xs text-slate-500">Registered email</dt><dd className="break-words text-sm font-semibold">{a.email ?? 'Not provided'}</dd><dd className="text-xs text-slate-600">{a.email ? (a.emailVerified ? 'Verified' : 'Not verified') : ''}</dd></div>
              <div><dt className="text-xs text-slate-500">Registered mobile number</dt><dd className="text-sm font-semibold">{a.mobileNumber ?? 'Not provided'}</dd><dd className="text-xs text-slate-600">{a.mobileNumber ? (a.mobileVerified ? 'Verified' : 'Not verified') : ''}</dd></div>
              <div><dt className="text-xs text-slate-500">Account created</dt><dd className="text-sm font-semibold">{when(a.createdAt)}</dd></div>
              <div><dt className="text-xs text-slate-500">Last sign-in</dt><dd className="text-sm font-semibold text-slate-500">Not recorded by the platform</dd></div>
            </dl>
          )}
        </Query>
      </Card>
      <Card title="Password"><ChangePasswordForm /></Card>
      <ActiveSessions />
      <Card title="Sign out">
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => void logout().then(() => router.replace('/login'))}>Sign out of this device</Button>
            {!confirming && <Button variant="outline" onClick={() => setConfirming(true)}>Sign out of all devices</Button>}
          </div>
          {confirming && (
            <div role="alertdialog" aria-label="Confirm sign out of all devices" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm">
              <p className="font-semibold">Sign out of every device, including this one?</p>
              <p className="mt-1 text-xs text-slate-700">The platform cannot sign out only your other devices. You will need to sign in again here.</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <Button onClick={() => void everywhere()} busy={busy}>Yes, sign out everywhere</Button>
                <Button variant="outline" onClick={() => setConfirming(false)} disabled={busy}>Cancel</Button>
              </div>
            </div>
          )}
          {failure && <p role="alert" className="text-sm font-semibold text-red-700">{failure}</p>}
        </div>
      </Card>
    </>
  );
}

// ---------------------------------------------------------------- notifications

export function TutorNotifications() {
  return (
    <NotificationCenter
      emptyMessage="Nothing has been sent to you yet. Verification updates and platform announcements appear here when they are issued; no example notifications are shown."
      hrefFor={(n) => onwardHref('tutor', n)}
    />
  );
}

export function TutorNotificationPreferences() {
  const prefs = useNotificationPreferences();
  const prefsGeneral = useUserPreferences();
  const account = useOwnAccount();
  const timezone = account.data?.profile?.timezone || prefsGeneral.data?.timezone || 'UTC';
  return (
    <Card title="Notification preferences">
      <Query query={prefs}>{({ preferences }) => <PreferenceMatrix rows={preferences} timezone={timezone} categories={TUTOR_CATEGORIES} labels={TUTOR_CATEGORY_LABEL} />}</Query>
    </Card>
  );
}
