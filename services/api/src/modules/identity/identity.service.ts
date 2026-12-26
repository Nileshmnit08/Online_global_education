import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Optional,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import { createHash, randomUUID } from 'crypto';
import {
  normalizeEmail,
  normalizeMobile,
} from '../../common/validators/identifier.normalizer';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { AuthResponseView, IdentityUserView } from './entities/identity.entities';
import { GoogleOAuthService, GoogleOAuthStageError, prismaErrorCode } from './google-oauth.service';
import {
  AuthenticatedUser,
  IDENTITY_REPOSITORY,
  IIdentityRepository,
  PERMITTED_SELF_REGISTER_ROLES,
  TokenPair,
  UserWithRoles,
} from './interfaces/identity.interfaces';

export interface RequestContextMeta {
  ipAddress: string | null;
  userAgent: string | null;
}

interface RefreshJwtPayload {
  sub: string;
  sid: string;
  jti: string;
  type: 'refresh';
}

interface LoginAttemptState {
  count: number;
  firstAttemptAt: number;
  lockedUntil?: number;
}

const LOGIN_MAX_FAILURES = 5;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_LOCKOUT_MS = 15 * 60 * 1000;
const MAX_TRACKED_LOGIN_KEYS = 10_000;

@Injectable()
export class IdentityService {
  private readonly accessSecret: string;
  private readonly accessTtlSeconds: number;
  private readonly refreshSecret: string;
  private readonly refreshTtlSeconds: number;
  private readonly failedLoginAttempts = new Map<string, LoginAttemptState>();

  constructor(
    @Inject(IDENTITY_REPOSITORY) private readonly identityRepo: IIdentityRepository,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    @Optional() private readonly googleOAuth?: GoogleOAuthService,
  ) {
    this.accessSecret = this.configService.get<string>(
      'JWT_ACCESS_SECRET',
      'dev-access-secret-change-me',
    );
    this.accessTtlSeconds = Number(
      this.configService.get<number>('JWT_ACCESS_TTL_SECONDS', 900),
    );
    this.refreshSecret = this.configService.get<string>(
      'JWT_REFRESH_SECRET',
      'dev-refresh-secret-change-me',
    );
    this.refreshTtlSeconds = Number(
      this.configService.get<number>('JWT_REFRESH_TTL_SECONDS', 1209600),
    );
  }

  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  private getAttemptKey(normEmail: string | null, normMobile: string | null, raw: string): string {
    return normEmail ?? normMobile ?? raw.trim().toLowerCase();
  }

  private assertNotLockedOut(key: string): void {
    const entry = this.failedLoginAttempts.get(key);
    if (!entry) return;
    const now = Date.now();
    if (entry.lockedUntil && entry.lockedUntil > now) {
      throw new HttpException(
        'Too many failed login attempts. Please try again later.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    if (now - entry.firstAttemptAt > LOGIN_WINDOW_MS) {
      this.failedLoginAttempts.delete(key);
    }
  }

  private recordFailedAttempt(key: string): void {
    const now = Date.now();
    const existing = this.failedLoginAttempts.get(key);
    if (!existing || now - existing.firstAttemptAt > LOGIN_WINDOW_MS) {
      if (this.failedLoginAttempts.size >= MAX_TRACKED_LOGIN_KEYS) {
        const firstKey = this.failedLoginAttempts.keys().next().value;
        if (firstKey !== undefined) this.failedLoginAttempts.delete(firstKey);
      }
      this.failedLoginAttempts.set(key, { count: 1, firstAttemptAt: now });
      return;
    }

    const nextCount = existing.count + 1;
    existing.count = nextCount;
    if (nextCount >= LOGIN_MAX_FAILURES) {
      existing.lockedUntil = now + LOGIN_LOCKOUT_MS;
    }
  }

  private toUserView(user: UserWithRoles): IdentityUserView {
    return {
      id: user.id,
      email: user.email,
      mobileNumber: user.mobileNumber,
      accountStatus: user.accountStatus,
      roles: user.roles,
      emailVerifiedAt: user.emailVerifiedAt,
      mobileVerifiedAt: user.mobileVerifiedAt,
    };
  }

  private signAccessToken(user: UserWithRoles, sessionId: string): Promise<string> {
    return this.jwtService.signAsync(
      {
        sub: user.id,
        sid: sessionId,
        roles: user.roles,
        sv: user.securityVersion,
        type: 'access',
      },
      {
        secret: this.accessSecret,
        expiresIn: this.accessTtlSeconds,
      },
    );
  }

  private signRefreshToken(userId: string, sessionId: string): Promise<string> {
    return this.jwtService.signAsync(
      {
        sub: userId,
        sid: sessionId,
        jti: randomUUID(),
        type: 'refresh',
      },
      {
        secret: this.refreshSecret,
        expiresIn: this.refreshTtlSeconds,
      },
    );
  }

  private async issueTokenPair(
    user: UserWithRoles,
    sessionId: string,
  ): Promise<TokenPair> {
    return {
      accessToken: await this.signAccessToken(user, sessionId),
      refreshToken: await this.signRefreshToken(user.id, sessionId),
      expiresInSeconds: this.accessTtlSeconds,
    };
  }

  async register(dto: RegisterDto, meta: RequestContextMeta): Promise<AuthResponseView> {
    const normEmail = normalizeEmail(dto.email);
    const normMobile = normalizeMobile(dto.mobileNumber);

    if (!normEmail && !normMobile) {
      throw new BadRequestException('Either email or mobileNumber must be provided');
    }

    if (
      !PERMITTED_SELF_REGISTER_ROLES.includes(
        dto.role as (typeof PERMITTED_SELF_REGISTER_ROLES)[number],
      )
    ) {
      throw new ForbiddenException('Requested role cannot be self-assigned');
    }

    if (normEmail) {
      const existingEmail = await this.identityRepo.findUserByNormalizedEmail(normEmail);
      if (existingEmail) {
        throw new ConflictException('An account with this email already exists');
      }
    }

    if (normMobile) {
      const existingMobile = await this.identityRepo.findUserByNormalizedMobile(normMobile);
      if (existingMobile) {
        throw new ConflictException('An account with this mobile number already exists');
      }
    }

    const passwordHash = await argon2.hash(dto.password, {
      type: argon2.argon2id,
      memoryCost: 65536,
      timeCost: 3,
      parallelism: 1,
    });

    const user = await this.identityRepo.createUserWithRoles({
      email: dto.email?.trim() ?? null,
      normalizedEmail: normEmail,
      mobileNumber: dto.mobileNumber?.trim() ?? null,
      normalizedMobile: normMobile,
      passwordHash,
      roleCodes: [dto.role],
    });

    const expiresAt = new Date(Date.now() + this.refreshTtlSeconds * 1000);
    const session = await this.identityRepo.createSession({
      userId: user.id,
      refreshTokenHash: 'pending',
      deviceId: null,
      ipAddress: meta.ipAddress,
      expiresAt,
    });

    const tokens = await this.issueTokenPair(user, session.id);
    await this.identityRepo.rotateSessionToken(
      session.id,
      this.hashToken(tokens.refreshToken),
      expiresAt,
    );

    await this.identityRepo.recordAuthEvent({
      userId: user.id,
      eventType: 'USER_REGISTERED',
      ipAddress: meta.ipAddress,
      deviceInformation: { userAgent: meta.userAgent, role: dto.role },
    });

    return {
      ...tokens,
      user: this.toUserView(user),
    };
  }

  async login(dto: LoginDto, meta: RequestContextMeta): Promise<AuthResponseView> {
    const normEmail = dto.identifier.includes('@') ? normalizeEmail(dto.identifier) : null;
    const normMobile = !normEmail ? normalizeMobile(dto.identifier) : null;
    const attemptKey = this.getAttemptKey(normEmail, normMobile, dto.identifier);
    this.assertNotLockedOut(attemptKey);

    let user: UserWithRoles | null = null;
    if (normEmail) {
      user = await this.identityRepo.findUserByNormalizedEmail(normEmail);
    } else if (normMobile) {
      user = await this.identityRepo.findUserByNormalizedMobile(normMobile);
    }

    if (!user || !user.passwordHash) {
      this.recordFailedAttempt(attemptKey);
      await this.identityRepo.recordAuthEvent({
        userId: null,
        eventType: 'LOGIN_FAILED',
        ipAddress: meta.ipAddress,
        deviceInformation: { userAgent: meta.userAgent, reason: 'INVALID_CREDENTIALS' },
      });
      throw new UnauthorizedException('Invalid credentials');
    }

    const passwordValid = await argon2.verify(user.passwordHash, dto.password);
    if (!passwordValid) {
      this.recordFailedAttempt(attemptKey);
      await this.identityRepo.recordAuthEvent({
        userId: user.id,
        eventType: 'LOGIN_FAILED',
        ipAddress: meta.ipAddress,
        deviceInformation: { userAgent: meta.userAgent, reason: 'INVALID_CREDENTIALS' },
      });
      throw new UnauthorizedException('Invalid credentials');
    }

    this.failedLoginAttempts.delete(attemptKey);

    if (user.accountStatus !== 'ACTIVE') {
      await this.identityRepo.recordAuthEvent({
        userId: user.id,
        eventType: 'LOGIN_BLOCKED',
        ipAddress: meta.ipAddress,
        deviceInformation: { userAgent: meta.userAgent, status: user.accountStatus },
      });
      throw new ForbiddenException(`Account is ${user.accountStatus}`);
    }

    const expiresAt = new Date(Date.now() + this.refreshTtlSeconds * 1000);
    const session = await this.identityRepo.createSession({
      userId: user.id,
      refreshTokenHash: 'pending',
      deviceId: dto.deviceId ?? null,
      ipAddress: meta.ipAddress,
      expiresAt,
    });

    const tokens = await this.issueTokenPair(user, session.id);
    await this.identityRepo.rotateSessionToken(
      session.id,
      this.hashToken(tokens.refreshToken),
      expiresAt,
    );

    await this.identityRepo.recordAuthEvent({
      userId: user.id,
      eventType: 'LOGIN_SUCCEEDED',
      ipAddress: meta.ipAddress,
      deviceInformation: { userAgent: meta.userAgent, sessionId: session.id },
    });

    return {
      ...tokens,
      user: this.toUserView(user),
    };
  }

  async refresh(refreshToken: string, meta: RequestContextMeta): Promise<AuthResponseView> {
    if (!refreshToken) {
      throw new UnauthorizedException('Refresh token is required');
    }

    let payload: RefreshJwtPayload;
    try {
      payload = await this.jwtService.verifyAsync<RefreshJwtPayload>(refreshToken, {
        secret: this.refreshSecret,
      });
    } catch {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    if (payload.type !== 'refresh' || !payload.sid || !payload.sub) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    // Every full page load restores the session here, before any other request can be made, so the usual case is
    // one database round trip: the new refresh token only names the user and session, both already in the presented
    // token, so it is signed first and the session is rotated, checked and recorded in one statement.
    const sessionId = payload.sid;
    const newExpiresAt = new Date(Date.now() + this.refreshTtlSeconds * 1000);
    const newRefreshToken = await this.signRefreshToken(payload.sub, sessionId);
    const rotatedUser = await this.identityRepo.rotateRefreshSession({
      sessionId,
      userId: payload.sub,
      presentedRefreshTokenHash: this.hashToken(refreshToken),
      newRefreshTokenHash: this.hashToken(newRefreshToken),
      newExpiresAt,
      now: new Date(),
      event: {
        userId: payload.sub,
        eventType: 'TOKEN_REFRESHED',
        ipAddress: meta.ipAddress,
        deviceInformation: { userAgent: meta.userAgent, sessionId },
      },
    });
    if (rotatedUser) {
      return {
        accessToken: await this.signAccessToken(rotatedUser, sessionId),
        refreshToken: newRefreshToken,
        expiresInSeconds: this.accessTtlSeconds,
        user: this.toUserView(rotatedUser),
      };
    }

    // Nothing was rotated: find out why, with the same checks and answers as before.
    const session = await this.identityRepo.findSessionById(payload.sid);
    if (!session || session.revokedAt || session.expiresAt < new Date()) {
      throw new UnauthorizedException('Session is revoked or expired');
    }

    const incomingHash = this.hashToken(refreshToken);
    if (incomingHash !== session.refreshTokenHash) {
      // Refresh token reuse detected -> revoke all sessions for this user
      await this.identityRepo.revokeAllUserSessions(session.userId);
      await this.identityRepo.recordAuthEvent({
        userId: session.userId,
        eventType: 'REFRESH_TOKEN_REUSE_DETECTED',
        ipAddress: meta.ipAddress,
        deviceInformation: { userAgent: meta.userAgent, compromisedSessionId: session.id },
      });
      throw new UnauthorizedException('Refresh token reuse detected; all sessions revoked');
    }

    const user = await this.identityRepo.findUserById(session.userId);
    if (!user || user.accountStatus !== 'ACTIVE') {
      throw new UnauthorizedException('Account is inactive or unavailable');
    }

    // A live session holding this token, for an active user, that was still not rotated: the token names another
    // user than its session, or the expiry fell between the two reads. Either way the token is not accepted.
    throw new UnauthorizedException('Invalid refresh token');
  }

  async logout(authUser: AuthenticatedUser, meta: RequestContextMeta): Promise<{ success: true }> {
    // Revocation and its audit row are written together in one statement: the audit event is durable and cannot be
    // lost while the session is revoked, and logout costs one database round trip instead of two.
    await this.identityRepo.revokeSessionAndRecordEvent(authUser.sessionId, {
      userId: authUser.userId,
      eventType: 'LOGOUT',
      ipAddress: meta.ipAddress,
      deviceInformation: { userAgent: meta.userAgent, sessionId: authUser.sessionId },
    });
    return { success: true };
  }

  async logoutAll(
    authUser: AuthenticatedUser,
    meta: RequestContextMeta,
  ): Promise<{ success: true }> {
    await this.identityRepo.revokeAllUserSessions(authUser.userId);
    await this.identityRepo.recordAuthEvent({
      userId: authUser.userId,
      eventType: 'LOGOUT_ALL',
      ipAddress: meta.ipAddress,
      deviceInformation: { userAgent: meta.userAgent },
    });
    return { success: true };
  }

  async getMe(authUser: AuthenticatedUser): Promise<IdentityUserView> {
    const user = await this.identityRepo.findUserById(authUser.userId);
    if (!user) {
      throw new UnauthorizedException('User not found');
    }
    return this.toUserView(user);
  }

  private async issueSessionForUser(
    user: UserWithRoles,
    eventType: string,
    meta: RequestContextMeta,
  ): Promise<AuthResponseView> {
    const tempRefresh = randomUUID();
    const expiresAt = new Date(Date.now() + this.refreshTtlSeconds * 1000);
    const session = await this.identityRepo.createSession({
      userId: user.id,
      refreshTokenHash: this.hashToken(tempRefresh),
      deviceId: null,
      ipAddress: meta.ipAddress,
      expiresAt,
    });
    const tokens = await this.issueTokenPair(user, session.id);
    await this.identityRepo.rotateSessionToken(
      session.id,
      this.hashToken(tokens.refreshToken),
      expiresAt,
    );
    await this.identityRepo.recordAuthEvent({
      userId: user.id,
      eventType,
      ipAddress: meta.ipAddress,
      deviceInformation: { userAgent: meta.userAgent, sessionId: session.id },
    });
    return {
      ...tokens,
      user: this.toUserView(user),
    };
  }

  async completeGoogleCallback(
    query: { code?: string; state?: string; error?: string },
    stateCookieToken: string | undefined,
    meta: RequestContextMeta,
  ): Promise<
    | { outcome: 'authenticated'; auth: AuthResponseView; next: string | null; isNewUser: boolean }
    | { outcome: 'link_required'; linkToken: string; email: string }
    | { outcome: 'cancelled'; mode: 'login' | 'register' }
  > {
    if (!this.googleOAuth) {
      throw new ServiceUnavailableException('Google sign-in is not configured.');
    }
    if (query.error === 'access_denied') {
      const mode = stateCookieToken
        ? (() => {
            try {
              return this.googleOAuth!.verifyStateCookie(stateCookieToken, query.state ?? '').mode;
            } catch {
              return 'login' as const;
            }
          })()
        : 'login';
      return { outcome: 'cancelled', mode };
    }
    const statePayload = this.googleOAuth.verifyStateCookie(stateCookieToken, query.state);
    if (!query.code) {
      throw new GoogleOAuthStageError('PKCE_VALIDATION_FAILED', 'Missing Google authorization code.');
    }
    const idToken = await this.googleOAuth.exchangeCodeForIdToken(
      query.code,
      statePayload.codeVerifier,
    );
    const claims = await this.googleOAuth.verifyIdToken(idToken, statePayload.nonce);
    const normEmail = normalizeEmail(claims.email);
    if (!normEmail) {
      throw new GoogleOAuthStageError('EMAIL_NOT_VERIFIED', 'Google account email is invalid.');
    }

    // Case A: Already linked Google account
    let linked;
    try {
      linked = await this.identityRepo.findProviderLink('GOOGLE', claims.sub);
    } catch (error) {
      throw new GoogleOAuthStageError('ACCOUNT_LOOKUP_FAILED', 'Failed to look up Google provider link.', undefined, prismaErrorCode(error));
    }
    if (linked) {
      if (linked.user.accountStatus !== 'ACTIVE') {
        throw new ForbiddenException('Account is suspended or inactive.');
      }
      try {
        const auth = await this.issueSessionForUser(linked.user, 'GOOGLE_LOGIN_SUCCEEDED', meta);
        return { outcome: 'authenticated', auth, next: statePayload.next, isNewUser: false };
      } catch (error) {
        throw new GoogleOAuthStageError('SESSION_CREATION_FAILED', 'Failed to create user session.', undefined, prismaErrorCode(error));
      }
    }

    // Case B: Existing email/password account matching verified Google email -> require proof of control
    let existingByEmail;
    try {
      existingByEmail = await this.identityRepo.findUserByNormalizedEmail(normEmail);
    } catch (error) {
      throw new GoogleOAuthStageError('ACCOUNT_LOOKUP_FAILED', 'Failed to look up existing account.', undefined, prismaErrorCode(error));
    }
    if (existingByEmail) {
      if (existingByEmail.accountStatus !== 'ACTIVE') {
        throw new ForbiddenException('Account is suspended or inactive.');
      }
      await this.identityRepo.recordAuthEvent({
        userId: existingByEmail.id,
        eventType: 'GOOGLE_LINK_REQUIRED',
        ipAddress: meta.ipAddress,
        deviceInformation: { userAgent: meta.userAgent, provider: 'GOOGLE' },
      });
      const linkToken = this.googleOAuth.signLinkToken({
        sub: claims.sub,
        email: normEmail,
        emailVerified: claims.emailVerified,
      });
      return { outcome: 'link_required', linkToken, email: claims.email };
    }

    // Case C: New Google user
    let user: UserWithRoles;
    try {
      user = await this.identityRepo.createGoogleUserWithProvider({
        email: claims.email,
        normalizedEmail: normEmail,
        providerCode: 'GOOGLE',
        providerSubject: claims.sub,
        emailVerified: claims.emailVerified,
        roleCodes: [statePayload.role],
        firstName: claims.firstName,
        lastName: claims.lastName,
        displayName: claims.displayName,
      });
    } catch (error) {
      throw new GoogleOAuthStageError('ACCOUNT_CREATION_FAILED', 'Failed to create Google user account.', undefined, prismaErrorCode(error));
    }
    try {
      const auth = await this.issueSessionForUser(user, 'GOOGLE_REGISTER_SUCCEEDED', meta);
      return { outcome: 'authenticated', auth, next: statePayload.next, isNewUser: true };
    } catch (error) {
      throw new GoogleOAuthStageError('SESSION_CREATION_FAILED', 'Failed to create user session.', undefined, prismaErrorCode(error));
    }
  }

  async linkGoogleAccount(
    authUser: AuthenticatedUser,
    linkToken: string | undefined,
    meta: RequestContextMeta,
  ): Promise<{ linked: true; provider: 'GOOGLE' }> {
    if (!this.googleOAuth) {
      throw new ServiceUnavailableException('Google sign-in is not configured.');
    }
    const linkPayload = this.googleOAuth.verifyLinkToken(linkToken);
    const user = await this.identityRepo.findUserById(authUser.userId);
    if (!user || user.accountStatus !== 'ACTIVE') {
      throw new UnauthorizedException('User account is not active.');
    }
    if (!user.normalizedEmail || user.normalizedEmail !== linkPayload.email) {
      throw new ForbiddenException('Authenticated account email does not match Google account.');
    }
    const existingProvider = await this.identityRepo.findProviderLink('GOOGLE', linkPayload.sub);
    if (existingProvider) {
      if (existingProvider.user.id === user.id) {
        return { linked: true, provider: 'GOOGLE' };
      }
      throw new ConflictException('This Google account is already linked to another user.');
    }
    const existingUserLink = await this.identityRepo.findUserProviderLink(user.id, 'GOOGLE');
    if (existingUserLink) {
      throw new ConflictException('Your account is already linked to a Google identity.');
    }
    await this.identityRepo.linkProviderAccount({
      userId: user.id,
      providerCode: 'GOOGLE',
      providerSubject: linkPayload.sub,
      providerEmail: linkPayload.email,
      emailVerified: linkPayload.emailVerified,
    });
    await this.identityRepo.recordAuthEvent({
      userId: user.id,
      eventType: 'GOOGLE_ACCOUNT_LINKED',
      ipAddress: meta.ipAddress,
      deviceInformation: { userAgent: meta.userAgent, provider: 'GOOGLE' },
    });
    return { linked: true, provider: 'GOOGLE' };
  }
}
