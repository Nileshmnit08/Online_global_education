'use client';

import Link from 'next/link';
import { Card, ErrorState, LoadingState, Progress, buttonClass } from '@/components/ui';
import { useAccountBasics, useTutorCourses, useTutorProfile } from '@/hooks/tutor';
import { completionLabel } from '@/lib/tutorAccount';
import { LANGUAGES } from '@/lib/account';
import { categoryName, isVerified, verificationLabel } from '@/lib/tutor';
import { initials } from '@/lib/account';
import { useSession } from '@/lib/session';

/** The API returns only a photo reference for tutors, never a URL, so initials are shown. */
export function TutorAvatar({ name, large }: { name: string; large?: boolean }) {
  return (
    <span aria-hidden className={`flex shrink-0 items-center justify-center rounded-full bg-purple-100 font-bold text-purple-800 ${large ? 'size-20 text-2xl' : 'size-14 text-lg'}`}>
      {initials(name)}
    </span>
  );
}

const Fact = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div>
    <dt className="text-xs text-slate-500">{label}</dt>
    <dd className="text-sm font-semibold text-slate-800">{children ?? 'Not provided'}</dd>
  </div>
);
const none = <span className="font-normal text-slate-500">Not provided</span>;

export function TutorProfileCard() {
  const { name } = useSession();
  const profile = useTutorProfile();
  const p = profile.data?.profile;
  return (
    <Card>
      <div className="flex flex-wrap items-center gap-4">
        <TutorAvatar name={name} large />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-xl font-bold">{p?.professionalDisplayName || name}</h2>
          {p && <p className="text-sm text-slate-600">{p.headline || p.currentDesignation || 'No headline yet'}</p>}
          {p && <p className={`mt-1 text-xs font-semibold ${isVerified(p.verificationStatus) ? 'text-emerald-700' : 'text-amber-700'}`}>{verificationLabel(p.verificationStatus)}</p>}
          {p && <div className="mt-2 max-w-xs"><Progress value={p.profileCompletionPercentage} label="Profile completion" /></div>}
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/tutor/profile/edit" className={buttonClass('primary')}>Edit profile</Link>
          <Link href="/tutor/courses" className={buttonClass('outline')}>My courses</Link>
        </div>
      </div>
    </Card>
  );
}

export function TutorProfileDetails() {
  const profile = useTutorProfile();
  const account = useAccountBasics();
  // Only the subject names are shown here, so learner analytics are not asked for.
  const courses = useTutorCourses({ withLearners: false });
  if (profile.isError) return <ErrorState message={profile.error.message} onRetry={() => void profile.refetch()} />;
  if (!profile.data) return <LoadingState />;
  const { profile: p } = profile.data;
  const categories = profile.data.categories ?? [];
  const qualifications = profile.data.qualifications ?? [];
  const experiences = profile.data.experiences ?? [];
  const languages = profile.data.languages ?? [];
  const cats = categories.map(categoryName).filter(Boolean) as string[];
  const subjects = [...new Set(courses.rows.map((r) => r.detail?.subjectName).filter(Boolean))] as string[];
  return (
    <>
      <Card title="Profile status">
        <div className="space-y-3">
          <Progress value={profile.data.completion?.percentage ?? p.profileCompletionPercentage} label="Profile completion" />
          {profile.data.completion?.missingItems?.length ? (
            <div><p className="text-xs text-slate-500">Still missing</p><ul className="list-disc pl-5 text-sm">{profile.data.completion.missingItems.map((m) => <li key={m}>{completionLabel(m)}</li>)}</ul></div>
          ) : <p className="text-sm text-emerald-800">Every item the platform checks is filled in.</p>}
          <dl className="grid gap-4 sm:grid-cols-2">
            <Fact label="Verification status">{verificationLabel(p.verificationStatus)}</Fact>
            <Fact label="Profile last updated">{p.updatedAt ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(p.updatedAt)) : none}</Fact>
          </dl>
          <p className="text-xs text-slate-500">The percentage is worked out by the platform from the profile items it checks; it is not a fixed figure.</p>
        </div>
      </Card>
      <Card title="Personal and contact">
        <dl className="grid gap-4 sm:grid-cols-2">
          <Fact label="Email">{account.data ? <>{account.data.email} <span className="text-xs font-normal text-slate-500">{account.data.emailVerified ? 'Verified' : 'Not verified'}</span></> : account.isError ? 'Unavailable' : '…'}</Fact>
          <Fact label="Mobile number">{account.data ? account.data.mobileNumber ?? none : account.isError ? 'Unavailable' : '…'}</Fact>
          <Fact label="Name">{account.data?.profile ? [account.data.profile.firstName, account.data.profile.lastName].filter(Boolean).join(' ') || none : account.isError ? 'Unavailable' : '…'}</Fact>
          <Fact label="Preferred language">{account.data?.profile?.preferredLanguage ? (LANGUAGES.find((l) => l.code === account.data!.profile!.preferredLanguage)?.label ?? account.data.profile.preferredLanguage) : none}</Fact>
          <Fact label="Location">{[p.city, p.timezone].filter(Boolean).join(' · ') || none}</Fact>
          <Fact label="Verification">{verificationLabel(p.verificationStatus)}</Fact>
        </dl>
      </Card>
      <Card title="Teaching profile">
        <dl className="grid gap-4 sm:grid-cols-2">
          <Fact label="Tutor category">{cats.length ? cats.join(', ') : none}</Fact>
          <Fact label="Current role">{[p.currentDesignation, p.organisationName].filter(Boolean).join(' at ') || none}</Fact>
          <Fact label="Teaching experience">{p.experienceYears ? `${p.experienceYears} year${p.experienceYears === 1 ? '' : 's'}` : none}</Fact>
          <Fact label="Languages">{languages.length ? languages.map((l) => `${l.languageCode.toUpperCase()}${l.isPrimary ? ' (primary)' : ''}`).join(', ') : none}</Fact>
          <Fact label="Teaching subjects">{courses.loading ? '…' : subjects.length ? subjects.join(', ') : none}</Fact>
        </dl>
        <div className="mt-4">
          <h3 className="text-xs text-slate-500">Biography</h3>
          <p className="text-sm text-slate-800">{p.professionalBio || 'No biography added yet.'}</p>
        </div>
      </Card>
      <Card title="Qualifications">
        {qualifications.length ? (
          <ul className="space-y-2">
            {qualifications.map((q) => (
              <li key={q.id} className="rounded-lg border border-slate-200 p-3 text-sm">
                <span className="font-semibold">{q.qualificationName}</span>
                <span className="block text-xs text-slate-600">{[q.institutionName, q.specialisation, q.completionYear].filter(Boolean).join(' · ')} · {verificationLabel(q.verificationStatus)}</span>
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-slate-600">No qualifications added yet.</p>}
        {experiences.length > 0 && (
          <ul className="mt-3 space-y-2">
            {experiences.map((e) => <li key={e.id} className="text-sm"><span className="font-semibold">{e.designation}</span> at {e.organisationName}</li>)}
          </ul>
        )}
      </Card>
      <p className="text-xs text-slate-500">Verification status, roles and permissions are set by the platform and cannot be changed here. Update your details under <Link href="/tutor/profile/edit" className="font-semibold text-(--accent) underline">Edit profile</Link>.</p>
    </>
  );
}

