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
  ChangePasswordDto,
  ForgotPasswordDto,
  ResetPasswordDto,
  SendRecoveryOtpDto,
  ValidateResetTokenDto,
  VerifyRecoveryOtpDto,
} from './dto/password-recovery.dto';
import {
  GenericRecoveryAckView,
  PasswordSecurityEventView,
  RecoveryOtpVerifiedView,
  ResetTokenValidationView,
} from './entities/password-recovery.entities';
import { PasswordRecoveryService } from './password-recovery.service';

@ApiTags('Password Reset & Account Recovery')
@Controller('api/v1/identity/password')
export class PasswordRecoveryController {
  constructor(private readonly recoveryService: PasswordRecoveryService) {}

  private getMeta(req: Request): RequestContextMeta {
    return {
      ipAddress: req.ip ?? null,
      userAgent: req.headers['user-agent'] ?? null,
    };
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Post('forgot')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Request password recovery via verified email or mobile' })
  @ApiResponse({ status: 200, type: GenericRecoveryAckView })
  async forgot(
    @Body() dto: ForgotPasswordDto,
    @Req() req: Request,
  ): Promise<GenericRecoveryAckView> {
    return this.recoveryService.forgotPassword(dto, this.getMeta(req));
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post('reset/validate')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Validate a password reset token' })
  @ApiResponse({ status: 200, type: ResetTokenValidationView })
  async validate(
    @Body() dto: ValidateResetTokenDto,
  ): Promise<ResetTokenValidationView> {
    return this.recoveryService.validateResetToken(dto);
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Post('reset')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Set new password and revoke all active sessions' })
  async reset(@Body() dto: ResetPasswordDto, @Req() req: Request) {
    return this.recoveryService.resetPassword(dto, this.getMeta(req));
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Post('recovery/otp/send')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Send recovery OTP to verified mobile number' })
  @ApiResponse({ status: 200, type: GenericRecoveryAckView })
  async sendOtp(
    @Body() dto: SendRecoveryOtpDto,
    @Req() req: Request,
  ): Promise<GenericRecoveryAckView> {
    return this.recoveryService.sendRecoveryOtp(dto, this.getMeta(req));
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post('recovery/otp/verify')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Verify recovery OTP and issue single-use reset token' })
  @ApiResponse({ status: 200, type: RecoveryOtpVerifiedView })
  async verifyOtp(
    @Body() dto: VerifyRecoveryOtpDto,
    @Req() req: Request,
  ): Promise<RecoveryOtpVerifiedView> {
    return this.recoveryService.verifyRecoveryOtp(dto, this.getMeta(req));
  }

  @ApiBearerAuth()
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post('change')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Change own password; other sessions are signed out' })
  async change(@CurrentUser() user: AuthenticatedUser, @Body() dto: ChangePasswordDto, @Req() req: Request) {
    return this.recoveryService.changePassword(user, dto, this.getMeta(req));
  }

  @ApiBearerAuth()
  @Get('security-events')
  @ApiOperation({ summary: 'View own password security events' })
  @ApiResponse({ status: 200, type: [PasswordSecurityEventView] })
  async getSecurityEvents(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PasswordSecurityEventView[]> {
    return this.recoveryService.getOwnSecurityEvents(user);
  }
}
