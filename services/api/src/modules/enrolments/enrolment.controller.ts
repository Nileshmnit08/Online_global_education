import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Public, Roles } from '../../common/decorators/auth.decorators';
import { AuthenticatedUser } from '../identity/interfaces/identity.interfaces';
import {
  AvailableSubjectsQueryDto,
  CreateEnrolmentDto,
  RegisterCourseDto,
  SelectSubjectsDto,
} from './dto/enrolment.dto';
import { EnrolmentService } from './enrolment.service';

/** Who may register for a course. Tutors learn on their own account; staff keep prerequisite overrides. */
const COURSE_REGISTRANTS = ['STUDENT', 'TUTOR', 'TEACHER', 'ACADEMIC_MANAGER', 'PLATFORM_ADMIN', 'SUPER_ADMIN'];

@ApiTags('Student Enrolments')
@Controller('api/v1')
export class EnrolmentController {
  constructor(private readonly enrolmentService: EnrolmentService) {}

  @Public()
  @Get('academic/available-subjects')
  @ApiOperation({ summary: 'List eligible subjects for an education level/curriculum' })
  getAvailableSubjects(@Query() query: AvailableSubjectsQueryDto) {
    return this.enrolmentService.getAvailableSubjects(query);
  }

  @ApiBearerAuth()
  @Post('enrolments')
  @ApiOperation({ summary: 'Create student enrolment request' })
  createEnrolment(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateEnrolmentDto,
  ) {
    return this.enrolmentService.createStudentEnrolmentRequest(user, dto);
  }

  @ApiBearerAuth()
  @Get('enrolments/me')
  @ApiOperation({ summary: 'Get own academic enrolments' })
  getMyEnrolments(@CurrentUser() user: AuthenticatedUser) {
    return this.enrolmentService.getMyEnrolments(user.userId);
  }

  @ApiBearerAuth()
  @Get('enrolments/me/courses')
  @ApiOperation({ summary: 'List own registered courses' })
  getMyCourses(@CurrentUser() user: AuthenticatedUser) {
    return this.enrolmentService.getMyCourses(user.userId);
  }

  @ApiBearerAuth()
  @Post('enrolments/courses')
  @Roles(...COURSE_REGISTRANTS)
  @ApiOperation({ summary: 'Register directly for a published course' })
  registerCourse(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: RegisterCourseDto,
  ) {
    return this.enrolmentService.registerForCourse(user, dto);
  }

  @ApiBearerAuth()
  @Post('enrolments/courses/:id/cancel')
  @Roles(...COURSE_REGISTRANTS)
  @ApiOperation({ summary: 'Cancel your own direct course enrolment' })
  cancelCourse(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.enrolmentService.cancelCourseRegistration(user, id);
  }

  @ApiBearerAuth()
  @Get('enrolments/:id')
  @ApiOperation({ summary: 'Get enrolment details (student, verified parent, or admin)' })
  getEnrolment(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('x-institution-id') actorInstitutionId?: string,
  ) {
    return this.enrolmentService.getEnrolmentDetails(
      user,
      id,
      actorInstitutionId ?? null,
    );
  }

  @ApiBearerAuth()
  @Post('enrolments/:id/subjects')
  @ApiOperation({ summary: 'Select mandatory and elective subjects for an enrolment' })
  selectSubjects(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SelectSubjectsDto,
  ) {
    return this.enrolmentService.selectSubjects(user, id, dto);
  }
}
