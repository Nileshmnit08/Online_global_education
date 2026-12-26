import { randomUUID } from 'node:crypto';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Logger,
  Optional,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Request, Response } from 'express';
import { CurrentUser, Public } from '../../common/decorators/auth.decorators';
import { LoginDto } from './dto/login.dto';
import { RefreshTokenDto } from './dto/refresh-token.dto';
import { RegisterDto } from './dto/register.dto';
import { AuthResponseView, IdentityUserView } from './entities/identity.entities';
import { GoogleOAuthService, GoogleOAuthStageError } from './google-oauth.service';
import { IdentityService, RequestContextMeta } from './identity.service';
import { AuthenticatedUser } from './interfaces/identity.interfaces';

const REFRESH_COOKIE_NAME = 'edu_refresh_token';
const GOOGLE_STATE_COOKIE = 'edu_google_oauth';
const GOOGLE_LINK_COOKIE = 'edu_google_link';

@ApiTags('Identity & Authentication')
@Controller('api/v1/identity')
export class IdentityController {
  private readonly logger = new Logger(IdentityController.name);
  private readonly cookieSecure: boolean;

  constructor(
    private readonly identityService: IdentityService,
    configService: ConfigService,
    @Optional() private readonly googleOAuth?: GoogleOAuthService,
  ) {
    this.cookieSecure = configService.get<string>('COOKIE_SECURE', 'false') === 'true';
  }

  private getMeta(req: Request): RequestContextMeta {
    return {
      ipAddress: req.ip ?? null,
      userAgent: req.headers['user-agent'] ?? null,
    };
  }

  private setRefreshCookie(res: Response, refreshToken: string) {
    res.cookie(REFRESH_COOKIE_NAME, refreshToken, {
      httpOnly: true,
      secure: this.cookieSecure,
      sameSite: 'lax',
      path: '/api/v1/identity',
      maxAge: 14 * 24 * 60 * 60 * 1000,
    });
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post('register')
  @ApiOperation({ summary: 'Register a new user account' })
  @ApiResponse({ status: 201, type: AuthResponseView })
  async register(
    @Body() dto: RegisterDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponseView> {
    const result = await this.identityService.register(dto, this.getMeta(req));
    this.setRefreshCookie(res, result.refreshToken);
    return result;
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Authenticate user and issue access + refresh tokens' })
  @ApiResponse({ status: 200, type: AuthResponseView })
  async login(
    @Body() dto: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponseView> {
    const result = await this.identityService.login(dto, this.getMeta(req));
    this.setRefreshCookie(res, result.refreshToken);
    return result;
  }

  @Public()
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Rotate refresh token and detect reuse' })
  @ApiResponse({ status: 200, type: AuthResponseView })
  async refresh(
    @Body() dto: RefreshTokenDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponseView> {
    const token =
      dto.refreshToken ?? (req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined) ?? '';
    const result = await this.identityService.refresh(token, this.getMeta(req));
    this.setRefreshCookie(res, result.refreshToken);
    return result;
  }

  @ApiBearerAuth()
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Revoke current authenticated session' })
  async logout(
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    res.clearCookie(REFRESH_COOKIE_NAME, { path: '/api/v1/identity' });
    return this.identityService.logout(user, this.getMeta(req));
  }

  @ApiBearerAuth()
  @Post('logout-all')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Revoke all active sessions for current user' })
  async logoutAll(
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    res.clearCookie(REFRESH_COOKIE_NAME, { path: '/api/v1/identity' });
    return this.identityService.logoutAll(user, this.getMeta(req));
  }

  @ApiBearerAuth()
  @Get('me')
  @ApiOperation({ summary: 'Get authenticated user profile and assigned roles' })
  @ApiResponse({ status: 200, type: IdentityUserView })
  async getMe(@CurrentUser() user: AuthenticatedUser): Promise<IdentityUserView> {
    return this.identityService.getMe(user);
  }

  @Public()
  @Get('google/status')
  @ApiOperation({ summary: 'Check whether Google OAuth is configured on the server' })
  getGoogleStatus() {
    return { enabled: Boolean(this.googleOAuth?.isConfigured()) };
  }

  private defaultWebUrl(): string {
    if (this.googleOAuth) return this.googleOAuth.getPublicWebUrl();
    const isProd =
      process.env.NODE_ENV === 'production' ||
      process.env.VERCEL_ENV === 'production' ||
      process.env.VERCEL === '1';
    return isProd ? 'https://online-global-education-web.vercel.app' : 'http://localhost:3001';
  }

  @Public()
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @Get('google/start')
  @ApiOperation({ summary: 'Initiate Google OAuth 2.0 Authorization Code + PKCE flow' })
  startGoogleAuth(
    @Query('mode') mode: string | undefined,
    @Query('role') role: string | undefined,
    @Query('next') next: string | undefined,
    @Res() res: Response,
  ) {
    const webUrl = this.defaultWebUrl();
    if (!this.googleOAuth?.isConfigured()) {
      const target = mode === 'register' ? '/register' : '/login';
      res.redirect(`${webUrl}${target}?google_error=not_configured`);
      return;
    }
    const { url, stateCookieToken } = this.googleOAuth.createAuthorizationRequest({
      mode,
      role,
      next,
    });
    res.cookie(GOOGLE_STATE_COOKIE, stateCookieToken, {
      httpOnly: true,
      secure: this.cookieSecure,
      sameSite: 'lax',
      path: '/api/v1/identity/google',
      maxAge: 10 * 60 * 1000,
    });
    res.redirect(url);
  }

  @Public()
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @Get('google/callback')
  @ApiOperation({ summary: 'Handle Google OAuth 2.0 callback, verify ID token, and issue platform session' })
  async handleGoogleCallback(
    @Query('code') code: string | undefined,
    @Query('state') state: string | undefined,
    @Query('error') error: string | undefined,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const webUrl = this.defaultWebUrl();
    const stateCookieToken = req.cookies?.[GOOGLE_STATE_COOKIE] as string | undefined;
    res.clearCookie(GOOGLE_STATE_COOKIE, { path: '/api/v1/identity/google' });

    try {
      const result = await this.identityService.completeGoogleCallback(
        { code, state, error },
        stateCookieToken,
        this.getMeta(req),
      );
      if (result.outcome === 'cancelled') {
        res.redirect(`${webUrl}/${result.mode === 'register' ? 'register' : 'login'}?google_error=cancelled`);
        return;
      }
      if (result.outcome === 'link_required') {
        res.cookie(GOOGLE_LINK_COOKIE, result.linkToken, {
          httpOnly: true,
          secure: this.cookieSecure,
          sameSite: 'lax',
          path: '/api/v1/identity',
          maxAge: 10 * 60 * 1000,
        });
        res.redirect(`${webUrl}/login?google_link=required&email=${encodeURIComponent(result.email)}`);
        return;
      }
      this.setRefreshCookie(res, result.auth.refreshToken);
      const params = new URLSearchParams({
        google: result.isNewUser ? 'registered' : 'authenticated',
        ...(result.next ? { next: result.next } : {}),
      });
      res.redirect(`${webUrl}/login?${params.toString()}`);
    } catch (err) {
      const headerId = req.headers?.['x-request-id'];
      const requestId = (Array.isArray(headerId) ? headerId[0] : headerId) || randomUUID();
      const stage = err instanceof GoogleOAuthStageError ? err.stage : 'UNKNOWN_CALLBACK_ERROR';
      const oauthError = err instanceof GoogleOAuthStageError && err.oauthError ? ` oauthError=${err.oauthError}` : '';
      const dbError = err instanceof GoogleOAuthStageError && err.dbError ? ` dbError=${err.dbError}` : '';
      this.logger.error(`[${requestId}] Google OAuth callback failed: stage=${stage}${oauthError}${dbError}`);
      res.redirect(`${webUrl}/login?google_error=failed`);
    }
  }

  @ApiBearerAuth()
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post('google/link')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Link pending verified Google identity to the currently authenticated account' })
  async linkGoogleAccount(
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const linkToken = req.cookies?.[GOOGLE_LINK_COOKIE] as string | undefined;
    const result = await this.identityService.linkGoogleAccount(user, linkToken, this.getMeta(req));
    res.clearCookie(GOOGLE_LINK_COOKIE, { path: '/api/v1/identity' });
    return result;
  }
}
