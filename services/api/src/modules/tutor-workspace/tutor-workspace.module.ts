import { Controller, Get, Module } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Roles } from '../../common/decorators/auth.decorators';
import { AuthenticatedUser } from '../identity/interfaces/identity.interfaces';
import { TutorWorkspaceService } from './tutor-workspace.service';

// No route takes a tutor or course ID: what is returned follows from who is signed in.
@ApiTags('Tutor Workspace')
@ApiBearerAuth()
@Roles('TUTOR', 'TEACHER')
@Controller('api/v1/tutors/me')
export class TutorWorkspaceController {
  constructor(private readonly service: TutorWorkspaceService) {}

  @Get('courses')
  @ApiOperation({ summary: 'Courses the signed-in tutor is assigned to' })
  courses(@CurrentUser() user: AuthenticatedUser) {
    return this.service.courses(user.userId);
  }

  @Get('students')
  @ApiOperation({ summary: 'Students on those courses, with enrolment date and progress' })
  students(@CurrentUser() user: AuthenticatedUser) {
    return this.service.students(user.userId);
  }
}

@Module({ controllers: [TutorWorkspaceController], providers: [TutorWorkspaceService] })
export class TutorWorkspaceModule {}
