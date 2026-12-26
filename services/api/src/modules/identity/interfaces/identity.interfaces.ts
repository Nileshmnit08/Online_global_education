export const PERMITTED_SELF_REGISTER_ROLES = ['STUDENT', 'PARENT', 'TUTOR'] as const;
export type PermittedSelfRegisterRole = (typeof PERMITTED_SELF_REGISTER_ROLES)[number];

export interface AuthenticatedUser {
  userId: string;
  sessionId: string;
  roles: string[];
  email: string | null;
  mobileNumber: string | null;
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  expiresInSeconds: number;
}

export interface UserWithRoles {
  id: string;
  email: string | null;
  normalizedEmail: string | null;
  mobileNumber: string | null;
  normalizedMobile: string | null;
  passwordHash: string | null;
  accountStatus: string;
  emailVerifiedAt: Date | null;
  mobileVerifiedAt: Date | null;
  securityVersion: number;
  createdAt: Date;
  updatedAt: Date;
  roles: string[];
}

export interface SessionRecord {
  id: string;
  userId: string;
  refreshTokenHash: string;
  deviceId: string | null;
  ipAddress: string | null;
  expiresAt: Date;
  revokedAt: Date | null;
  createdAt: Date;
}

export interface CreateUserInput {
  email: string | null;
  normalizedEmail: string | null;
  mobileNumber: string | null;
  normalizedMobile: string | null;
  passwordHash: string;
  roleCodes: string[];
}

export interface AuthenticationProviderRecord {
  id: string;
  userId: string;
  providerCode: string;
  providerSubject: string;
  providerEmail: string | null;
  emailVerified: boolean;
  linkedAt: Date;
}

export interface CreateGoogleUserInput {
  email: string;
  normalizedEmail: string;
  providerCode: 'GOOGLE';
  providerSubject: string;
  emailVerified: boolean;
  roleCodes: string[];
  firstName: string;
  lastName: string | null;
  displayName: string | null;
}

export interface AuthEventInput {
  userId: string | null;
  eventType: string;
  ipAddress: string | null;
  deviceInformation: Record<string, unknown>;
}

export interface RotateRefreshInput {
  sessionId: string;
  userId: string;
  presentedRefreshTokenHash: string;
  newRefreshTokenHash: string;
  newExpiresAt: Date;
  now: Date;
  event: AuthEventInput;
}

/** What authenticating one request needs: the session and the user it names, read together. */
export interface AuthContextRecord {
  session: Pick<SessionRecord, 'id' | 'revokedAt' | 'expiresAt'> | null;
  user: Pick<UserWithRoles, 'id' | 'email' | 'mobileNumber' | 'accountStatus' | 'securityVersion' | 'roles'> | null;
}

export const IDENTITY_REPOSITORY = Symbol('IDENTITY_REPOSITORY');

export interface IIdentityRepository {
  findUserByNormalizedEmail(normalizedEmail: string): Promise<UserWithRoles | null>;
  findUserByNormalizedMobile(normalizedMobile: string): Promise<UserWithRoles | null>;
  findUserById(userId: string): Promise<UserWithRoles | null>;
  createUserWithRoles(input: CreateUserInput): Promise<UserWithRoles>;
  createSession(input: {
    userId: string;
    refreshTokenHash: string;
    deviceId: string | null;
    ipAddress: string | null;
    expiresAt: Date;
  }): Promise<SessionRecord>;
  findSessionById(sessionId: string): Promise<SessionRecord | null>;
  /** The session and the user (with live roles) in one database round trip; runs on every authenticated request. */
  findAuthContext(sessionId: string, userId: string): Promise<AuthContextRecord>;
  rotateSessionToken(sessionId: string, newRefreshTokenHash: string, newExpiresAt: Date): Promise<void>;
  /**
   * Rotates a live session whose stored token is the presented one, for an active user, and records the event:
   * all in one round trip. Returns the user, or null when nothing was rotated (the caller then finds out why).
   */
  rotateRefreshSession(input: RotateRefreshInput): Promise<UserWithRoles | null>;
  revokeSession(sessionId: string): Promise<void>;
  /** Revokes the session and records the audit event in ONE atomic statement (one database round trip). */
  revokeSessionAndRecordEvent(sessionId: string, event: AuthEventInput): Promise<void>;
  revokeAllUserSessions(userId: string): Promise<void>;
  recordAuthEvent(event: AuthEventInput): Promise<void>;
  findProviderLink(
    providerCode: string,
    providerSubject: string,
  ): Promise<{ link: AuthenticationProviderRecord; user: UserWithRoles } | null>;
  findUserProviderLink(
    userId: string,
    providerCode: string,
  ): Promise<AuthenticationProviderRecord | null>;
  linkProviderAccount(input: {
    userId: string;
    providerCode: string;
    providerSubject: string;
    providerEmail: string | null;
    emailVerified: boolean;
  }): Promise<AuthenticationProviderRecord>;
  createGoogleUserWithProvider(input: CreateGoogleUserInput): Promise<UserWithRoles>;
}
