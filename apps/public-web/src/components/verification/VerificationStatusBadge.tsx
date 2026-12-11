import React from 'react';

export interface VerificationStatusBadgeProps {
  label: string;
  status: 'PENDING' | 'VERIFIED';
}

export const VerificationStatusBadge: React.FC<VerificationStatusBadgeProps> = ({
  label,
  status,
}) => {
  const isVerified = status === 'VERIFIED';
  return (
    <span
      role="status"
      aria-label={`${label}: ${isVerified ? 'Verified' : 'Verification Pending'}`}
      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
        isVerified
          ? 'bg-emerald-100 text-emerald-800'
          : 'bg-amber-100 text-amber-800'
      }`}
    >
      <span aria-hidden="true">{isVerified ? '✓' : '•'}</span>
      {label}: {isVerified ? 'Verified' : 'Verification Pending'}
    </span>
  );
};
