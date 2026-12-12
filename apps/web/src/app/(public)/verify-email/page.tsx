'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { AuthCard, FormError } from '@/components/auth';
import { Button, buttonClass } from '@/components/ui';
import { api } from '@/lib/api';

function Verify() {
  const token = useSearchParams().get('token');
  const [state, setState] = useState<'idle' | 'busy' | 'done'>('idle');
  const [failure, setFailure] = useState('');

  const confirm = async () => {
    setState('busy');
    setFailure('');
    try {
      await api('/identity/verify/email/confirm', { method: 'POST', body: JSON.stringify({ token }) });
      setState('done');
    } catch (e) {
      setState('idle');
      setFailure(e instanceof Error ? e.message : 'Verification failed');
    }
  };

  return (
    <AuthCard title="Verify your email" subtitle={token ? 'Confirm this address belongs to you' : 'Open the link from your verification email'}>
      <div className="space-y-4 text-center">
        <FormError message={failure} />
        {state === 'done' ? (
          <>
            <p role="status">Your email is verified.</p>
            <Link href="/login" className={buttonClass()}>Continue</Link>
          </>
        ) : (
          <Button onClick={confirm} busy={state === 'busy'} disabled={!token}>Verify email</Button>
        )}
      </div>
    </AuthCard>
  );
}

export default function Page() {
  return (
    <Suspense>
      <Verify />
    </Suspense>
  );
}
