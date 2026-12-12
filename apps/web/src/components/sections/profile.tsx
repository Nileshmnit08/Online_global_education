'use client';

import { useRouter } from 'next/navigation';
import { ProfileAndSettingsPage } from '@public/profile/ProfileAndSettingsPage';
import { homeFor } from '@/lib/access';
import { useSession } from '@/lib/session';
import { Query, useApi } from '../query';

type Profile = Partial<Record<'firstName' | 'lastName' | 'countryCode' | 'city' | 'preferredLanguage' | 'timezone', string | null>>;

export function ProfileSection() {
  const { user, saveProfile } = useSession();
  const router = useRouter();
  const account = useApi<{ profile: Profile | null }>('/users/me/profile');
  const completion = useApi<{ percentage: number }>('/users/me/completion');
  const verification = useApi<{ emailVerifiedAt: string | null; mobileVerifiedAt: string | null }>('/identity/verify/status');

  return (
    <div className="embedded">
      <Query query={account}>
        {({ profile: saved }) => {
          const p: Profile = saved ?? {};
          return (
          <ProfileAndSettingsPage
            profile={{
              firstName: p.firstName ?? '',
              lastName: p.lastName ?? '',
              email: user!.email,
              mobileNumber: user!.mobileNumber,
              emailVerified: !!verification.data?.emailVerifiedAt,
              mobileVerified: !!verification.data?.mobileVerifiedAt,
              countryCode: p.countryCode ?? '',
              city: p.city ?? '',
              preferredLanguage: p.preferredLanguage ?? 'en',
              timezone: p.timezone ?? 'UTC',
              roles: user!.roles,
            }}
            completionPercentage={completion.data?.percentage ?? 0}
            activeRole={user!.roles[0]}
            onSwitchRole={(role) => router.push(homeFor([role]))}
            onSaveProfile={async (patch) => {
              const body = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== ''));
              await saveProfile(body);
            }}
          />
          );
        }}
      </Query>
    </div>
  );
}
