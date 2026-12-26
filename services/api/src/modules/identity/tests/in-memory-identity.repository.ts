import { randomUUID } from 'crypto';
import {
  AuthContextRecord,
  AuthEventInput,
  AuthenticationProviderRecord,
  CreateGoogleUserInput,
  CreateUserInput,
  IIdentityRepository,
  RotateRefreshInput,
  SessionRecord,
  UserWithRoles,
} from '../interfaces/identity.interfaces';

export class InMemoryIdentityRepository implements IIdentityRepository {
  public users: UserWithRoles[] = [];
  public sessions: SessionRecord[] = [];
  public events: AuthEventInput[] = [];
  public providerLinks: AuthenticationProviderRecord[] = [];

  async findUserByNormalizedEmail(normalizedEmail: string): Promise<UserWithRoles | null> {
    return this.users.find((u) => u.normalizedEmail === normalizedEmail) ?? null;
  }

  async findUserByNormalizedMobile(normalizedMobile: string): Promise<UserWithRoles | null> {
    return this.users.find((u) => u.normalizedMobile === normalizedMobile) ?? null;
  }

  async findUserById(userId: string): Promise<UserWithRoles | null> {
    return this.users.find((u) => u.id === userId) ?? null;
  }

  async createUserWithRoles(input: CreateUserInput): Promise<UserWithRoles> {
    const user: UserWithRoles = {
      id: randomUUID(),
      email: input.email,
      normalizedEmail: input.normalizedEmail,
      mobileNumber: input.mobileNumber,
      normalizedMobile: input.normalizedMobile,
      passwordHash: input.passwordHash,
      accountStatus: 'ACTIVE',
      emailVerifiedAt: null,
      mobileVerifiedAt: null,
      securityVersion: 1,
      createdAt: new Date(),
      updatedAt: new Date(),
      roles: [...input.roleCodes],
    };
    this.users.push(user);
    return user;
  }

  async createSession(input: {
    userId: string;
    refreshTokenHash: string;
    deviceId: string | null;
    ipAddress: string | null;
    expiresAt: Date;
  }): Promise<SessionRecord> {
    const session: SessionRecord = {
      id: randomUUID(),
      userId: input.userId,
      refreshTokenHash: input.refreshTokenHash,
      deviceId: input.deviceId,
      ipAddress: input.ipAddress,
      expiresAt: input.expiresAt,
      revokedAt: null,
      createdAt: new Date(),
    };
    this.sessions.push(session);
    return session;
  }

  async findSessionById(sessionId: string): Promise<SessionRecord | null> {
    return this.sessions.find((s) => s.id === sessionId) ?? null;
  }

  async findAuthContext(sessionId: string, userId: string): Promise<AuthContextRecord> {
    const [session, user] = await Promise.all([this.findSessionById(sessionId), this.findUserById(userId)]);
    return { session, user };
  }

  async rotateSessionToken(
    sessionId: string,
    newRefreshTokenHash: string,
    newExpiresAt: Date,
  ): Promise<void> {
    const session = this.sessions.find((s) => s.id === sessionId);
    if (session) {
      session.refreshTokenHash = newRefreshTokenHash;
      session.expiresAt = newExpiresAt;
    }
  }

  async rotateRefreshSession(input: RotateRefreshInput): Promise<UserWithRoles | null> {
    const session = this.sessions.find((s) => s.id === input.sessionId);
    const user = session && this.users.find((u) => u.id === session.userId);
    if (
      !session || !user || session.userId !== input.userId || session.refreshTokenHash !== input.presentedRefreshTokenHash ||
      session.revokedAt || session.expiresAt <= input.now || user.accountStatus !== 'ACTIVE'
    ) return null;
    session.refreshTokenHash = input.newRefreshTokenHash;
    session.expiresAt = input.newExpiresAt;
    this.events.push(input.event);
    return user;
  }

  async revokeSession(sessionId: string): Promise<void> {
    const session = this.sessions.find((s) => s.id === sessionId);
    if (session && !session.revokedAt) {
      session.revokedAt = new Date();
    }
  }

  async revokeSessionAndRecordEvent(sessionId: string, event: AuthEventInput): Promise<void> {
    await this.revokeSession(sessionId);
    await this.recordAuthEvent(event);
  }

  async revokeAllUserSessions(userId: string): Promise<void> {
    for (const s of this.sessions) {
      if (s.userId === userId && !s.revokedAt) {
        s.revokedAt = new Date();
      }
    }
  }

  async recordAuthEvent(event: AuthEventInput): Promise<void> {
    this.events.push(event);
  }

  async findProviderLink(
    providerCode: string,
    providerSubject: string,
  ): Promise<{ link: AuthenticationProviderRecord; user: UserWithRoles } | null> {
    const link = this.providerLinks.find(
      (p) => p.providerCode === providerCode && p.providerSubject === providerSubject,
    );
    if (!link) return null;
    const user = await this.findUserById(link.userId);
    if (!user) return null;
    return { link, user };
  }

  async findUserProviderLink(
    userId: string,
    providerCode: string,
  ): Promise<AuthenticationProviderRecord | null> {
    return (
      this.providerLinks.find(
        (p) => p.userId === userId && p.providerCode === providerCode,
      ) ?? null
    );
  }

  async linkProviderAccount(input: {
    userId: string;
    providerCode: string;
    providerSubject: string;
    providerEmail: string | null;
    emailVerified: boolean;
  }): Promise<AuthenticationProviderRecord> {
    const link: AuthenticationProviderRecord = {
      id: randomUUID(),
      userId: input.userId,
      providerCode: input.providerCode,
      providerSubject: input.providerSubject,
      providerEmail: input.providerEmail,
      emailVerified: input.emailVerified,
      linkedAt: new Date(),
    };
    this.providerLinks.push(link);
    return link;
  }

  async createGoogleUserWithProvider(input: CreateGoogleUserInput): Promise<UserWithRoles> {
    const existing = await this.findProviderLink(input.providerCode, input.providerSubject);
    if (existing) return existing.user;
    const user: UserWithRoles = {
      id: randomUUID(),
      email: input.email,
      normalizedEmail: input.normalizedEmail,
      mobileNumber: null,
      normalizedMobile: null,
      passwordHash: null,
      accountStatus: 'ACTIVE',
      emailVerifiedAt: input.emailVerified ? new Date() : null,
      mobileVerifiedAt: null,
      securityVersion: 1,
      createdAt: new Date(),
      updatedAt: new Date(),
      roles: [...input.roleCodes],
    };
    this.users.push(user);
    await this.linkProviderAccount({
      userId: user.id,
      providerCode: input.providerCode,
      providerSubject: input.providerSubject,
      providerEmail: input.normalizedEmail,
      emailVerified: input.emailVerified,
    });
    return user;
  }
}
