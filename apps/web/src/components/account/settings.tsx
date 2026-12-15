'use client';

import { ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Query } from '@/components/query';
import { Button, Card, EmptyState, Table, Unavailable } from '@/components/ui';
import {
  signOutEverywhere, useAccountProfile, useLearningPreferences, useNotificationPreferences, useSaveLearningPreferences,
  useSaveNotificationPreferences, useSaveUserPreferences, useSecurityEvents, useUserPreferences,
} from '@/hooks/account';
import { LANGUAGE_CATALOGUE } from '@/i18n/catalogue';
import { useLocale, useT } from '@/i18n/client';
import { isLocale } from '@/i18n/config';
import {
  CATEGORY_LABEL, channelEnabled, DATE_FORMATS, LEARNING_FORMATS, PREFERENCE_LABEL, preferenceChanges, STUDY_TIMES, SWITCHABLE, timeZones,
  type LearningPreferences, type PreferenceRow, type UserPreferences,
} from '@/lib/account';
import { applyAuth } from '@/lib/api';
import { useSession } from '@/lib/session';
import { formatWhen } from '@/lib/student';

const sel = 'min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm';

function Pick({ id, label, value, onChange, children, hint }: { id: string; label: string; value: string; onChange: (v: string) => void; children: ReactNode; hint?: string }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-semibold">{label}</label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={sel}>{children}</select>
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

function Feedback({ failure, done }: { failure: string; done: string }) {
  return (
    <div aria-live="polite">
      {failure && <p role="alert" className="text-sm font-semibold text-red-700">{failure}</p>}
      {done && <p role="status" className="text-sm font-semibold text-emerald-700">{done}</p>}
    </div>
  );
}

// ---------------------------------------------------------------- general + learning preferences

function GeneralForm({ saved }: { saved: UserPreferences }) {
  const t = useT();
  const { setLocale } = useLocale();
  const [v, setV] = useState(saved);
  const [failure, setFailure] = useState('');
  const [done, setDone] = useState('');
  const save = useSaveUserPreferences();
  const zones = useMemo(() => timeZones(), []);
  const list = zones.includes(v.timezone) ? zones : [v.timezone, ...zones];
  const dirty = v.language !== saved.language || v.timezone !== saved.timezone || v.dateFormat !== saved.dateFormat;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFailure(''); setDone('');
    try {
      await save.mutateAsync({ language: v.language, timezone: v.timezone, dateFormat: v.dateFormat });
      if (isLocale(v.language)) setLocale(v.language);
      setDone(t('portal.settingsForm.saved'));
    }
    catch (err) { setFailure(err instanceof Error ? err.message : t('portal.settingsForm.saveError')); }
  };
  return (
    <form onSubmit={submit} className="space-y-4" aria-label="General preferences">
      <div className="grid gap-4 sm:grid-cols-3">
        <Pick id="pref-language" label={t('portal.settingsForm.languageLabel')} value={v.language} onChange={(language) => setV({ ...v, language })} hint={t('portal.settingsForm.languageHint')}>
          {LANGUAGE_CATALOGUE.map((l) => <option key={l.code} value={l.code}>{l.native} — {l.english} ({l.code})</option>)}
          {!LANGUAGE_CATALOGUE.some((l) => l.code === v.language) && <option value={v.language}>{v.language}</option>}
        </Pick>
        <Pick id="pref-timezone" label={t('portal.settingsForm.timezoneLabel')} value={v.timezone} onChange={(timezone) => setV({ ...v, timezone })}>
          {list.map((z) => <option key={z} value={z}>{z}</option>)}
        </Pick>
        <Pick id="pref-date" label={t('portal.settingsForm.dateFormatLabel')} value={v.dateFormat} onChange={(dateFormat) => setV({ ...v, dateFormat })} hint={t('portal.settingsForm.dateFormatHint')}>
          {DATE_FORMATS.map((f) => <option key={f} value={f}>{f}</option>)}
          {!DATE_FORMATS.includes(v.dateFormat) && <option value={v.dateFormat}>{v.dateFormat}</option>}
        </Pick>
      </div>
      <Feedback failure={failure} done={done} />
      <Button type="submit" busy={save.isPending} disabled={!dirty}>{save.isPending ? t('portal.settingsForm.saving') : t('portal.settingsForm.save')}</Button>
    </form>
  );
}

function LearningForm({ saved }: { saved: LearningPreferences }) {
  const [v, setV] = useState({ format: saved.preferredLearningFormat ?? '', time: saved.preferredStudyTime ?? '' });
  const [failure, setFailure] = useState('');
  const [done, setDone] = useState('');
  const save = useSaveLearningPreferences();
  const dirty = v.format !== (saved.preferredLearningFormat ?? '') || v.time !== (saved.preferredStudyTime ?? '');
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFailure(''); setDone('');
    const body: Partial<LearningPreferences> = {};
    if (v.format) body.preferredLearningFormat = v.format;
    if (v.time) body.preferredStudyTime = v.time;
    try { await save.mutateAsync(body); setDone('Your learning preferences were saved.'); }
    catch (err) { setFailure(err instanceof Error ? err.message : 'Your learning preferences could not be saved.'); }
  };
  return (
    <form onSubmit={submit} className="space-y-4" aria-label="Learning preferences">
      <div className="grid gap-4 sm:grid-cols-2">
        <Pick id="learn-format" label="Preferred learning format" value={v.format} onChange={(format) => setV({ ...v, format })}>
          <option value="">Not selected</option>
          {LEARNING_FORMATS.map(([code, label]) => <option key={code} value={code}>{label}</option>)}
        </Pick>
        <Pick id="learn-time" label="Preferred study time" value={v.time} onChange={(time) => setV({ ...v, time })}>
          <option value="">Not selected</option>
          {STUDY_TIMES.map(([code, label]) => <option key={code} value={code}>{label}</option>)}
        </Pick>
      </div>
      <p className="text-xs text-slate-500">These are stored on your profile for your tutors and the platform. They do not send reminders by themselves.</p>
      <Feedback failure={failure} done={done} />
      <Button type="submit" busy={save.isPending} disabled={!dirty}>{save.isPending ? 'Saving…' : 'Save learning preferences'}</Button>
    </form>
  );
}

export function PreferenceSettings() {
  const general = useUserPreferences();
  const learning = useLearningPreferences();
  return (
    <>
      <Card title="General preferences"><Query query={general}>{(p) => <GeneralForm saved={p} />}</Query></Card>
      <Card title="Learning preferences"><Query query={learning}>{(p) => <LearningForm saved={p} />}</Query></Card>
      <Card title="Appearance">
        <Unavailable title="Theme choice is not available">The platform stores no theme preference for students, so there is nothing to save.</Unavailable>
      </Card>
    </>
  );
}

// ---------------------------------------------------------------- notification preferences

export function PreferenceMatrix({ rows, timezone, categories = SWITCHABLE, labels = PREFERENCE_LABEL }: { rows: PreferenceRow[]; timezone: string; categories?: readonly string[]; labels?: Record<string, string> }) {
  const initial = useMemo(() => Object.fromEntries(categories.map((c) => [c, channelEnabled(rows, c, 'IN_APP')])), [rows]);
  const [wanted, setWanted] = useState<Record<string, boolean>>(initial);
  const [failure, setFailure] = useState('');
  const [done, setDone] = useState('');
  const save = useSaveNotificationPreferences();
  useEffect(() => setWanted(initial), [initial]);
  const changes = preferenceChanges(rows, wanted, 'IN_APP', timezone, categories);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFailure(''); setDone('');
    try { await save.mutateAsync(changes); setDone('Your notification preferences were saved.'); }
    catch (err) { setFailure(err instanceof Error ? err.message : 'Your notification preferences could not be saved.'); }
  };
  return (
    <form onSubmit={submit} className="space-y-4" aria-label="Notification preferences">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[28rem] text-left text-sm">
          <caption className="sr-only">Notification channels by category</caption>
          <thead className="text-xs uppercase text-slate-500">
            <tr><th scope="col" className="border-b border-slate-200 py-2 pr-3">Category</th><th scope="col" className="border-b border-slate-200 py-2 pr-3">In-app</th><th scope="col" className="border-b border-slate-200 py-2 pr-3">Email</th><th scope="col" className="border-b border-slate-200 py-2">Push</th></tr>
          </thead>
          <tbody>
            {categories.map((c) => (
              <tr key={c} className="border-b border-slate-100">
                <th scope="row" className="py-2 pr-3 font-semibold">{labels[c] ?? CATEGORY_LABEL[c]}</th>
                <td className="py-2 pr-3">
                    <label className="inline-flex min-h-11 items-center gap-2">
                      <input type="checkbox" className="size-5" checked={wanted[c] ?? true} onChange={(e) => { setWanted({ ...wanted, [c]: e.target.checked }); setDone(''); }} />
                      <span className="sr-only">Show {labels[c] ?? CATEGORY_LABEL[c]} in the app</span>
                      <span aria-hidden className="text-xs">{wanted[c] ?? true ? 'On' : 'Off'}</span>
                    </label>
                  </td>
                  <td className="py-2 pr-3 text-xs text-slate-500">Not available</td>
                  <td className="py-2 text-xs text-slate-500">Not available</td>
                </tr>
            ))}
            <tr>
              <th scope="row" className="py-2 pr-3 font-semibold">Security</th>
              <td className="py-2 pr-3 text-xs text-slate-600">Always on</td>
              <td className="py-2 pr-3 text-xs text-slate-500">Not available</td>
              <td className="py-2 text-xs text-slate-500">Not available</td>
            </tr>
          </tbody>
        </table>
      </div>
      <ul className="list-disc space-y-1 pl-5 text-xs text-slate-600">
        <li>A category you switch off is left out of your inbox from then on. Critical notices are always shown.</li>
        <li>Email delivery is not connected, so no emails are sent.</li>
        <li>Push notifications are not available on the web. The platform has no live push service, so none are promised.</li>
        <li>Security notifications are mandatory and cannot be turned off.</li>
      </ul>
      <Feedback failure={failure} done={done} />
      <Button type="submit" busy={save.isPending} disabled={!changes.length}>{save.isPending ? 'Saving…' : 'Save notification preferences'}</Button>
    </form>
  );
}

export function NotificationPreferences() {
  const prefs = useNotificationPreferences();
  const account = useAccountProfile();
  const general = useUserPreferences();
  const timezone = account.data?.commonProfile?.timezone || general.data?.timezone || 'UTC';
  return (
    <Card title="Notification preferences">
      <Query query={prefs}>{({ preferences }) => <PreferenceMatrix rows={preferences} timezone={timezone} />}</Query>
    </Card>
  );
}

// ---------------------------------------------------------------- account settings overview

export function AccountSettings() {
  return (
    <>
      <Card title="Account settings">
        <ul className="grid gap-3 sm:grid-cols-2">
          {[
            ['/student/profile/edit', 'Personal information', 'Name, date of birth, city, country, time zone and profile photo.'],
            ['/student/settings/preferences', 'Preferences', 'Language, time zone, date format and learning preferences.'],
            ['/student/settings/notifications', 'Notifications', 'Choose which categories appear in your inbox.'],
            ['/student/settings/security', 'Security', 'Verification, password, and signing out.'],
          ].map(([href, title, text]) => (
            <li key={href}>
              <Link href={href} className="block h-full rounded-xl border border-slate-200 p-4 hover:border-(--accent) hover:bg-slate-50">
                <span className="block text-sm font-bold">{title}</span>
                <span className="mt-1 block text-xs text-slate-600">{text}</span>
              </Link>
            </li>
          ))}
        </ul>
      </Card>
      <Card title="Privacy">
        <Unavailable title="No privacy controls are available yet">
          The platform has no setting for what your tutors or parents can see, so none is shown here. Nothing on this page changes who can see your information.
        </Unavailable>
      </Card>
    </>
  );
}

// ---------------------------------------------------------------- security

export function ActiveSessions() {
  const events = useSecurityEvents();
  return (
    <Card title="Sessions and recent security activity">
      <div className="space-y-4">
        <Unavailable title="A list of your signed-in devices is not available">The platform does not expose your active sessions, so individual sessions cannot be reviewed or ended. You can sign out of every device below.</Unavailable>
        <div>
          <h3 className="mb-2 text-sm font-bold">Password security events</h3>
          <Query query={events}>
            {(list) =>
              list.length ? (
                <Table head={['Event', 'When', 'Device']} rows={list.slice(0, 10).map((e) => [e.eventType.replaceAll('_', ' ').toLowerCase(), formatWhen(e.createdAt), e.userAgent ?? 'Unknown'])} />
              ) : <EmptyState title="No password events recorded" />
            }
          </Query>
        </div>
      </div>
    </Card>
  );
}

export function SecuritySettings() {
  const account = useAccountProfile();
  const { logout } = useSession();
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');

  const everywhere = async () => {
    setBusy(true); setFailure('');
    try { await signOutEverywhere(); applyAuth(null); router.replace('/login'); }
    catch (e) { setFailure(e instanceof Error ? e.message : 'Signing out of all devices failed.'); setBusy(false); }
  };

  return (
    <>
      <Card title="Account details">
        <Query query={account}>
          {(a) => (
            <dl className="grid gap-4 sm:grid-cols-2">
              <div><dt className="text-xs text-slate-500">Registered email</dt><dd className="break-words text-sm font-semibold">{a.email ?? 'Not provided'}</dd><dd className="text-xs text-slate-600">{a.email ? (a.emailVerified ? 'Verified' : 'Not verified') : ''}</dd></div>
              <div><dt className="text-xs text-slate-500">Registered mobile number</dt><dd className="text-sm font-semibold">{a.mobileNumber ?? 'Not provided'}</dd><dd className="text-xs text-slate-600">{a.mobileNumber ? (a.mobileVerified ? 'Verified' : 'Not verified') : ''}</dd></div>
              <div><dt className="text-xs text-slate-500">Last sign-in</dt><dd className="text-sm font-semibold text-slate-500">Not recorded by the platform</dd></div>
            </dl>
          )}
        </Query>
      </Card>
      <Card title="Password">
        <div className="space-y-3">
          <p className="text-sm">The platform has no “change password” step for a signed-in student. To set a new password, use the secure recovery flow: it checks you by email or a code sent to your mobile, then signs you out everywhere.</p>
          <Link href="/forgot-password" className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-slate-300 px-4 text-sm font-semibold hover:bg-slate-50"><ShieldCheck className="size-4" aria-hidden />Reset my password</Link>
        </div>
      </Card>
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

