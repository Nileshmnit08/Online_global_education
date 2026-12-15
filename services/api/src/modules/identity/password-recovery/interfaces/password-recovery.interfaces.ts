export type RecoveryMethod = 'EMAIL' | 'MOBILE';

export interface PasswordResetRequestRecord {
  id: string;
  userId: string;
  recoveryMethod: RecoveryMethod;
  destination: string;
  tokenHash: string;
  expiresAt: Date;
  attempts: number;
  maxAttempts: number;
  consumedAt: Date | null;
  revokedAt: Date | null;
  createdAt: Date;
}

export interface PasswordSecurityEventRecord {
  id: string;
  userId: string;
  eventType: string;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: Date;
}

export const PASSWORD_RECOVERY_REPOSITORY = Symbol('PASSWORD_RECOVERY_REPOSITORY');

export interface IPasswordRecoveryRepository {
  revokeActiveRequests(userId: string, method: RecoveryMethod): Promise<void>;
  findLatestRequest(userId: string, method: RecoveryMethod): Promise<PasswordResetRequestRecord | null>;
  createResetRequest(input: {
    userId: string;
    recoveryMethod: RecoveryMethod;
    destination: string;
    tokenHash: string;
    expiresAt: Date;
    maxAttempts: number;
  }): Promise<PasswordResetRequestRecord>;
  findActiveByTokenHash(tokenHash: string): Promise<PasswordResetRequestRecord | null>;
  incrementAttempts(requestId: string): Promise<PasswordResetRequestRecord>;
  consumeAndUpdatePassword(input: {
    requestId: string;
    userId: string;
    newPasswordHash: string;
    /** Set when an invitation is accepted: the account becomes ACTIVE with a verified email. */
    activate?: boolean;
  }): Promise<void>;
  /** Sets a new password and signs out every session except the one that asked. */
  changePassword(input: { userId: string; newPasswordHash: string; keepSessionId: string }): Promise<void>;
  recordSecurityEvent(input: {
    userId: string;
    eventType: string;
    ipAddress: string | null;
    userAgent: string | null;
  }): Promise<void>;
  listSecurityEvents(userId: string, limit?: number): Promise<PasswordSecurityEventRecord[]>;
}
