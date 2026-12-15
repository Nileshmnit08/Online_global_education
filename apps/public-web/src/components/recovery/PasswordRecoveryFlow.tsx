import React, { useEffect, useState } from 'react';

type RecoveryStep = 'FORGOT' | 'VERIFY_EMAIL' | 'VERIFY_OTP' | 'VALIDATING_TOKEN' | 'INVALID_TOKEN' | 'RESET_PASSWORD' | 'SUCCESS';

/** Every visible text, so an app can show the flow in its visitor's language. English by default. */
export const RECOVERY_TEXT = {
  forgotTitle: 'Forgot Your Password?',
  forgotText: 'Enter your registered email address and we will help you recover access to your account.',
  identifierLabel: 'Registered email address',
  identifierPlaceholder: 'you@example.com',
  sending: 'Sending...',
  continue: 'Send Reset Link',
  back: 'Back to login',
  checkEmail: 'Check your email',
  checkEmailText: 'If an account matches the provided email address, password recovery instructions will be sent. Please check your inbox and spam folder.',
  resendIn: (seconds: number) => `Resend in ${seconds}s`,
  resendEmail: 'Resend reset email',
  otpTitle: 'Verify recovery OTP',
  otpPlaceholder: '6-digit OTP',
  verifying: 'Verifying...',
  verifyOtp: 'Verify OTP',
  resendOtpIn: (seconds: number) => `Resend OTP (${seconds}s)`,
  resendOtp: 'Resend OTP',
  validatingToken: 'Verifying your reset link...',
  invalidTokenTitle: 'Reset link invalid or expired',
  invalidTokenText: 'This password reset link is invalid, expired, or has already been used. Please request a new reset link.',
  requestNewLink: 'Request a new reset link',
  resetTitle: 'Set new password',
  resetHint: 'Use at least 12 characters. Passphrases are encouraged; avoid common passwords.',
  newPassword: 'New password (min 12 chars)',
  confirmPassword: 'Confirm new password',
  showPassword: 'Show password',
  updating: 'Updating...',
  update: 'Submit New Password',
  tooShort: 'Password must be at least 12 characters long.',
  mismatch: 'Passwords do not match.',
  successTitle: 'Password updated successfully',
  successText: 'All previous sessions have been signed out for your security.',
  returnToLogin: 'Return to login',
  startFailed: 'Unable to start recovery. Please try again later.',
  otpFailed: 'Invalid or expired OTP',
  resetFailed: 'Unable to reset password',
};
export type RecoveryText = typeof RECOVERY_TEXT;

export interface PasswordRecoveryFlowProps {
  initialToken?: string;
  cooldownSeconds?: number;
  onRequestForgot: (identifier: string) => Promise<void>;
  onVerifyOtp: (mobile: string, otp: string) => Promise<{ resetToken: string }>;
  onValidateToken?: (token: string) => Promise<{ valid: boolean }>;
  onResetPassword: (token: string, newPassword: string, confirmPassword: string) => Promise<void>;
  onBackToLogin: () => void;
  text?: Partial<RecoveryText>;
}

export const PasswordRecoveryFlow: React.FC<PasswordRecoveryFlowProps> = ({
  initialToken,
  cooldownSeconds = 60,
  onRequestForgot,
  onVerifyOtp,
  onValidateToken,
  onResetPassword,
  onBackToLogin,
  text,
}) => {
  const tx = { ...RECOVERY_TEXT, ...text };
  const [step, setStep] = useState<RecoveryStep>(
    initialToken ? (onValidateToken ? 'VALIDATING_TOKEN' : 'RESET_PASSWORD') : 'FORGOT',
  );
  const [identifier, setIdentifier] = useState('');
  const [otp, setOtp] = useState('');
  const [resetToken, setResetToken] = useState(initialToken ?? '');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!initialToken || !onValidateToken) return;
    let cancelled = false;
    setStep('VALIDATING_TOKEN');
    onValidateToken(initialToken)
      .then((res) => {
        if (cancelled) return;
        setStep(res.valid ? 'RESET_PASSWORD' : 'INVALID_TOKEN');
      })
      .catch(() => {
        if (!cancelled) setStep('INVALID_TOKEN');
      });
    return () => {
      cancelled = true;
    };
  }, [initialToken, onValidateToken]);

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
    if (loading) return;
    setError(null);
    setLoading(true);
    try {
      await onRequestForgot(identifier.trim());
      startCooldown();
      setStep(identifier.includes('@') ? 'VERIFY_EMAIL' : 'VERIFY_OTP');
    } catch (err) {
      setError(err instanceof Error ? err.message : tx.startFailed);
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setError(null);
    setLoading(true);
    try {
      const res = await onVerifyOtp(identifier.trim(), otp);
      setResetToken(res.resetToken);
      setStep('RESET_PASSWORD');
    } catch (err) {
      setError(err instanceof Error ? err.message : tx.otpFailed);
    } finally {
      setLoading(false);
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    if (newPassword.length < 12) {
      setError(tx.tooShort);
      return;
    }
    if (newPassword !== confirmPassword) {
      setError(tx.mismatch);
      return;
    }
    setError(null);
    setLoading(true);
    try {
      await onResetPassword(resetToken, newPassword, confirmPassword);
      setResetToken('');
      setNewPassword('');
      setConfirmPassword('');
      setStep('SUCCESS');
    } catch (err) {
      setError(err instanceof Error ? err.message : tx.resetFailed);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
      {step === 'FORGOT' && (
        <form onSubmit={handleForgot} className="space-y-4">
          <h1 className="text-xl font-bold text-slate-900">{tx.forgotTitle}</h1>
          <p className="text-sm text-slate-600">{tx.forgotText}</p>
          <div>
            <label htmlFor="recovery-identifier" className="block text-sm font-medium text-slate-700">
              {tx.identifierLabel}
            </label>
            <input
              id="recovery-identifier"
              type="text"
              required
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder={tx.identifierPlaceholder}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
          >
            {loading ? tx.sending : tx.continue}
          </button>
          <button
            type="button"
            onClick={onBackToLogin}
            className="w-full text-center text-xs font-medium text-slate-600 hover:underline"
          >
            {tx.back}
          </button>
        </form>
      )}

      {step === 'VERIFY_EMAIL' && (
        <div className="space-y-4">
          <h1 className="text-xl font-bold text-slate-900">{tx.checkEmail}</h1>
          <p className="text-sm text-slate-600">{tx.checkEmailText}</p>
          <button
            type="button"
            disabled={cooldown > 0 || loading}
            onClick={async () => {
              setLoading(true);
              try {
                await onRequestForgot(identifier.trim());
                startCooldown();
              } finally {
                setLoading(false);
              }
            }}
            className="w-full rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium disabled:opacity-60"
          >
            {cooldown > 0 ? tx.resendIn(cooldown) : tx.resendEmail}
          </button>
          <button
            type="button"
            onClick={onBackToLogin}
            className="w-full text-center text-xs font-medium text-slate-600 hover:underline"
          >
            {tx.back}
          </button>
        </div>
      )}

      {step === 'VERIFY_OTP' && (
        <form onSubmit={handleVerifyOtp} className="space-y-4">
          <h1 className="text-xl font-bold text-slate-900">{tx.otpTitle}</h1>
          <input
            inputMode="numeric"
            maxLength={6}
            value={otp}
            onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
            placeholder={tx.otpPlaceholder}
            aria-label={tx.otpPlaceholder}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-center text-lg tracking-widest"
          />
          {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
          <button type="submit" disabled={loading} className="w-full rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">
            {loading ? tx.verifying : tx.verifyOtp}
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
            {cooldown > 0 ? tx.resendOtpIn(cooldown) : tx.resendOtp}
          </button>
        </form>
      )}

      {step === 'VALIDATING_TOKEN' && (
        <div className="space-y-3 py-4 text-center">
          <p className="text-sm font-medium text-slate-700">{tx.validatingToken}</p>
        </div>
      )}

      {step === 'INVALID_TOKEN' && (
        <div className="space-y-4">
          <h1 className="text-xl font-bold text-red-700">{tx.invalidTokenTitle}</h1>
          <p role="alert" className="text-sm text-slate-600">{tx.invalidTokenText}</p>
          <button
            type="button"
            onClick={() => {
              setResetToken('');
              setError(null);
              setStep('FORGOT');
            }}
            className="w-full rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800"
          >
            {tx.requestNewLink}
          </button>
          <button
            type="button"
            onClick={onBackToLogin}
            className="w-full text-center text-xs font-medium text-slate-600 hover:underline"
          >
            {tx.back}
          </button>
        </div>
      )}

      {step === 'RESET_PASSWORD' && (
        <form onSubmit={handleReset} className="space-y-4">
          <h1 className="text-xl font-bold text-slate-900">{tx.resetTitle}</h1>
          <p className="text-xs text-slate-600">{tx.resetHint}</p>
          <input
            type={showPassword ? 'text' : 'password'}
            required
            minLength={12}
            maxLength={128}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder={tx.newPassword}
            aria-label={tx.newPassword}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            type={showPassword ? 'text' : 'password'}
            required
            minLength={12}
            maxLength={128}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder={tx.confirmPassword}
            aria-label={tx.confirmPassword}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <label className="flex items-center gap-2 text-xs text-slate-700">
            <input type="checkbox" checked={showPassword} onChange={() => setShowPassword((v) => !v)} />
            {tx.showPassword}
          </label>
          {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
          <button type="submit" disabled={loading} className="w-full rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">
            {loading ? tx.updating : tx.update}
          </button>
        </form>
      )}

      {step === 'SUCCESS' && (
        <div className="space-y-4 text-center">
          <h1 className="text-xl font-bold text-emerald-700">{tx.successTitle}</h1>
          <p className="text-sm text-slate-600">{tx.successText}</p>
          <button type="button" onClick={onBackToLogin} className="w-full rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white">
            {tx.returnToLogin}
          </button>
        </div>
      )}
    </div>
  );
};
