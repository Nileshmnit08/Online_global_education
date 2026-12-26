import {
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { createHash, createPublicKey, createVerify, JsonWebKey, randomBytes } from 'crypto';
import {
  PERMITTED_SELF_REGISTER_ROLES,
  PermittedSelfRegisterRole,
} from './interfaces/identity.interfaces';

const DEFAULT_GOOGLE_CLIENT_ID =
  '791209012366-3pc4r58qql8q7p0ihl5n8s5odm9ss70r.apps.googleusercontent.com';
const PRODUCTION_WEB_URL = 'https://online-global-education-web.vercel.app';
const LOCAL_WEB_URL = 'http://localhost:3001';
const PRIVATE_OR_LOCAL_HOST =
  /^(localhost|0\.0\.0\.0|\[?::1\]?|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)$/i;
const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_JWKS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
const GOOGLE_ISSUERS = new Set(['accounts.google.com', 'https://accounts.google.com']);
const ALLOWED_GOOGLE_OAUTH_ERRORS = new Set([
  'invalid_client',
  'invalid_grant',
  'redirect_uri_mismatch',
  'invalid_request',
  'unauthorized_client',
  'unsupported_grant_type',
]);

export type GoogleCallbackStage =
  | 'STATE_VALIDATION_FAILED'
  | 'PKCE_VALIDATION_FAILED'
  | 'GOOGLE_TOKEN_EXCHANGE_FAILED'
  | 'GOOGLE_ID_TOKEN_VALIDATION_FAILED'
  | 'EMAIL_NOT_VERIFIED'
  | 'ACCOUNT_LOOKUP_FAILED'
  | 'ACCOUNT_CREATION_FAILED'
  | 'SESSION_CREATION_FAILED'
  | 'UNKNOWN_CALLBACK_ERROR';

export class GoogleOAuthStageError extends UnauthorizedException {
  constructor(
    readonly stage: GoogleCallbackStage,
    message: string,
    readonly oauthError?: string,
    readonly dbError?: string,
  ) {
    super(message);
  }
}

/** A Prisma error code such as P2028 is safe to log; error messages are not, as they can quote row values. */
export function prismaErrorCode(error: unknown): string | undefined {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' && /^P\d{4}$/.test(code) ? code : undefined;
}

function parseValidOrigin(raw: string | undefined, requireHttps: boolean): string | null {
  const trimmed = raw?.trim().replace(/\/+$/, '');
  if (!trimmed) return null;
  try {
    const url = new URL(trimmed);
    if (requireHttps) {
      if (url.protocol !== 'https:') return null;
      if (PRIVATE_OR_LOCAL_HOST.test(url.hostname)) return null;
    } else if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      return null;
    }
    return url.origin;
  } catch {
    return null;
  }
}

function isValidCallbackUrl(raw: string, isProd: boolean): boolean {
  if (!raw) return false;
  try {
    const url = new URL(raw);
    if (isProd) {
      return url.protocol === 'https:' && !PRIVATE_OR_LOCAL_HOST.test(url.hostname);
    }
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

export interface GoogleOAuthStatePayload {
  type: 'google_oauth_state';
  state: string;
  codeVerifier: string;
  nonce: string;
  mode: 'login' | 'register';
  role: PermittedSelfRegisterRole;
  next: string | null;
}

export interface GoogleLinkTokenPayload {
  type: 'google_link';
  sub: string;
  email: string;
  emailVerified: boolean;
}

export interface VerifiedGoogleClaims {
  sub: string;
  email: string;
  emailVerified: boolean;
  firstName: string;
  lastName: string | null;
  displayName: string | null;
}

interface GoogleJwk extends JsonWebKey {
  kid?: string;
  use?: string;
  alg?: string;
}

function base64Url(buf: Buffer): string {
  return buf.toString('base64url');
}

function sanitizeNextPath(next?: string): string | null {
  if (!next || typeof next !== 'string') return null;
  if (!next.startsWith('/') || next.startsWith('//') || next.includes('://')) return null;
  return next;
}

function sanitizeRole(role?: string): PermittedSelfRegisterRole {
  if (role && (PERMITTED_SELF_REGISTER_ROLES as readonly string[]).includes(role)) {
    return role as PermittedSelfRegisterRole;
  }
  return 'STUDENT';
}

@Injectable()
export class GoogleOAuthService {
  private readonly logger = new Logger(GoogleOAuthService.name);
  private readonly clientId: string;
  private readonly clientSecret: string;
  private readonly callbackUrl: string;
  private readonly stateSecret: string;
  private readonly publicWebUrl: string;
  private readonly isProduction: boolean;
  private cachedJwks: { keys: GoogleJwk[]; expiresAt: number } | null = null;

  constructor(
    private readonly configService: ConfigService,
    private readonly jwtService: JwtService,
  ) {
    this.isProduction =
      this.configService.get<string>('NODE_ENV') === 'production' ||
      this.configService.get<string>('VERCEL_ENV') === 'production' ||
      this.configService.get<string>('VERCEL') === '1';
    this.clientId =
      this.configService.get<string>('GOOGLE_CLIENT_ID')?.trim() || DEFAULT_GOOGLE_CLIENT_ID;
    const rawSecret = this.configService.get<string>('GOOGLE_CLIENT_SECRET') ?? '';
    if (rawSecret && (rawSecret !== rawSecret.trim() || /[\r\n]/.test(rawSecret))) {
      this.logger.warn('GOOGLE_CLIENT_SECRET contains leading/trailing whitespace or newline characters.');
    }
    this.clientSecret = rawSecret.trim();
    this.callbackUrl =
      this.configService.get<string>('GOOGLE_CALLBACK_URL')?.trim() ?? '';
    this.stateSecret = this.configService.get<string>(
      'JWT_ACCESS_SECRET',
      'dev-access-secret-change-me',
    );

    const corsList = (this.configService.get<string>('CORS_ORIGINS') ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const configuredPublic = parseValidOrigin(
      this.configService.get<string>('PUBLIC_WEB_URL'),
      this.isProduction,
    );
    const corsFallback = corsList
      .map((origin) => parseValidOrigin(origin, this.isProduction))
      .find((origin): origin is string => Boolean(origin));

    this.publicWebUrl =
      configuredPublic || corsFallback || (this.isProduction ? PRODUCTION_WEB_URL : LOCAL_WEB_URL);
  }

  getPublicWebUrl(): string {
    return this.publicWebUrl;
  }

  isConfigured(): boolean {
    return Boolean(
      this.clientId &&
        this.clientSecret &&
        isValidCallbackUrl(this.callbackUrl, this.isProduction),
    );
  }

  createAuthorizationRequest(input: {
    mode?: string;
    role?: string;
    next?: string;
  }): { url: string; stateCookieToken: string } {
    if (!this.isConfigured()) {
      throw new ServiceUnavailableException('Google sign-in is not configured.');
    }
    const state = base64Url(randomBytes(32));
    const codeVerifier = base64Url(randomBytes(32));
    const codeChallenge = base64Url(createHash('sha256').update(codeVerifier).digest());
    const nonce = base64Url(randomBytes(24));
    const mode: 'login' | 'register' = input.mode === 'register' ? 'register' : 'login';
    const role = sanitizeRole(input.role);
    const next = sanitizeNextPath(input.next);

    const payload: GoogleOAuthStatePayload = {
      type: 'google_oauth_state',
      state,
      codeVerifier,
      nonce,
      mode,
      role,
      next,
    };

    const stateCookieToken = this.jwtService.sign(payload, {
      secret: this.stateSecret,
      expiresIn: 600,
    });

    const params = new URLSearchParams({
      client_id: this.clientId,
      redirect_uri: this.callbackUrl,
      response_type: 'code',
      scope: 'openid email profile',
      state,
      code_challenge: codeChallenge,
      code_challenge_method: 'S256',
      nonce,
      prompt: 'select_account',
    });

    return {
      url: `${GOOGLE_AUTH_URL}?${params.toString()}`,
      stateCookieToken,
    };
  }

  verifyStateCookie(stateCookieToken: string | undefined, expectedState: string | undefined): GoogleOAuthStatePayload {
    if (!stateCookieToken || !expectedState) {
      throw new GoogleOAuthStageError('STATE_VALIDATION_FAILED', 'Invalid or missing Google OAuth state.');
    }
    let payload: GoogleOAuthStatePayload;
    try {
      payload = this.jwtService.verify<GoogleOAuthStatePayload>(stateCookieToken, {
        secret: this.stateSecret,
      });
    } catch {
      throw new GoogleOAuthStageError('STATE_VALIDATION_FAILED', 'Google OAuth session expired. Please try again.');
    }
    if (payload.type !== 'google_oauth_state' || payload.state !== expectedState) {
      throw new GoogleOAuthStageError('STATE_VALIDATION_FAILED', 'Google OAuth state mismatch.');
    }
    if (!payload.codeVerifier) {
      throw new GoogleOAuthStageError('PKCE_VALIDATION_FAILED', 'Missing PKCE verifier.');
    }
    return payload;
  }

  signLinkToken(claims: Pick<VerifiedGoogleClaims, 'sub' | 'email' | 'emailVerified'>): string {
    const payload: GoogleLinkTokenPayload = {
      type: 'google_link',
      sub: claims.sub,
      email: claims.email,
      emailVerified: claims.emailVerified,
    };
    return this.jwtService.sign(payload, {
      secret: this.stateSecret,
      expiresIn: 600,
    });
  }

  verifyLinkToken(token: string | undefined): GoogleLinkTokenPayload {
    if (!token) {
      throw new UnauthorizedException('Missing Google account-linking token.');
    }
    try {
      const payload = this.jwtService.verify<GoogleLinkTokenPayload>(token, {
        secret: this.stateSecret,
      });
      if (payload.type !== 'google_link' || !payload.sub || !payload.email) {
        throw new UnauthorizedException('Invalid Google account-linking token.');
      }
      return payload;
    } catch {
      throw new UnauthorizedException('Google account-linking session expired. Please try again.');
    }
  }

  async exchangeCodeForIdToken(code: string, codeVerifier: string): Promise<string> {
    if (!this.isConfigured()) {
      throw new ServiceUnavailableException('Google sign-in is not configured.');
    }
    if (!codeVerifier) {
      throw new GoogleOAuthStageError('PKCE_VALIDATION_FAILED', 'Missing PKCE code verifier.');
    }
    const body = new URLSearchParams({
      code,
      client_id: this.clientId,
      client_secret: this.clientSecret,
      redirect_uri: this.callbackUrl,
      grant_type: 'authorization_code',
      code_verifier: codeVerifier,
    });

    const res = await fetch(GOOGLE_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });
    const json = (await res.json().catch(() => null)) as { id_token?: string; error?: string } | null;
    if (!res.ok || !json?.id_token) {
      const safeError =
        typeof json?.error === 'string' && ALLOWED_GOOGLE_OAUTH_ERRORS.has(json.error)
          ? json.error
          : 'unknown';
      this.logger.error(
        `Google token exchange failed: stage=GOOGLE_TOKEN_EXCHANGE_FAILED status=${res.status} oauthError=${safeError}`,
      );
      throw new GoogleOAuthStageError(
        'GOOGLE_TOKEN_EXCHANGE_FAILED',
        'Google authentication could not be verified.',
        safeError,
      );
    }
    return json.id_token;
  }

  private async getGoogleJwks(): Promise<GoogleJwk[]> {
    if (this.cachedJwks && this.cachedJwks.expiresAt > Date.now()) {
      return this.cachedJwks.keys;
    }
    const res = await fetch(GOOGLE_JWKS_URL);
    if (!res.ok) {
      throw new UnauthorizedException('Unable to fetch Google signing keys.');
    }
    const cacheControl = res.headers.get('cache-control') ?? '';
    const match = /max-age=(\d+)/i.exec(cacheControl);
    const maxAgeMs = match ? Number(match[1]) * 1000 : 300_000;
    const data = (await res.json()) as { keys?: GoogleJwk[] };
    const keys = data.keys ?? [];
    this.cachedJwks = { keys, expiresAt: Date.now() + maxAgeMs };
    return keys;
  }

  async verifyIdToken(idToken: string, expectedNonce: string): Promise<VerifiedGoogleClaims> {
    const parts = idToken.split('.');
    if (parts.length !== 3) {
      throw new GoogleOAuthStageError('GOOGLE_ID_TOKEN_VALIDATION_FAILED', 'Malformed Google ID token.');
    }
    const [encodedHeader, encodedPayload, encodedSig] = parts;
    let header: { alg?: string; kid?: string };
    let payload: Record<string, unknown>;
    try {
      header = JSON.parse(Buffer.from(encodedHeader, 'base64url').toString('utf8')) as {
        alg?: string;
        kid?: string;
      };
      payload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8')) as Record<
        string,
        unknown
      >;
    } catch {
      throw new GoogleOAuthStageError('GOOGLE_ID_TOKEN_VALIDATION_FAILED', 'Invalid Google ID token encoding.');
    }

    if (header.alg !== 'RS256' || !header.kid) {
      throw new GoogleOAuthStageError('GOOGLE_ID_TOKEN_VALIDATION_FAILED', 'Unsupported Google ID token algorithm.');
    }

    const keys = await this.getGoogleJwks();
    const jwk = keys.find((k) => k.kid === header.kid);
    if (!jwk) {
      throw new GoogleOAuthStageError('GOOGLE_ID_TOKEN_VALIDATION_FAILED', 'Google signing key not found.');
    }

    const publicKey = createPublicKey({ key: jwk, format: 'jwk' });
    const verifier = createVerify('RSA-SHA256');
    verifier.update(`${encodedHeader}.${encodedPayload}`);
    verifier.end();
    const validSig = verifier.verify(publicKey, Buffer.from(encodedSig, 'base64url'));
    if (!validSig) {
      throw new GoogleOAuthStageError('GOOGLE_ID_TOKEN_VALIDATION_FAILED', 'Invalid Google ID token signature.');
    }

    const iss = typeof payload.iss === 'string' ? payload.iss : '';
    if (!GOOGLE_ISSUERS.has(iss)) {
      throw new GoogleOAuthStageError('GOOGLE_ID_TOKEN_VALIDATION_FAILED', 'Invalid Google ID token issuer.');
    }
    if (payload.aud !== this.clientId) {
      throw new GoogleOAuthStageError('GOOGLE_ID_TOKEN_VALIDATION_FAILED', 'Invalid Google ID token audience.');
    }
    const exp = typeof payload.exp === 'number' ? payload.exp : 0;
    if (exp <= Math.floor(Date.now() / 1000)) {
      throw new GoogleOAuthStageError('GOOGLE_ID_TOKEN_VALIDATION_FAILED', 'Google ID token has expired.');
    }
    if (payload.nonce !== expectedNonce) {
      throw new GoogleOAuthStageError('GOOGLE_ID_TOKEN_VALIDATION_FAILED', 'Google ID token nonce mismatch.');
    }
    const sub = typeof payload.sub === 'string' ? payload.sub.trim() : '';
    const email = typeof payload.email === 'string' ? payload.email.trim() : '';
    const emailVerified = payload.email_verified === true;
    if (!sub || !email || !emailVerified) {
      throw new GoogleOAuthStageError('EMAIL_NOT_VERIFIED', 'Google account must have a verified email.');
    }

    const given = typeof payload.given_name === 'string' ? payload.given_name.trim() : '';
    const family = typeof payload.family_name === 'string' ? payload.family_name.trim() : '';
    const name = typeof payload.name === 'string' ? payload.name.trim() : '';
    const firstName = given || (name ? name.split(/\s+/)[0] : '') || email.split('@')[0];
    const lastName = family || (name && name.includes(' ') ? name.split(/\s+/).slice(1).join(' ') : null);

    return {
      sub,
      email,
      emailVerified,
      firstName,
      lastName: lastName || null,
      displayName: name || [firstName, lastName].filter(Boolean).join(' ') || null,
    };
  }
}
