'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { AuthCard, FormError, PasswordField } from '@/components/auth';
import { Button, Field } from '@/components/ui';
import { safeNext } from '@/lib/access';
import { useSession } from '@/lib/session';
import { loginSchema, type LoginValues } from '@/lib/validation';

function LoginForm() {
  const { login, status, user } = useSession();
  const router = useRouter();
  const next = useSearchParams().get('next');
  const [failure, setFailure] = useState('');
  const { register, handleSubmit, formState } = useForm<LoginValues>({ resolver: zodResolver(loginSchema) });

  useEffect(() => {
    if (status === 'authenticated') router.replace(safeNext(next, user!.roles));
  }, [status, user, next, router]);

  const submit = handleSubmit(async ({ identifier, password }) => {
    setFailure('');
    try {
      await login(identifier, password);
    } catch (e) {
      setFailure(e instanceof Error ? e.message : 'Unable to log in');
    }
  });

  return (
    <AuthCard title="Welcome Back" subtitle="Log in to your account">
      <form onSubmit={submit} noValidate className="space-y-4">
        <FormError message={failure} />
        <Field label="Email or Mobile" autoComplete="username" error={formState.errors.identifier?.message} {...register('identifier')} />
        <PasswordField label="Password" autoComplete="current-password" error={formState.errors.password?.message} {...register('password')} />
        <div className="text-right">
          <Link href="/forgot-password" className="text-sm font-semibold text-blue-700 hover:underline">Forgot password?</Link>
        </div>
        <Button type="submit" className="w-full" busy={formState.isSubmitting}>Log In</Button>
        <p className="text-center text-sm">
          Don’t have an account? <Link href="/register" className="font-semibold text-blue-700">Register</Link>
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
