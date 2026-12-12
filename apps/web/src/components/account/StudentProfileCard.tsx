'use client';

import Link from 'next/link';
import { buttonClass, cx, Progress } from '@/components/ui';
import { dateOnly, initials, type AccountProfile } from '@/lib/account';

export function Avatar({ name, src, size = 'md' }: { name: string; src?: string | null; size?: 'md' | 'lg' }) {
  const dim = size === 'lg' ? 'size-24 text-3xl' : 'size-16 text-xl';
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={`Preview of your new photo`} className={cx('shrink-0 rounded-full object-cover', dim)} />
  ) : (
    <span aria-hidden className={cx('flex shrink-0 items-center justify-center rounded-full bg-(--accent-soft) font-bold text-(--accent)', dim)}>{initials(name)}</span>
  );
}

export const fullName = (a: AccountProfile) => [a.commonProfile?.firstName, a.commonProfile?.lastName].filter(Boolean).join(' ');

export function StudentProfileCard({ account }: { account: AccountProfile }) {
  const name = fullName(account) || account.email || 'Student';
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
      <Avatar name={name} />
      <div className="min-w-0 flex-1">
        <h2 className="truncate text-xl font-bold">{name}</h2>
        {account.studentProfile && <p className="text-sm text-slate-600">Student ID <b>{account.studentProfile.studentCode}</b></p>}
        {account.studentProfile && (
          <div className="mt-2 max-w-xs">
            <p className="mb-1 text-xs text-slate-500">Profile completion</p>
            <Progress value={account.studentProfile.profileCompletionPercentage} label="Profile completion" />
          </div>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <Link href="/student/profile/edit" className={buttonClass('primary')}>Edit profile</Link>
        <Link href="/student/profile/edit#photo" className={buttonClass('outline')}>Change profile picture</Link>
        <Link href="/student/courses" className={buttonClass('outline')}>My courses</Link>
        <Link href="/student/settings" className={buttonClass('outline')}>Account settings</Link>
      </div>
    </div>
  );
}

const Fact = ({ label, value, note }: { label: string; value: string | null | undefined; note?: string }) => (
  <div className="min-w-0">
    <dt className="text-xs text-slate-500">{label}</dt>
    <dd className="break-words text-sm font-semibold">{value || <span className="font-normal text-slate-500">Not provided</span>}</dd>
    {note && <dd className="text-[11px] text-slate-500">{note}</dd>}
  </div>
);

export function PersonalInformation({ account }: { account: AccountProfile }) {
  const p = account.commonProfile;
  return (
    <dl className="grid gap-4 sm:grid-cols-2">
      <Fact label="Full name" value={fullName(account)} />
      <Fact label="Email address" value={account.email} note={account.emailVerified ? 'Verified' : 'Not verified'} />
      <Fact label="Mobile number" value={account.mobileNumber} note={account.mobileNumber ? (account.mobileVerified ? 'Verified' : 'Not verified') : undefined} />
      <Fact label="Date of birth" value={p?.dateOfBirth ? new Date(`${dateOnly(p.dateOfBirth)}T12:00:00`).toLocaleDateString(undefined, { dateStyle: 'long' }) : null} />
      <Fact label="City" value={p?.city} />
      <Fact label="Country" value={p?.countryCode} />
      <Fact label="Time zone" value={p?.timezone} />
      <Fact label="Preferred language" value={p?.preferredLanguage} />
    </dl>
  );
}
