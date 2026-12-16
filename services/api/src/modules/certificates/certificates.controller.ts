import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { CurrentUser, Public, Roles } from '../../common/decorators/auth.decorators';
import { AuthenticatedUser } from '../identity/interfaces/identity.interfaces';
import { CertificatesService } from './certificates.service';
import { AdminCertificateQueryDto, RevokeCertificateDto, SaveCertificateRuleDto } from './dto/certificates.dto';

// The student is always the signed-in user; no route accepts a student id.
@ApiTags('Certificates and Achievements')
@ApiBearerAuth()
@Controller('api/v1/students/me')
export class StudentCertificatesController {
  constructor(private readonly service: CertificatesService) {}

  @Get('achievements')
  achievements(@CurrentUser() user: AuthenticatedUser) {
    return this.service.achievements(user.userId);
  }

  @Get('certificates')
  @ApiOperation({ summary: 'Own certificates, and what is still needed for the others' })
  overview(@CurrentUser() user: AuthenticatedUser) {
    return this.service.overview(user.userId);
  }

  @Post('certificates/courses/:courseId')
  @HttpCode(200)
  @ApiOperation({ summary: 'Issue the certificate for a course, if the server finds it earned' })
  claim(@Param('courseId', ParseUUIDPipe) courseId: string, @CurrentUser() user: AuthenticatedUser) {
    return this.service.claim(user.userId, courseId);
  }

  @Get('certificates/:certificateId')
  get(@Param('certificateId', ParseUUIDPipe) certificateId: string, @CurrentUser() user: AuthenticatedUser) {
    return this.service.getOwn(user.userId, certificateId);
  }

  @Get('certificates/:certificateId/pdf')
  async pdf(
    @Param('certificateId', ParseUUIDPipe) certificateId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Res() res: Response,
  ) {
    const { pdf, filename } = await this.service.downloadOwn(user.userId, certificateId);
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'private, no-store',
    });
    res.send(pdf);
  }
}

@ApiTags('Certificates and Achievements')
@Controller('api/v1/certificates')
export class CertificateVerificationController {
  constructor(private readonly service: CertificatesService) {}

  @Public()
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  @Get('verify/:certificateNumber')
  @ApiOperation({ summary: 'Check a certificate by its number (public, minimal details)' })
  verify(@Param('certificateNumber') certificateNumber: string) {
    return this.service.verify(certificateNumber.slice(0, 64));
  }
}

@ApiTags('Admin Certificates')
@ApiBearerAuth()
@Roles('SUPER_ADMIN', 'PLATFORM_ADMIN', 'ACADEMIC_ADMIN')
@Controller('api/v1/admin/certificates')
export class AdminCertificatesController {
  constructor(private readonly service: CertificatesService) {}

  @Get()
  list(@Query() query: AdminCertificateQueryDto) {
    return this.service.list(query);
  }

  @Get('rules')
  rules() {
    return this.service.listRules();
  }

  @Put('rules/:courseId')
  saveRule(
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @Body() dto: SaveCertificateRuleDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.saveRule(courseId, user.userId, dto);
  }

  @Get(':certificateId')
  detail(@Param('certificateId', ParseUUIDPipe) certificateId: string) {
    return this.service.detail(certificateId);
  }

  @Post(':certificateId/revoke')
  @HttpCode(200)
  revoke(
    @Param('certificateId', ParseUUIDPipe) certificateId: string,
    @Body() dto: RevokeCertificateDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.revoke(certificateId, user.userId, dto.reason);
  }
}
