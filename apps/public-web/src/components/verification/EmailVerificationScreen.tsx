import React, { useState } from 'react';
import { VerificationStatusBadge } from './VerificationStatusBadge';

export interface EmailVerificationScreenProps {
  email: string;
  status: 'PENDING' | 'VERIFIED';
  cooldownSeconds?: number;
  allowChangeEmail?: boolean;
  onResend: (newEmail?: string) => Promise<void>;
}

export const EmailVerificationScreen: React.FC<EmailVerificationScreenProps> = ({
  email,
  status,
  cooldownSeconds = 60,
  allowChangeEmail = true,
  onResend,
}) => {
  const [editing, setEditing] = useState(false);
  const [nextEmail, setNextEmail] = useState(email);
  const [cooldown, setCooldown] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleResend = async () => {
    setError(null);
    setLoading(true);
    try {
      await onResend(editing ? nextEmail : undefined);
      setEditing(false);
      setCooldown(cooldownSeconds);
      const timer = setInterval(() => {
        setCooldown((prev) => {
          if (prev <= 1) {
            clearInterval(timer);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to resend verification email');
    } finally {
      setLoading(false);
    }
  };

  return (
    <section
      aria-labelledby="email-verify-heading"
      className="mx-auto max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-sm"
    >
      <div className="mb-4 flex items-center justify-between">
        <h1 id="email-verify-heading" className="text-xl font-bold text-slate-900">
          Verify your email
        </h1>
        <VerificationStatusBadge label="Email" status={status} />
      </div>

      <p className="mb-4 text-sm text-slate-600">
        {status === 'VERIFIED'
          ? 'Your email address is verified.'
          : `We sent a verification link to ${email}. Open the link in your inbox to continue.`}
      </p>

      {editing && (
        <div className="mb-4">
          <label htmlFor="change-email-input" className="mb-1 block text-xs font-medium text-slate-700">
            New email address
          </label>
          <input
            id="change-email-input"
            type="email"
            value={nextEmail}
            onChange={(e) => setNextEmail(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
      )}

      {error && (
        <p role="alert" className="mb-3 text-xs text-red-600">
          {error}
        </p>
      )}

      {status === 'PENDING' && (
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            disabled={loading || cooldown > 0}
            onClick={handleResend}
            className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
          >
            {cooldown > 0 ? `Resend in ${cooldown}s` : loading ? 'Sending...' : 'Resend verification email'}
          </button>

          {allowChangeEmail && (
            <button
              type="button"
              onClick={() => setEditing((v) => !v)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
            >
              {editing ? 'Cancel' : 'Change email'}
            </button>
          )}
        </div>
      )}
    </section>
  );
};
