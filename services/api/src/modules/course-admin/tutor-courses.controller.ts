import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser, Roles } from '../../common/decorators/auth.decorators';
import { AuthenticatedUser } from '../identity/interfaces/identity.interfaces';
import { CreateTutorCourseDto, SubmitTutorCourseDto } from './dto/tutor-courses.dto';
import { TutorCoursesService } from './tutor-courses.service';

@ApiTags('Tutor Courses')
@ApiBearerAuth()
@Roles('TUTOR', 'TEACHER')
@Controller('api/v1/tutors/me/courses')
export class TutorCoursesController {
  constructor(private readonly service: TutorCoursesService) {}

  @Get('options')
  @ApiOperation({ summary: 'Return authenticated tutor expertise, education levels, and languages for course creation' })
  options(@CurrentUser() user: AuthenticatedUser) {
    return this.service.options(user.userId);
  }

  @Post()
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @ApiOperation({ summary: 'Create a draft course under the authenticated tutor expertise' })
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateTutorCourseDto) {
    return this.service.createDraft(user.userId, dto);
  }

  @Get(':courseId/review-status')
  @ApiOperation({ summary: 'Review status, changes-requested state and reviewer feedback for an own course' })
  reviewStatus(@CurrentUser() user: AuthenticatedUser, @Param('courseId', ParseUUIDPipe) courseId: string) {
    return this.service.reviewStatus(user.userId, courseId);
  }

  @Post(':courseId/submit')
  @HttpCode(200)
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @ApiOperation({ summary: 'Submit a tutor-owned draft course version for admin approval' })
  submit(
    @CurrentUser() user: AuthenticatedUser,
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @Body() dto: SubmitTutorCourseDto,
  ) {
    return this.service.submitForApproval(user.userId, courseId, dto);
  }
}
