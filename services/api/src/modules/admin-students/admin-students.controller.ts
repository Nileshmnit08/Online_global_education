import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Roles } from '../../common/decorators/auth.decorators';
import { RequirePermissions } from '../authorization/decorators/authorization.decorators';
import { AuthenticatedUser } from '../identity/interfaces/identity.interfaces';
import {
  AdminEnrollStudentDto,
  AdminStudentListQueryDto,
  LinkParentDto,
  RevokeParentLinkDto,
  WithdrawEnrollmentDto,
} from './admin-students.dto';
import { AdminStudentsService } from './admin-students.service';

@ApiTags('Admin Student Management')
@ApiBearerAuth()
@Roles('SUPER_ADMIN', 'OPERATIONS_ADMIN', 'ACADEMIC_ADMIN', 'PLATFORM_ADMIN')
@Controller('api/v1/admin/students')
export class AdminStudentsController {
  constructor(private readonly students: AdminStudentsService) {}

  @RequirePermissions('student.view')
  @Get('summary')
  @ApiOperation({ summary: 'Get student directory summary counts' })
  getSummary() {
    return this.students.getSummary();
  }

  @RequirePermissions('student.view')
  @Get()
  @ApiOperation({ summary: 'Search and filter student directory with pagination' })
  listStudents(@Query() query: AdminStudentListQueryDto) {
    return this.students.listStudents(query);
  }

  @RequirePermissions('student.view')
  @Get(':id/overview')
  @ApiOperation({ summary: 'Get student profile, guardian relationships, class history, and account activity' })
  getStudentOverview(@Param('id', ParseUUIDPipe) id: string) {
    return this.students.getStudentOverview(id);
  }

  @Roles('SUPER_ADMIN', 'OPERATIONS_ADMIN', 'PLATFORM_ADMIN')
  @RequirePermissions('student.view')
  @Post(':id/parents')
  @ApiOperation({ summary: 'Link a verified parent user to a student' })
  linkParent(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: LinkParentDto,
  ) {
    return this.students.linkParent(actor.userId, id, dto);
  }

  @Roles('SUPER_ADMIN', 'OPERATIONS_ADMIN', 'PLATFORM_ADMIN')
  @RequirePermissions('student.view')
  @Post(':id/parents/:relationshipId/revoke')
  @ApiOperation({ summary: 'Revoke a parent-student relationship while preserving history' })
  revokeParentLink(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('relationshipId', ParseUUIDPipe) relationshipId: string,
    @Body() dto: RevokeParentLinkDto,
  ) {
    return this.students.revokeParentLink(actor.userId, id, relationshipId, dto);
  }

  @RequirePermissions('enrolment.manage')
  @Post(':id/enrolments')
  @ApiOperation({ summary: 'Enroll a student in a published course' })
  enrollInCourse(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AdminEnrollStudentDto,
  ) {
    return this.students.enrollInCourse(actor.userId, id, dto);
  }

  @RequirePermissions('enrolment.manage')
  @Post(':id/enrolments/:enrolmentId/withdraw')
  @ApiOperation({ summary: 'Withdraw a student course enrollment while preserving academic history' })
  withdrawFromCourse(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('enrolmentId', ParseUUIDPipe) enrolmentId: string,
    @Body() dto: WithdrawEnrollmentDto,
  ) {
    return this.students.withdrawFromCourse(actor.userId, id, enrolmentId, dto);
  }
}
