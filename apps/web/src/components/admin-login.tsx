'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useT } from '@/i18n/client';
import { canAccess, safeNext } from '@/lib/access';
import { useSession } from '@/lib/session';
import { loginSchema, type LoginValues } from '@/lib/validation';
import { AuthCard, FormError, PasswordField } from './auth';
import { Button, Field } from './ui';

export const NOT_ADMIN = 'This account does not have administrator access.';

/** The same sign-in as everyone else's; this page only refuses to keep a session without an admin role. */
export function AdminLoginForm() {
  const { login, logout, status, user } = useSession();
  const router = useRouter();
  const next = useSearchParams().get('next');
  const [failure, setFailure] = useState('');
  const signingIn = useRef(false);
  const t = useT();
  const { register, handleSubmit, formState } = useForm<LoginValues>({ resolver: zodResolver(loginSchema) });
  const isAdmin = status === 'authenticated' && canAccess('admin', user!.roles);

  useEffect(() => {
    if (isAdmin) router.replace(next?.startsWith('/admin/') ? safeNext(next, user!.roles) : '/admin/dashboard');
  }, [isAdmin, user, next, router]);

  const submit = handleSubmit(async ({ identifier, password }) => {
    setFailure('');
    signingIn.current = true;
    try {
      const result = await login(identifier, password);
      if (!canAccess('admin', result.user.roles)) {
        await logout();
        setFailure(NOT_ADMIN);
      }
    } catch (e) {
      setFailure(e instanceof Error ? e.message : 'Unable to log in');
    } finally {
      signingIn.current = false;
    }
  });

  return (
    <AuthCard title="Administrator sign in" subtitle="For platform administrators only">
      <form onSubmit={submit} noValidate className="space-y-4">
        <FormError message={failure} />
        {status === 'authenticated' && !isAdmin && !signingIn.current && !failure && (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">You are signed in without administrator access. Signing in here replaces that session.</p>
        )}
        {/* The admin portal is not translated yet (Phase 4); the shared validation messages are. */}
        <Field label="Email" type="email" autoComplete="username" error={t.maybe(formState.errors.identifier?.message)} {...register('identifier')} />
        <PasswordField label="Password" autoComplete="current-password" error={t.maybe(formState.errors.password?.message)} {...register('password')} />
        <Button type="submit" className="w-full" busy={formState.isSubmitting}>Sign in</Button>
      </form>
    </AuthCard>
  );
}
