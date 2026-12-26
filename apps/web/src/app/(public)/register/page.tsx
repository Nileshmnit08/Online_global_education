'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { GraduationCap, User, Users } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { AuthCard, FormError, GoogleSignInButton, PasswordField } from '@/components/auth';
import { Button, cx, Field } from '@/components/ui';
import { useT } from '@/i18n/client';
import { homeFor } from '@/lib/access';
import { useSession } from '@/lib/session';
import { registerSchema, splitName, type RegisterValues } from '@/lib/validation';

const ROLES = [
  { value: 'STUDENT', label: 'auth.register.student', icon: GraduationCap },
  { value: 'TUTOR', label: 'auth.register.tutor', icon: User },
  { value: 'PARENT', label: 'auth.register.parent', icon: Users },
] as const;

function RegisterForm() {
  const { register: createAccount, saveProfile, status, user } = useSession();
  const router = useRouter();
  const googleError = useSearchParams().get('google_error');
  const [failure, setFailure] = useState(() => {
    if (googleError === 'cancelled') return 'Google sign-in was cancelled.';
    if (googleError === 'not_configured') return 'Google sign-in is not configured on this server yet.';
    if (googleError) return 'Could not complete Google registration. Please try again.';
    return '';
  });
  const t = useT();
  const submitted = useRef(false);
  const { register, handleSubmit, watch, formState } = useForm<RegisterValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: { role: 'STUDENT', fullName: '', email: '', mobileNumber: '', password: '', confirmPassword: '', consent: false },
  });
  const role = watch('role');
  const errors = formState.errors;

  const submit = handleSubmit(async (v) => {
    setFailure('');
    submitted.current = true;
    try {
      const result = await createAccount({
        role: v.role,
        email: v.email,
        password: v.password,
        ...(v.mobileNumber && { mobileNumber: v.mobileNumber }),
      });
      // RegisterDto has no name field, so it is saved to the profile afterwards.
      await saveProfile(splitName(v.fullName)).catch(() => {});
      router.replace(homeFor(result.user.roles));
    } catch (e) {
      submitted.current = false;
      setFailure(e instanceof Error ? e.message : t('auth.register.failed'));
    }
  });

  // Someone already signed in has nothing to register. During submit, the handler navigates itself.
  useEffect(() => {
    if (status === 'authenticated' && !submitted.current) router.replace(homeFor(user!.roles));
  }, [status, user, router]);

  return (
    <AuthCard title={t('auth.register.title')} subtitle={t('auth.register.subtitle')}>
      <div className="space-y-4">
        <fieldset>
          <legend className="sr-only">{t('auth.register.roleLegend')}</legend>
          <div className="grid grid-cols-3 gap-2">
            {ROLES.map(({ value, label, icon: Icon }) => (
              <label key={value} className={cx('flex cursor-pointer flex-col items-center gap-1 rounded-lg border p-3 text-xs font-semibold has-focus-visible:outline-2', role === value ? 'border-blue-600 bg-blue-50 text-blue-700' : 'border-slate-300')}>
                <input type="radio" value={value} className="sr-only" {...register('role')} />
                <Icon className="size-5" aria-hidden />
                {t(label)}
              </label>
            ))}
          </div>
        </fieldset>
        <GoogleSignInButton mode="register" role={role} />
        <div className="relative flex items-center py-1">
          <div className="grow border-t border-slate-200" />
          <span className="mx-3 shrink-0 text-xs font-semibold uppercase tracking-wide text-slate-500">
            {t('auth.google.orEmailRegister')}
          </span>
          <div className="grow border-t border-slate-200" />
        </div>
        <form onSubmit={submit} noValidate className="space-y-4">
          <FormError message={failure} />
        <Field label={t('auth.register.fullName')} autoComplete="name" error={t.maybe(errors.fullName?.message)} {...register('fullName')} />
        <Field label={t('auth.register.email')} type="email" autoComplete="email" error={t.maybe(errors.email?.message)} {...register('email')} />
        <Field label={t('auth.register.mobile')} type="tel" autoComplete="tel" error={t.maybe(errors.mobileNumber?.message)} {...register('mobileNumber')} />
        <div className="grid gap-4 sm:grid-cols-2">
          <PasswordField label={t('auth.register.password')} autoComplete="new-password" error={t.maybe(errors.password?.message)} {...register('password')} />
          <PasswordField label={t('auth.register.confirmPassword')} autoComplete="new-password" error={t.maybe(errors.confirmPassword?.message)} {...register('confirmPassword')} />
        </div>
        <div>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-0.5 size-5" {...register('consent')} />
            <span>
              {t('auth.register.agreeBefore')} <Link href="/terms" target="_blank" className="font-semibold text-blue-700">{t('auth.register.terms')}</Link> {t('auth.register.and')}{' '}
              <Link href="/privacy" target="_blank" className="font-semibold text-blue-700">{t('auth.register.privacy')}</Link>
            </span>
          </label>
          {errors.consent && <p className="mt-1 text-xs text-red-600">{t.maybe(errors.consent.message)}</p>}
        </div>
        <Button type="submit" className="w-full" busy={formState.isSubmitting}>
          {t('auth.register.submit', { role: t(ROLES.find((r) => r.value === role)?.label ?? 'auth.register.student') })}
        </Button>
        <p className="text-center text-sm">
          {t('auth.register.haveAccount')} <Link href="/login" className="font-semibold text-blue-700">{t('auth.register.login')}</Link>
        </p>
      </form>
      </div>
    </AuthCard>
  );
}

export default function Register() {
  return (
    <Suspense>
      <RegisterForm />
    </Suspense>
  );
}
