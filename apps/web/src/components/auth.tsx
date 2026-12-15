'use client';

import { Eye, EyeOff } from 'lucide-react';
import { forwardRef, useState, type ComponentProps, type ReactNode } from 'react';
import { useT } from '@/i18n/client';
import { Brand, Field } from './ui';

export function AuthCard({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-md px-4 py-10">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-3 flex justify-center"><Brand /></div>
        <h1 className="text-center text-2xl font-bold">{title}</h1>
        <p className="mb-5 text-center text-sm text-slate-600">{subtitle}</p>
        {children}
      </div>
    </div>
  );
}

export const PasswordField = forwardRef<HTMLInputElement, Omit<ComponentProps<typeof Field>, 'trailing' | 'type'>>(
  function PasswordField(props, ref) {
    const [show, setShow] = useState(false);
    const t = useT();
    // English writes "Show password"; languages such as German keep the noun's capital.
    const field = t.locale === 'en' ? props.label.toLowerCase() : props.label;
    return (
      <Field
        ref={ref}
        {...props}
        type={show ? 'text' : 'password'}
        trailing={
          <button type="button" aria-label={t(show ? 'auth.hide' : 'auth.show', { field })} aria-pressed={show} onClick={() => setShow((s) => !s)} className="flex size-11 items-center justify-center text-slate-500">
            {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
          </button>
        }
      />
    );
  },
);

export const FormError = ({ message }: { message?: string }) =>
  message ? <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{message}</p> : null;
