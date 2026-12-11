import React, { useState } from 'react';
import { VerificationStatusBadge } from './VerificationStatusBadge';

export interface MobileVerificationScreenProps {
  mobileNumber: string;
  status: 'PENDING' | 'VERIFIED';
  cooldownSeconds?: number;
  allowChangeMobile?: boolean;
  onVerifyOtp: (otp: string) => Promise<void>;
  onResendOtp: (newMobile?: string) => Promise<void>;
}

export const MobileVerificationScreen: React.FC<MobileVerificationScreenProps> = ({
  mobileNumber,
  status,
  cooldownSeconds = 60,
  allowChangeMobile = true,
  onVerifyOtp,
  onResendOtp,
}) => {
  const [otp, setOtp] = useState('');
  const [editing, setEditing] = useState(false);
  const [nextMobile, setNextMobile] = useState(mobileNumber);
  const [cooldown, setCooldown] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const startCooldown = () => {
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
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^[0-9]{6}$/.test(otp)) {
      setError('Please enter the 6-digit verification code.');
      return;
    }
    setError(null);
    setLoading(true);
    try {
      await onVerifyOtp(otp);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'OTP verification failed');
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    setError(null);
    setLoading(true);
    try {
      await onResendOtp(editing ? nextMobile : undefined);
      setEditing(false);
      startCooldown();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to resend OTP');
    } finally {
      setLoading(false);
    }
  };

  return (
    <section
      aria-labelledby="mobile-verify-heading"
      className="mx-auto max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-sm"
    >
      <div className="mb-4 flex items-center justify-between">
        <h1 id="mobile-verify-heading" className="text-xl font-bold text-slate-900">
          Verify mobile number
        </h1>
        <VerificationStatusBadge label="Mobile" status={status} />
      </div>

      <p className="mb-4 text-sm text-slate-600">
        {status === 'VERIFIED'
          ? 'Your mobile number is verified.'
          : `Enter the 6-digit code sent to ${mobileNumber}.`}
      </p>

      {editing && (
        <div className="mb-4">
          <label htmlFor="change-mobile-input" className="mb-1 block text-xs font-medium text-slate-700">
            Mobile number (with country code)
          </label>
          <input
            id="change-mobile-input"
            type="tel"
            value={nextMobile}
            onChange={(e) => setNextMobile(e.target.value)}
            placeholder="+919876543210"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
      )}

      {status === 'PENDING' && (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="otp-input" className="mb-1 block text-xs font-medium text-slate-700">
              6-digit OTP
            </label>
            <input
              id="otp-input"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={otp}
              onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
              placeholder="000000"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-center text-lg tracking-widest"
            />
          </div>

          {error && (
            <p role="alert" className="text-xs text-red-600">
              {error}
            </p>
          )}

          <div className="flex flex-wrap gap-3">
            <button
              type="submit"
              disabled={loading}
              className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
            >
              {loading ? 'Verifying...' : 'Verify'}
            </button>

            <button
              type="button"
              disabled={loading || cooldown > 0}
              onClick={handleResend}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 disabled:opacity-50"
            >
              {cooldown > 0 ? `Resend OTP (${cooldown}s)` : 'Resend OTP'}
            </button>

            {allowChangeMobile && (
              <button
                type="button"
                onClick={() => setEditing((v) => !v)}
                className="text-sm font-medium text-blue-700 underline"
              >
                {editing ? 'Cancel' : 'Change number'}
              </button>
            )}
          </div>
        </form>
      )}
    </section>
  );
};
