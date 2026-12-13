'use client';

import { AccountFrame } from '@/components/tutor/account/shared';
import { EditProfile } from '@/components/tutor/account/edit';

export default function Page() {
  return <AccountFrame title="Edit profile" path="/tutor/profile/edit"><EditProfile /></AccountFrame>;
}
