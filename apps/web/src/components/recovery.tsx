'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { PasswordRecoveryFlow, type RecoveryText } from '../../../public-web/src/components/recovery/PasswordRecoveryFlow';
import { useT } from '@/i18n/client';
import { api } from '@/lib/api';

const post = <T,>(path: string, body: unknown) => api<T>(path, { method: 'POST', body: JSON.stringify(body) });

export function Recovery() {
  const router = useRouter();
  const token = useSearchParams().get('token') ?? undefined;
  const t = useT();
  const r = (key: Exclude<keyof RecoveryText, 'resendIn' | 'resendOtpIn'>) => t(`auth.recovery.${key}`);
  const text: RecoveryText = {
    forgotTitle: r('forgotTitle'), forgotText: r('forgotText'), identifierLabel: r('identifierLabel'), identifierPlaceholder: r('identifierPlaceholder'),
    sending: r('sending'), continue: r('continue'), back: r('back'), checkEmail: r('checkEmail'), checkEmailText: r('checkEmailText'),
    resendIn: (seconds) => t('auth.recovery.resendIn', { seconds }), resendEmail: r('resendEmail'), otpTitle: r('otpTitle'),
    otpPlaceholder: r('otpPlaceholder'), verifying: r('verifying'), verifyOtp: r('verifyOtp'),
    resendOtpIn: (seconds) => t('auth.recovery.resendOtpIn', { seconds }), resendOtp: r('resendOtp'),
    validatingToken: r('validatingToken'), invalidTokenTitle: r('invalidTokenTitle'), invalidTokenText: r('invalidTokenText'),
    requestNewLink: r('requestNewLink'), resetTitle: r('resetTitle'),
    resetHint: r('resetHint'), newPassword: r('newPassword'), confirmPassword: r('confirmPassword'), showPassword: r('showPassword'),
    updating: r('updating'), update: r('update'), tooShort: r('tooShort'), mismatch: r('mismatch'), successTitle: r('successTitle'),
    successText: r('successText'), returnToLogin: r('returnToLogin'), startFailed: r('startFailed'), otpFailed: r('otpFailed'), resetFailed: r('resetFailed'),
  };
  return (
    <div className="mx-auto max-w-md px-4 py-10">
      <PasswordRecoveryFlow
        text={text}
        initialToken={token}
        onRequestForgot={async (identifier) => {
          if (identifier.includes('@')) await post('/identity/password/forgot', { identifier, language: t.locale });
          else await post('/identity/password/recovery/otp/send', { mobileNumber: identifier });
        }}
        onVerifyOtp={(mobileNumber, otp) => post<{ resetToken: string }>('/identity/password/recovery/otp/verify', { mobileNumber, otp })}
        onValidateToken={(resetToken) => post<{ valid: boolean }>('/identity/password/reset/validate', { token: resetToken })}
        onResetPassword={async (resetToken, newPassword, confirmPassword) => {
          await post('/identity/password/reset', { token: resetToken, newPassword, confirmPassword });
        }}
        onBackToLogin={() => router.push('/login')}
      />
    </div>
  );
}
