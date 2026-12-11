import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/auth.decorators';
import { RequirePermissions } from '../authorization/decorators/authorization.decorators';
import { AuthenticatedUser } from '../identity/interfaces/identity.interfaces';
import {
  AdminCreateEnrolmentDto,
  EnrolmentSearchQueryDto,
  RejectEnrolmentDto,
  TransferStudentDto,
} from './dto/enrolment.dto';
import { EnrolmentService } from './enrolment.service';

@ApiTags('Admin & Institution Enrolments')
@ApiBearerAuth()
@Controller('api/v1/admin/enrolments')
export class AdminEnrolmentController {
  constructor(private readonly enrolmentService: EnrolmentService) {}

  @RequirePermissions('enrolment.manage')
  @Post()
  @ApiOperation({ summary: 'Create administrative or institution-managed enrolment' })
  adminCreateEnrolment(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: AdminCreateEnrolmentDto,
    @Headers('x-institution-id') actorInstitutionId?: string,
  ) {
    return this.enrolmentService.adminCreateEnrolment(
      actor,
      dto,
      actorInstitutionId ?? null,
    );
  }

  @RequirePermissions('enrolment.approve')
  @Put(':id/approve')
  @ApiOperation({ summary: 'Approve pending student enrolment' })
  approveEnrolment(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('x-institution-id') actorInstitutionId?: string,
  ) {
    return this.enrolmentService.approveEnrolment(
      actor,
      id,
      actorInstitutionId ?? null,
    );
  }

  @RequirePermissions('enrolment.approve')
  @Put(':id/reject')
  @ApiOperation({ summary: 'Reject pending student enrolment' })
  rejectEnrolment(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RejectEnrolmentDto,
    @Headers('x-institution-id') actorInstitutionId?: string,
  ) {
    return this.enrolmentService.rejectEnrolment(
      actor,
      id,
      dto,
      actorInstitutionId ?? null,
    );
  }

  @RequirePermissions('enrolment.manage')
  @Post(':id/transfer')
  @ApiOperation({ summary: 'Transfer student between classes/cohorts' })
  transferStudent(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: TransferStudentDto,
    @Headers('x-institution-id') actorInstitutionId?: string,
  ) {
    return this.enrolmentService.transferStudent(
      actor,
      id,
      dto,
      actorInstitutionId ?? null,
    );
  }

  @RequirePermissions('enrolment.manage')
  @Get()
  @ApiOperation({ summary: 'Search enrolments within authorised institution scope' })
  searchEnrolments(
    @CurrentUser() actor: AuthenticatedUser,
    @Query() query: EnrolmentSearchQueryDto,
    @Headers('x-institution-id') actorInstitutionId?: string,
  ) {
    return this.enrolmentService.searchEnrolments(
      actor,
      query,
      actorInstitutionId ?? null,
    );
  }
}
