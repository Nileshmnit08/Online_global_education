'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { AuthCard, FormError, PasswordField } from '@/components/auth';
import { Button, Field } from '@/components/ui';
import { safeNext } from '@/lib/access';
import { useT } from '@/i18n/client';
import { useSession } from '@/lib/session';
import { loginSchema, type LoginValues } from '@/lib/validation';

function LoginForm() {
  const { login, status, user } = useSession();
  const router = useRouter();
  const next = useSearchParams().get('next');
  const [failure, setFailure] = useState('');
  const t = useT();
  const { register, handleSubmit, formState } = useForm<LoginValues>({ resolver: zodResolver(loginSchema) });

  useEffect(() => {
    if (status === 'authenticated') router.replace(safeNext(next, user!.roles));
  }, [status, user, next, router]);

  const submit = handleSubmit(async ({ identifier, password }) => {
    setFailure('');
    try {
      await login(identifier, password);
    } catch (e) {
      setFailure(e instanceof Error ? e.message : t('auth.login.failed'));
    }
  });

  return (
    <AuthCard title={t('auth.login.title')} subtitle={t('auth.login.subtitle')}>
      <form onSubmit={submit} noValidate className="space-y-4">
        <FormError message={failure} />
        <Field label={t('auth.login.identifier')} autoComplete="username" error={t.maybe(formState.errors.identifier?.message)} {...register('identifier')} />
        <PasswordField label={t('auth.login.password')} autoComplete="current-password" error={t.maybe(formState.errors.password?.message)} {...register('password')} />
        <div className="text-right">
          <Link href="/forgot-password" className="text-sm font-semibold text-blue-700 hover:underline">{t('auth.login.forgot')}</Link>
        </div>
        <Button type="submit" className="w-full" busy={formState.isSubmitting}>{t('auth.login.submit')}</Button>
        <p className="text-center text-sm">
          {t('auth.login.noAccount')} <Link href="/register" className="font-semibold text-blue-700">{t('auth.login.register')}</Link>
        </p>
      </form>
    </AuthCard>
  );
}

export default function Login() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
