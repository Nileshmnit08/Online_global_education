import React, { useState } from 'react';

type RecoveryStep = 'FORGOT' | 'VERIFY_EMAIL' | 'VERIFY_OTP' | 'RESET_PASSWORD' | 'SUCCESS';

export interface PasswordRecoveryFlowProps {
  initialToken?: string;
  cooldownSeconds?: number;
  onRequestForgot: (identifier: string) => Promise<void>;
  onVerifyOtp: (mobile: string, otp: string) => Promise<{ resetToken: string }>;
  onResetPassword: (token: string, newPassword: string, confirmPassword: string) => Promise<void>;
  onBackToLogin: () => void;
}

export const PasswordRecoveryFlow: React.FC<PasswordRecoveryFlowProps> = ({
  initialToken,
  cooldownSeconds = 60,
  onRequestForgot,
  onVerifyOtp,
  onResetPassword,
  onBackToLogin,
}) => {
  const [step, setStep] = useState<RecoveryStep>(initialToken ? 'RESET_PASSWORD' : 'FORGOT');
  const [identifier, setIdentifier] = useState('');
  const [otp, setOtp] = useState('');
  const [resetToken, setResetToken] = useState(initialToken ?? '');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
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

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await onRequestForgot(identifier.trim());
      startCooldown();
      setStep(identifier.includes('@') ? 'VERIFY_EMAIL' : 'VERIFY_OTP');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start recovery');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await onVerifyOtp(identifier.trim(), otp);
      setResetToken(res.resetToken);
      setStep('RESET_PASSWORD');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid or expired OTP');
    } finally {
      setLoading(false);
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 12) {
      setError('Password must be at least 12 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setError(null);
    setLoading(true);
    try {
      await onResetPassword(resetToken, newPassword, confirmPassword);
      setStep('SUCCESS');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reset password');
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="mx-auto max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
      {step === 'FORGOT' && (
        <form onSubmit={handleForgot} className="space-y-4">
          <h1 className="text-xl font-bold text-slate-900">Forgot Password</h1>
          <p className="text-sm text-slate-600">
            Enter your registered email address or mobile number to recover your account.
          </p>
          <input
            type="text"
            required
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            placeholder="Email or +919876543210"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white"
          >
            {loading ? 'Sending...' : 'Continue'}
          </button>
          <button type="button" onClick={onBackToLogin} className="w-full text-sm text-slate-600 underline">
            Back to login
          </button>
        </form>
      )}

      {step === 'VERIFY_EMAIL' && (
        <div className="space-y-4">
          <h1 className="text-xl font-bold text-slate-900">Check your email</h1>
          <p className="text-sm text-slate-600">
            If an eligible verified account exists, we sent a password reset link.
          </p>
          <button
            type="button"
            disabled={cooldown > 0 || loading}
            onClick={async () => {
              await onRequestForgot(identifier.trim());
              startCooldown();
            }}
            className="w-full rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium"
          >
            {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend reset email'}
          </button>
        </div>
      )}

      {step === 'VERIFY_OTP' && (
        <form onSubmit={handleVerifyOtp} className="space-y-4">
          <h1 className="text-xl font-bold text-slate-900">Verify recovery OTP</h1>
          <input
            inputMode="numeric"
            maxLength={6}
            value={otp}
            onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
            placeholder="6-digit OTP"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-center text-lg tracking-widest"
          />
          {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
          <button type="submit" disabled={loading} className="w-full rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white">
            {loading ? 'Verifying...' : 'Verify OTP'}
          </button>
          <button
            type="button"
            disabled={cooldown > 0}
            onClick={async () => {
              await onRequestForgot(identifier.trim());
              startCooldown();
            }}
            className="w-full rounded-lg border border-slate-300 px-4 py-2 text-sm"
          >
            {cooldown > 0 ? `Resend OTP (${cooldown}s)` : 'Resend OTP'}
          </button>
        </form>
      )}

      {step === 'RESET_PASSWORD' && (
        <form onSubmit={handleReset} className="space-y-4">
          <h1 className="text-xl font-bold text-slate-900">Set new password</h1>
          <p className="text-xs text-slate-600">
            Use at least 12 characters. Passphrases are encouraged; avoid common passwords.
          </p>
          <input
            type={showPassword ? 'text' : 'password'}
            required
            minLength={12}
            maxLength={128}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="New password (min 12 chars)"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            type={showPassword ? 'text' : 'password'}
            required
            minLength={12}
            maxLength={128}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="Confirm new password"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <label className="flex items-center gap-2 text-xs text-slate-700">
            <input type="checkbox" checked={showPassword} onChange={() => setShowPassword((v) => !v)} />
            Show password
          </label>
          {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
          <button type="submit" disabled={loading} className="w-full rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white">
            {loading ? 'Updating...' : 'Update Password'}
          </button>
        </form>
      )}

      {step === 'SUCCESS' && (
        <div className="space-y-4 text-center">
          <h1 className="text-xl font-bold text-emerald-700">Password updated successfully</h1>
          <p className="text-sm text-slate-600">
            All previous sessions have been signed out for your security.
          </p>
          <button type="button" onClick={onBackToLogin} className="w-full rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white">
            Return to login
          </button>
        </div>
      )}
    </section>
  );
};
