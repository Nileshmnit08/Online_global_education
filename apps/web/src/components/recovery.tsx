'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { PasswordRecoveryFlow } from '../../../public-web/src/components/recovery/PasswordRecoveryFlow';
import { api } from '@/lib/api';

const post = <T,>(path: string, body: unknown) => api<T>(path, { method: 'POST', body: JSON.stringify(body) });

export function Recovery() {
  const router = useRouter();
  const token = useSearchParams().get('token') ?? undefined;
  return (
    <div className="mx-auto max-w-md px-4 py-10">
      <PasswordRecoveryFlow
        initialToken={token}
        onRequestForgot={async (identifier) => {
          if (identifier.includes('@')) await post('/identity/password/forgot', { identifier });
          else await post('/identity/password/recovery/otp/send', { mobileNumber: identifier });
        }}
        onVerifyOtp={(mobileNumber, otp) => post<{ resetToken: string }>('/identity/password/recovery/otp/verify', { mobileNumber, otp })}
        onResetPassword={async (resetToken, newPassword, confirmPassword) => {
          await post('/identity/password/reset', { token: resetToken, newPassword, confirmPassword });
        }}
        onBackToLogin={() => router.push('/login')}
      />
    </div>
  );
}
