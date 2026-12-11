import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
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
import { IdentityService, RequestContextMeta } from './identity.service';
import { AuthenticatedUser } from './interfaces/identity.interfaces';

const REFRESH_COOKIE_NAME = 'edu_refresh_token';

@ApiTags('Identity & Authentication')
@Controller('api/v1/identity')
export class IdentityController {
  private readonly cookieSecure: boolean;

  constructor(
    private readonly identityService: IdentityService,
    configService: ConfigService,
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
}
