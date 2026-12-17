import { Body, Controller, Get, Header, Module, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Roles } from '../../common/decorators/auth.decorators';
import { AuthenticatedUser } from '../identity/interfaces/identity.interfaces';
import {
  TutorAddStudentDto,
  TutorRosterQueryDto,
  TutorStudentCandidateQueryDto,
  TutorVerificationListQueryDto,
  TutorVerifyStudentDto,
} from './dto/tutor-roster.dto';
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

  // Bounded views for the tutor dashboard and student list: counts and one page, not every record.
  // Private, per-tutor data: never stored by a browser or shared cache.
  @Get('dashboard/summary')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: 'Dashboard figures: submission counts, oldest pending evaluations, recent activity and enrolments' })
  dashboardSummary(@CurrentUser() user: AuthenticatedUser) {
    return this.service.dashboardSummary(user.userId);
  }

  @Get('students/roster')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: 'One page of the tutor’s students, with search, filters, sort and the figures above the list' })
  roster(@Query() query: TutorRosterQueryDto, @CurrentUser() user: AuthenticatedUser) {
    return this.service.roster(user.userId, query);
  }

  @Get('students/candidates')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: 'Search eligible active students to add to a tutor-assigned course' })
  candidates(@Query() query: TutorStudentCandidateQueryDto, @CurrentUser() user: AuthenticatedUser) {
    return this.service.studentCandidates(user.userId, query);
  }

  @Post('students/add')
  @ApiOperation({ summary: 'Initiate course-link / pending enrolment for an eligible student on a tutor-assigned course' })
  addStudent(@Body() dto: TutorAddStudentDto, @CurrentUser() user: AuthenticatedUser) {
    return this.service.addStudentToCourse(user.userId, dto);
  }

  @Get('students/verifications')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: 'List student verification requests, evidence metadata, and history on tutor-assigned courses' })
  verifications(@Query() query: TutorVerificationListQueryDto, @CurrentUser() user: AuthenticatedUser) {
    return this.service.listVerifications(user.userId, query);
  }

  @Post('students/:enrolmentId/verify')
  @ApiOperation({ summary: 'Approve, reject, or request additional information on a student course verification' })
  verifyStudent(
    @Param('enrolmentId', ParseUUIDPipe) enrolmentId: string,
    @Body() dto: TutorVerifyStudentDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.verifyStudentEnrolment(user.userId, enrolmentId, dto);
  }
}

@Module({ controllers: [TutorWorkspaceController], providers: [TutorWorkspaceService] })
export class TutorWorkspaceModule {}
