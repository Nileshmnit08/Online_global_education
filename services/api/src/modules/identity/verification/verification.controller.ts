import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Request } from 'express';
import { CurrentUser, Public } from '../../../common/decorators/auth.decorators';
import { RequestContextMeta } from '../identity.service';
import { AuthenticatedUser } from '../interfaces/identity.interfaces';
import {
  ConfirmEmailVerificationDto,
  ConfirmMobileOtpDto,
  ResendVerificationDto,
  SendEmailVerificationDto,
  SendMobileOtpDto,
} from './dto/verification.dto';
import {
  VerificationDispatchView,
  VerificationStatusView,
} from './entities/verification.entities';
import { VerificationService } from './verification.service';

@ApiTags('Identity Verification')
@Controller('api/v1/identity/verify')
export class VerificationController {
  constructor(private readonly verificationService: VerificationService) {}

  private getMeta(req: Request): RequestContextMeta {
    return {
      ipAddress: req.ip ?? null,
      userAgent: req.headers['user-agent'] ?? null,
    };
  }

  @ApiBearerAuth()
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post('email/send')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Send email verification link' })
  @ApiResponse({ status: 200, type: VerificationDispatchView })
  async sendEmail(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: SendEmailVerificationDto,
    @Req() req: Request,
  ): Promise<VerificationDispatchView> {
    return this.verificationService.sendEmailVerification(user, dto, this.getMeta(req));
  }

  @Public()
  @Throttle({ default: { limit: 15, ttl: 60000 } })
  @Post('email/confirm')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Confirm email verification token' })
  async confirmEmail(
    @Body() dto: ConfirmEmailVerificationDto,
    @Req() req: Request,
  ) {
    return this.verificationService.confirmEmailVerification(dto, this.getMeta(req));
  }

  @ApiBearerAuth()
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post('mobile/send')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Send 6-digit mobile verification OTP' })
  @ApiResponse({ status: 200, type: VerificationDispatchView })
  async sendMobile(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: SendMobileOtpDto,
    @Req() req: Request,
  ): Promise<VerificationDispatchView> {
    return this.verificationService.sendMobileOtp(user, dto, this.getMeta(req));
  }

  @ApiBearerAuth()
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post('mobile/confirm')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Verify 6-digit mobile OTP' })
  async confirmMobile(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ConfirmMobileOtpDto,
    @Req() req: Request,
  ) {
    return this.verificationService.confirmMobileOtp(user, dto, this.getMeta(req));
  }

  @ApiBearerAuth()
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post('resend')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Resend email verification or mobile OTP' })
  @ApiResponse({ status: 200, type: VerificationDispatchView })
  async resend(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ResendVerificationDto,
    @Req() req: Request,
  ): Promise<VerificationDispatchView> {
    return this.verificationService.resendVerification(user, dto, this.getMeta(req));
  }

  @ApiBearerAuth()
  @Get('status')
  @ApiOperation({ summary: 'Get email and mobile verification status' })
  @ApiResponse({ status: 200, type: VerificationStatusView })
  async getStatus(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<VerificationStatusView> {
    return this.verificationService.getStatus(user);
  }
}
