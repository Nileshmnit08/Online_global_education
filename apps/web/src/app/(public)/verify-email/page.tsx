'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { AuthCard, FormError } from '@/components/auth';
import { Button, buttonClass } from '@/components/ui';
import { useT } from '@/i18n/client';
import { api } from '@/lib/api';

function Verify() {
  const token = useSearchParams().get('token');
  const [state, setState] = useState<'idle' | 'busy' | 'done'>('idle');
  const [failure, setFailure] = useState('');
  const t = useT();

  const confirm = async () => {
    setState('busy');
    setFailure('');
    try {
      await api('/identity/verify/email/confirm', { method: 'POST', body: JSON.stringify({ token }) });
      setState('done');
    } catch (e) {
      setState('idle');
      setFailure(e instanceof Error ? e.message : t('auth.verify.failed'));
    }
  };

  return (
    <AuthCard title={t('auth.verify.title')} subtitle={t(token ? 'auth.verify.confirm' : 'auth.verify.openLink')}>
      <div className="space-y-4 text-center">
        <FormError message={failure} />
        {state === 'done' ? (
          <>
            <p role="status">{t('auth.verify.done')}</p>
            <Link href="/login" className={buttonClass()}>{t('auth.verify.continue')}</Link>
          </>
        ) : (
          <Button onClick={confirm} busy={state === 'busy'} disabled={!token}>{t('auth.verify.submit')}</Button>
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
