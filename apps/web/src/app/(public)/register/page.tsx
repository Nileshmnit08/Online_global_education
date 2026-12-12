'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { GraduationCap, User, Users } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { AuthCard, FormError, PasswordField } from '@/components/auth';
import { Button, cx, Field } from '@/components/ui';
import { homeFor } from '@/lib/access';
import { useSession } from '@/lib/session';
import { registerSchema, splitName, type RegisterValues } from '@/lib/validation';

const ROLES = [
  { value: 'STUDENT', label: 'Student', icon: GraduationCap },
  { value: 'TUTOR', label: 'Tutor', icon: User },
  { value: 'PARENT', label: 'Parent', icon: Users },
] as const;

export default function Register() {
  const { register: createAccount, saveProfile, status, user } = useSession();
  const router = useRouter();
  const [failure, setFailure] = useState('');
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
      setFailure(e instanceof Error ? e.message : 'Unable to register');
    }
  });

  // Someone already signed in has nothing to register. During submit, the handler navigates itself.
  useEffect(() => {
    if (status === 'authenticated' && !submitted.current) router.replace(homeFor(user!.roles));
  }, [status, user, router]);

  return (
    <AuthCard title="Create Your Account" subtitle="Join the learning community">
      <form onSubmit={submit} noValidate className="space-y-4">
        <FormError message={failure} />
        <fieldset>
          <legend className="sr-only">I am registering as a</legend>
          <div className="grid grid-cols-3 gap-2">
            {ROLES.map(({ value, label, icon: Icon }) => (
              <label key={value} className={cx('flex cursor-pointer flex-col items-center gap-1 rounded-lg border p-3 text-xs font-semibold has-focus-visible:outline-2', role === value ? 'border-blue-600 bg-blue-50 text-blue-700' : 'border-slate-300')}>
                <input type="radio" value={value} className="sr-only" {...register('role')} />
                <Icon className="size-5" aria-hidden />
                {label}
              </label>
            ))}
          </div>
        </fieldset>
        <Field label="Full Name" autoComplete="name" error={errors.fullName?.message} {...register('fullName')} />
        <Field label="Email" type="email" autoComplete="email" error={errors.email?.message} {...register('email')} />
        <Field label="Mobile Number (optional)" type="tel" autoComplete="tel" error={errors.mobileNumber?.message} {...register('mobileNumber')} />
        <div className="grid gap-4 sm:grid-cols-2">
          <PasswordField label="Password" autoComplete="new-password" error={errors.password?.message} {...register('password')} />
          <PasswordField label="Confirm Password" autoComplete="new-password" error={errors.confirmPassword?.message} {...register('confirmPassword')} />
        </div>
        <div>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-0.5 size-5" {...register('consent')} />
            <span>
              I agree to the <Link href="/terms" target="_blank" className="font-semibold text-blue-700">Terms of Service</Link> and{' '}
              <Link href="/privacy" target="_blank" className="font-semibold text-blue-700">Privacy Policy</Link>
            </span>
          </label>
          {errors.consent && <p className="mt-1 text-xs text-red-600">{errors.consent.message}</p>}
        </div>
        <Button type="submit" className="w-full" busy={formState.isSubmitting}>
          Register as {ROLES.find((r) => r.value === role)?.label}
        </Button>
        <p className="text-center text-sm">
          Already registered? <Link href="/login" className="font-semibold text-blue-700">Log In</Link>
        </p>
      </form>
    </AuthCard>
  );
}
