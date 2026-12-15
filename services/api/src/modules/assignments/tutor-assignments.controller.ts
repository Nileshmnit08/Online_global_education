import { Controller, Get, ParseUUIDPipe, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Roles } from '../../common/decorators/auth.decorators';
import { AuthenticatedUser } from '../identity/interfaces/identity.interfaces';
import { TutorAssignmentsService } from './tutor-assignments.service';

@ApiTags('Tutor Assignments')
@ApiBearerAuth()
@Roles('TUTOR', 'TEACHER')
@Controller('api/v1/tutors/me/assignments')
export class TutorAssignmentsController {
  constructor(private readonly service: TutorAssignmentsService) {}

  @Get('overview')
  @ApiOperation({ summary: 'Dashboard totals and per-assignment recipient progress for the authenticated tutor' })
  overview(@CurrentUser() user: AuthenticatedUser) {
    return this.service.overview(user.userId);
  }

  @Get('options')
  @ApiOperation({ summary: 'Subjects and courses the authenticated tutor may assign under' })
  options(@CurrentUser() user: AuthenticatedUser) {
    return this.service.options(user.userId);
  }

  @Get('eligible-students')
  @ApiOperation({ summary: 'Students enrolled on courses the authenticated tutor teaches' })
  eligible(
    @CurrentUser() user: AuthenticatedUser,
    @Query('courseId', new ParseUUIDPipe({ optional: true })) courseId?: string,
    @Query('search') search?: string,
  ) {
    return this.service.eligibleStudents(user.userId, courseId, search?.slice(0, 80));
  }
}
