'use client';

import Link from 'next/link';
import { Query } from '@/components/query';
import { fullName } from '@/components/account/StudentProfileCard';
import { ProfileInformationForm } from '@/components/account/ProfileInformationForm';
import { ProfilePhotoUpload } from '@/components/account/ProfilePhotoUpload';
import { Card } from '@/components/ui';
import { useAccountProfile } from '@/hooks/account';

export default function EditProfilePage() {
  const account = useAccountProfile();
  return (
    <>
      <Link href="/student/profile" className="inline-flex min-h-11 items-center text-sm font-semibold text-(--accent)">← Profile</Link>
      <Query query={account}>
        {(a) => (
          <>
            <div id="photo" className="scroll-mt-4">
              <Card title="Profile photo"><ProfilePhotoUpload name={fullName(a) || a.email || 'Student'} hasPhoto={!!a.commonProfile?.profilePhotoId} /></Card>
            </div>
            <Card title="Personal information"><ProfileInformationForm account={a} /></Card>
          </>
        )}
      </Query>
    </>
  );
}
