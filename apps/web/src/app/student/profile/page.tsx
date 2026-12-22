'use client';

import { Query } from '@/components/query';
import { AcademicInformation } from '@/components/account/AcademicInformation';
import { MyTutorsSection } from '@/components/account/MyTutorsSection';
import { PersonalInformation, StudentProfileCard } from '@/components/account/StudentProfileCard';
import { Card } from '@/components/ui';
import { useAccountProfile } from '@/hooks/account';

export default function ProfilePage() {
  const account = useAccountProfile();
  return (
    <Query query={account}>
      {(a) => (
        <>
          <Card><StudentProfileCard account={a} /></Card>
          <Card title="Personal information"><PersonalInformation account={a} /></Card>
          <Card title="Academic information"><AcademicInformation /></Card>
          <Card title="My Tutors"><MyTutorsSection /></Card>
        </>
      )}
    </Query>
  );
}
