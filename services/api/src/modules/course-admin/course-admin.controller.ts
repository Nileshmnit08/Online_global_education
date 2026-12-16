import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Roles } from '../../common/decorators/auth.decorators';
import { AuthenticatedUser } from '../identity/interfaces/identity.interfaces';
import { CourseAdminService } from './course-admin.service';
import {
  AdminCourseListQueryDto,
  CourseEnrolmentsQueryDto,
  CreateAdminCourseDto,
  CreateCatalogueLevelDto,
  CreateCatalogueSubjectDto,
  UpdateAdminCourseDto,
} from './dto/course-admin.dto';

@ApiTags('Admin Course Management')
@ApiBearerAuth()
@Roles('SUPER_ADMIN', 'PLATFORM_ADMIN', 'ACADEMIC_ADMIN')
@Controller('api/v1/admin/courses')
export class CourseAdminController {
  constructor(private readonly service: CourseAdminService) {}

  @Get('summary')
  @ApiOperation({ summary: 'Dashboard counts and recent course activity' })
  summary() {
    return this.service.summary();
  }

  @Get('options')
  @ApiOperation({ summary: 'Subjects, levels, pathways and tutors for the course form' })
  options() {
    return this.service.options();
  }

  @Get('tutors')
  @ApiOperation({ summary: 'Tutors who may be assigned, with expertise, services, courses and availability' })
  assignableTutors() {
    return this.service.assignableTutors();
  }

  @Post('subjects')
  createSubject(@Body() dto: CreateCatalogueSubjectDto, @CurrentUser() user: AuthenticatedUser) {
    return this.service.createSubject(user.userId, dto);
  }

  @Post('levels')
  createLevel(@Body() dto: CreateCatalogueLevelDto, @CurrentUser() user: AuthenticatedUser) {
    return this.service.createLevel(user.userId, dto);
  }

  @Get()
  @ApiOperation({ summary: 'List courses in every publication status' })
  list(@Query() query: AdminCourseListQueryDto) {
    return this.service.list(query);
  }

  @Get(':courseId')
  @ApiOperation({ summary: 'Course with its working curriculum and publish readiness' })
  detail(@Param('courseId', ParseUUIDPipe) courseId: string) {
    return this.service.detail(courseId);
  }

  @Get(':courseId/enrolments')
  @ApiOperation({ summary: 'Enrolment records for a course' })
  enrolments(@Param('courseId', ParseUUIDPipe) courseId: string, @Query() query: CourseEnrolmentsQueryDto) {
    return this.service.enrolments(courseId, query);
  }

  @Get(':courseId/activity')
  @ApiOperation({ summary: 'Audit activity history for a course and its versions' })
  activity(@Param('courseId', ParseUUIDPipe) courseId: string) {
    return this.service.activity(courseId);
  }

  @Post()
  create(@Body() dto: CreateAdminCourseDto, @CurrentUser() user: AuthenticatedUser) {
    return this.service.create(user.userId, dto);
  }

  @Put(':courseId')
  update(
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @Body() dto: UpdateAdminCourseDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.update(user.userId, courseId, dto);
  }

  @Post(':courseId/publish')
  @HttpCode(200)
  publish(@Param('courseId', ParseUUIDPipe) courseId: string, @CurrentUser() user: AuthenticatedUser) {
    return this.service.publish(user.userId, courseId);
  }

  @Post(':courseId/unpublish')
  @HttpCode(200)
  unpublish(@Param('courseId', ParseUUIDPipe) courseId: string, @CurrentUser() user: AuthenticatedUser) {
    return this.service.unpublish(user.userId, courseId);
  }

  @Post(':courseId/archive')
  @HttpCode(200)
  archive(@Param('courseId', ParseUUIDPipe) courseId: string, @CurrentUser() user: AuthenticatedUser) {
    return this.service.archive(user.userId, courseId);
  }
}
