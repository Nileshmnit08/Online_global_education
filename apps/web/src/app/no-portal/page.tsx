'use client';

import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui';
import { useSession } from '@/lib/session';

export default function NoPortal() {
  const { logout } = useSession();
  const router = useRouter();
  return (
    <main className="mx-auto max-w-md space-y-4 p-10 text-center">
      <h1 className="text-2xl font-bold">No portal for your role yet</h1>
      <p className="text-sm text-slate-600">Your account is active, but a web portal for your role has not been built.</p>
      <Button variant="outline" onClick={() => void logout().then(() => router.replace('/login'))}>Log out</Button>
    </main>
  );
}
