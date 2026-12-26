'use client';

import { Eye, EyeOff, Loader2 } from 'lucide-react';
import { forwardRef, useState, type ComponentProps, type ReactNode } from 'react';
import { useT } from '@/i18n/client';
import { Brand, cx, Field } from './ui';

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

export function GoogleSignInButton({
  mode,
  role,
  next,
  disabled,
}: {
  mode: 'login' | 'register';
  role?: string;
  next?: string | null;
  disabled?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const t = useT();

  const handleClick = () => {
    if (busy || disabled) return;
    setBusy(true);
    const params = new URLSearchParams({ mode });
    if (role) params.set('role', role);
    if (next) params.set('next', next);
    window.location.assign(`/api/v1/identity/google/start?${params.toString()}`);
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={busy || disabled}
      className={cx(
        'flex min-h-11 w-full items-center justify-center gap-3 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 shadow-xs transition hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-blue-600 disabled:opacity-60',
      )}
    >
      {busy ? (
        <Loader2 className="size-4 animate-spin text-slate-600" aria-hidden />
      ) : (
        <svg className="size-5 shrink-0" viewBox="0 0 24 24" aria-hidden focusable="false">
          <path
            fill="#4285F4"
            d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
          />
          <path
            fill="#34A853"
            d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
          />
          <path
            fill="#FBBC05"
            d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
          />
          <path
            fill="#EA4335"
            d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
          />
        </svg>
      )}
      <span>{t('auth.google.continue')}</span>
    </button>
  );
}
