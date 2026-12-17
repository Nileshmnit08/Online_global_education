import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../common/decorators/auth.decorators';
import { RequirePermissions } from '../authorization/decorators/authorization.decorators';
import {
  AdminAssignmentAnalyticsQueryDto,
  AdminAssignmentListQueryDto,
  AdminSubmissionListQueryDto,
} from './admin-assignments.dto';
import { AdminAssignmentsService } from './admin-assignments.service';

@ApiTags('Admin Assignment Management')
@ApiBearerAuth()
@Roles('SUPER_ADMIN', 'ACADEMIC_ADMIN', 'PLATFORM_ADMIN')
@RequirePermissions('academic.manage')
@Controller('api/v1/admin/assignments')
export class AdminAssignmentsController {
  constructor(private readonly adminAssignments: AdminAssignmentsService) {}

  @Get('summary')
  @ApiOperation({ summary: 'Get real database-backed assignment dashboard summary metrics' })
  getSummary(@Query('from') from?: string, @Query('to') to?: string) {
    return this.adminAssignments.getSummary({ from, to });
  }

  @Get('analytics')
  @ApiOperation({ summary: 'Get academic assignment analytics (published and targeted assignments only)' })
  getAnalytics(@Query() query: AdminAssignmentAnalyticsQueryDto) {
    return this.adminAssignments.getAnalytics(query);
  }

  @Get('submissions')
  @ApiOperation({ summary: 'List student submissions across assignments with server-side pagination' })
  listAllSubmissions(
    @Query() query: AdminSubmissionListQueryDto,
    @Query('assignmentId') assignmentId?: string,
  ) {
    return this.adminAssignments.listAllSubmissions(query, assignmentId);
  }

  @Get()
  @ApiOperation({ summary: 'List assignments with server-side search, filters, and pagination' })
  listAssignments(@Query() query: AdminAssignmentListQueryDto) {
    return this.adminAssignments.listAssignments(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get assignment details, instructions, targets, metrics, and audit history' })
  getAssignmentDetail(@Param('id', ParseUUIDPipe) id: string) {
    return this.adminAssignments.getAssignmentDetail(id);
  }

  @Get(':id/submissions')
  @ApiOperation({ summary: 'Monitor student submissions for an assignment with server-side pagination' })
  listSubmissions(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: AdminSubmissionListQueryDto,
  ) {
    return this.adminAssignments.listSubmissions(id, query);
  }

  @Get(':id/submissions/:submissionId')
  @ApiOperation({ summary: 'Read-only view of a student submission (excludes internal private notes)' })
  getSubmissionDetail(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('submissionId', ParseUUIDPipe) submissionId: string,
  ) {
    return this.adminAssignments.getSubmissionDetail(id, submissionId);
  }
}
