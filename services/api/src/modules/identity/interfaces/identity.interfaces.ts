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

export interface AuthEventInput {
  userId: string | null;
  eventType: string;
  ipAddress: string | null;
  deviceInformation: Record<string, unknown>;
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
  rotateSessionToken(sessionId: string, newRefreshTokenHash: string, newExpiresAt: Date): Promise<void>;
  revokeSession(sessionId: string): Promise<void>;
  revokeAllUserSessions(userId: string): Promise<void>;
  recordAuthEvent(event: AuthEventInput): Promise<void>;
}
