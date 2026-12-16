import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Roles } from '../../common/decorators/auth.decorators';
import { CreateExaminationDto } from '../assessments/dto/assessments.dto';
import { RequirePermissions } from '../authorization/decorators/authorization.decorators';
import { AuthenticatedUser } from '../identity/interfaces/identity.interfaces';
import {
  AdminExaminationAttemptsQueryDto,
  AdminExaminationListQueryDto,
  UpdateAdminExaminationDto,
} from './admin-examinations.dto';
import { AdminExaminationsService } from './admin-examinations.service';

@ApiTags('Admin Examination Management')
@ApiBearerAuth()
@Roles('SUPER_ADMIN', 'ACADEMIC_ADMIN', 'PLATFORM_ADMIN')
@RequirePermissions('academic.manage')
@Controller('api/v1/admin/examinations')
export class AdminExaminationsController {
  constructor(private readonly adminExams: AdminExaminationsService) {}

  @Get('summary')
  @ApiOperation({ summary: 'Get real database-backed examination dashboard summary counts' })
  getSummary(@Query('from') from?: string, @Query('to') to?: string) {
    return this.adminExams.getSummary({ from, to });
  }

  @Get()
  @ApiOperation({ summary: 'List examinations with server-side search, filters, and pagination' })
  listExaminations(@Query() query: AdminExaminationListQueryDto) {
    return this.adminExams.listExaminations(query);
  }

  @Post()
  @ApiOperation({ summary: 'Create a scheduled examination (delegates to AssessmentsService)' })
  createExamination(@Body() dto: CreateExaminationDto, @CurrentUser() actor: AuthenticatedUser) {
    return this.adminExams.createExamination(dto, actor);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get examination details, targets, policy, and audit history' })
  getExaminationDetail(@Param('id', ParseUUIDPipe) id: string) {
    return this.adminExams.getExaminationDetail(id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update examination schedule, title, duration, or passing marks' })
  updateExamination(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateAdminExaminationDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.adminExams.updateExamination(id, dto, actor);
  }

  @Post(':id/publish')
  @ApiOperation({ summary: 'Publish a scheduled examination' })
  publishExamination(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.adminExams.publishExamination(id, actor);
  }

  @Post(':id/cancel')
  @ApiOperation({ summary: 'Cancel an examination' })
  cancelExamination(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.adminExams.cancelExamination(id, actor);
  }

  @Get(':id/monitoring')
  @ApiOperation({ summary: 'Get live server-side attempt monitoring for an examination' })
  getMonitoring(@Param('id', ParseUUIDPipe) id: string) {
    return this.adminExams.getMonitoring(id);
  }

  @Get(':id/attempts')
  @ApiOperation({ summary: 'List examination attempts with server-side pagination and status filter' })
  listAttempts(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: AdminExaminationAttemptsQueryDto,
  ) {
    return this.adminExams.listAttempts(id, query);
  }

  @Get(':id/results')
  @ApiOperation({ summary: 'Get examination evaluation progress, draft/released results, and release history' })
  getResults(@Param('id', ParseUUIDPipe) id: string) {
    return this.adminExams.getResults(id);
  }

  @RequirePermissions('academic.publish')
  @Post(':id/attempts/:attemptId/publish-result')
  @ApiOperation({ summary: 'Publish an evaluated examination attempt result (blocks premature release)' })
  publishAttemptResult(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('attemptId', ParseUUIDPipe) attemptId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.adminExams.publishAttemptResult(id, attemptId, actor);
  }
}
