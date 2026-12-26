'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { AuthCard, FormError, GoogleSignInButton, PasswordField } from '@/components/auth';
import { Button, Field } from '@/components/ui';
import { safeNext } from '@/lib/access';
import { api } from '@/lib/api';
import { useT } from '@/i18n/client';
import { useSession } from '@/lib/session';
import { loginSchema, type LoginValues } from '@/lib/validation';

function LoginForm() {
  const { login, retry, status, user } = useSession();
  const router = useRouter();
  const search = useSearchParams();
  const next = search.get('next');
  const googleParam = search.get('google');
  const googleError = search.get('google_error');
  const googleLink = search.get('google_link');
  const linkEmail = search.get('email') ?? '';
  const [failure, setFailure] = useState(() => {
    if (googleError === 'cancelled') return 'Google sign-in was cancelled.';
    if (googleError === 'not_configured') return 'Google sign-in is not configured on this server yet.';
    if (googleError) return 'Could not complete Google sign-in. Please try again.';
    return '';
  });
  const t = useT();
  const { register, handleSubmit, formState } = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { identifier: linkEmail, password: '' },
  });

  useEffect(() => {
    if ((googleParam === 'authenticated' || googleParam === 'registered') && status === 'anonymous') {
      retry();
    }
  }, [googleParam, status, retry]);

  useEffect(() => {
    if (status === 'authenticated') {
      if (googleParam === 'registered' && user?.roles.includes('STUDENT') && !next) {
        router.replace('/student/profile/edit?onboarding=google');
        return;
      }
      router.replace(safeNext(next, user!.roles));
    }
  }, [status, user, next, googleParam, router]);

  const submit = handleSubmit(async ({ identifier, password }) => {
    setFailure('');
    try {
      await login(identifier, password);
      if (googleLink === 'required') {
        await api('/identity/google/link', { method: 'POST' }).catch(() => {});
      }
    } catch (e) {
      setFailure(e instanceof Error ? e.message : t('auth.login.failed'));
    }
  });

  return (
    <AuthCard title={t('auth.login.title')} subtitle={t('auth.login.subtitle')}>
      <div className="space-y-4">
        {googleLink === 'required' && (
          <p role="status" className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-slate-800">
            {t('auth.google.linkPrompt')}
          </p>
        )}
        <GoogleSignInButton mode="login" next={next} />
        <div className="relative flex items-center py-1">
          <div className="grow border-t border-slate-200" />
          <span className="mx-3 shrink-0 text-xs font-semibold uppercase tracking-wide text-slate-500">
            {t('auth.google.orEmailLogin')}
          </span>
          <div className="grow border-t border-slate-200" />
        </div>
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
      </div>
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
