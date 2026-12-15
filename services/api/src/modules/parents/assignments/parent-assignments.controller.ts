import { Controller, Get, Headers, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { IsIn, IsOptional, IsUUID } from 'class-validator';
import { CurrentUser, Roles } from '../../../common/decorators/auth.decorators';
import { AuthenticatedUser } from '../../identity/interfaces/identity.interfaces';
import {
  PARENT_ASSIGNMENT_GROUPS,
  PARENT_ASSIGNMENT_STATUSES,
  ParentAssignmentGroup,
  ParentAssignmentStatus,
} from './parent-assignment-status';
import { ParentAssignmentsService } from './parent-assignments.service';

export class ParentAssignmentQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  studentId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  courseId?: string;

  @ApiPropertyOptional({ enum: PARENT_ASSIGNMENT_STATUSES })
  @IsOptional()
  @IsIn(PARENT_ASSIGNMENT_STATUSES)
  status?: ParentAssignmentStatus;

  @ApiPropertyOptional({ enum: PARENT_ASSIGNMENT_GROUPS })
  @IsOptional()
  @IsIn(PARENT_ASSIGNMENT_GROUPS)
  group?: ParentAssignmentGroup;
}

/** Read only: there is deliberately no way for a parent to change anything here. */
@ApiTags('Parents, Guardian Consent & Family Accounts')
@ApiBearerAuth()
@Roles('PARENT', 'PLATFORM_ADMIN', 'SUPER_ADMIN')
@Controller('api/v1/parents/me/children')
export class ParentAssignmentsController {
  constructor(private readonly assignments: ParentAssignmentsService) {}

  @Get('assignments')
  @ApiOperation({ summary: 'Assignments of all linked children who share them with this parent' })
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ParentAssignmentQueryDto,
    @Headers('x-request-id') requestId?: string,
  ) {
    return this.assignments.listForParent(user.userId, query, requestId);
  }

  @Get(':studentId/assignments/:assignmentId')
  @ApiOperation({ summary: 'One assignment of a linked child, with the released grade and feedback' })
  detail(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @Param('assignmentId', ParseUUIDPipe) assignmentId: string,
    @Headers('x-request-id') requestId?: string,
  ) {
    return this.assignments.getForParent(user.userId, studentId, assignmentId, requestId);
  }
}
