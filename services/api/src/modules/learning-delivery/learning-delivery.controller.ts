import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Roles } from '../../common/decorators/auth.decorators';
import { AuthenticatedUser } from '../identity/interfaces/identity.interfaces';
import {
  CompleteLessonDto,
  HeartbeatLessonDto,
  StartLessonDto,
  SyncProgressBatchDto,
} from './dto/learning-delivery.dto';
import { LearningDeliveryService } from './learning-delivery.service';

@ApiTags('Student Learning Delivery & Progress')
@ApiBearerAuth()
@Controller('api/v1/learning')
export class LearningDeliveryController {
  constructor(private readonly learningDeliveryService: LearningDeliveryService) {}

  // ---------------------------------------------------------------------------
  // Course Learning
  // ---------------------------------------------------------------------------

  @Get('courses')
  @ApiOperation({ summary: 'List enrolled courses with learning progress summary' })
  listEnrolledCourses(@CurrentUser() user: AuthenticatedUser) {
    return this.learningDeliveryService.listEnrolledCourses(user);
  }

  @Get('courses/:courseId')
  @ApiOperation({ summary: 'Get enrolled course learning overview' })
  getCourseOverview(
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.learningDeliveryService.getCourseLearningOverview(courseId, user);
  }

  @Get('courses/:courseId/outline')
  @ApiOperation({ summary: 'Get course modules and lessons with student completion status' })
  getCourseOutline(
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.learningDeliveryService.getCourseOutline(courseId, user);
  }

  @Get('courses/:courseId/continue')
  @ApiOperation({ summary: 'Get Continue Learning resume lesson, video position, and document page' })
  continueCourse(
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.learningDeliveryService.continueCourse(courseId, user);
  }

  // ---------------------------------------------------------------------------
  // Lesson Delivery
  // ---------------------------------------------------------------------------

  @Get('lessons/:lessonId')
  @ApiOperation({ summary: 'Get lesson player payload, blocks, signed resources, and saved progress' })
  getLesson(
    @Param('lessonId', ParseUUIDPipe) lessonId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.learningDeliveryService.getLessonForDelivery(lessonId, user);
  }

  @Post('lessons/:lessonId/start')
  @ApiOperation({ summary: 'Mark a lesson as started for the authenticated student' })
  startLesson(
    @Param('lessonId', ParseUUIDPipe) lessonId: string,
    @Body() dto: StartLessonDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.learningDeliveryService.startLesson(lessonId, dto, user);
  }

  @Post('lessons/:lessonId/heartbeat')
  @ApiOperation({ summary: 'Record throttled video/document heartbeat with anti-seek-farming validation' })
  heartbeatLesson(
    @Param('lessonId', ParseUUIDPipe) lessonId: string,
    @Body() dto: HeartbeatLessonDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.learningDeliveryService.heartbeatLesson(lessonId, dto, user);
  }

  @Post('lessons/:lessonId/complete')
  @ApiOperation({ summary: 'Complete a lesson after server-side threshold/confirmation validation' })
  completeLesson(
    @Param('lessonId', ParseUUIDPipe) lessonId: string,
    @Body() dto: CompleteLessonDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.learningDeliveryService.completeLesson(lessonId, dto, user);
  }

  @Get('lessons/:lessonId/resources')
  @ApiOperation({ summary: 'Get expiring signed resource URLs for an enrolled lesson' })
  getLessonResources(
    @Param('lessonId', ParseUUIDPipe) lessonId: string,
    @Query('deviceId') deviceId: string | undefined,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.learningDeliveryService.getLessonResourcesForDelivery(lessonId, user, deviceId);
  }

  // ---------------------------------------------------------------------------
  // Progress & Multi-Device Sync
  // ---------------------------------------------------------------------------

  @Get('progress/courses/:courseId')
  @ApiOperation({ summary: 'Get student progress for a specific course' })
  getCourseProgress(
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.learningDeliveryService.getCourseProgress(courseId, user);
  }

  @Get('progress/lessons/:lessonId')
  @ApiOperation({ summary: 'Get student progress for a specific lesson' })
  getLessonProgress(
    @Param('lessonId', ParseUUIDPipe) lessonId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.learningDeliveryService.getLessonProgress(lessonId, user);
  }

  @Get('progress/summary')
  @ApiOperation({ summary: 'Get overall student learning progress summary' })
  getProgressSummary(@CurrentUser() user: AuthenticatedUser) {
    return this.learningDeliveryService.getProgressSummary(user);
  }

  @Post('progress/sync')
  @ApiOperation({ summary: 'Synchronise offline/multi-device learning progress events idempotently' })
  syncProgressBatch(
    @Body() dto: SyncProgressBatchDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.learningDeliveryService.syncProgressBatch(dto, user);
  }

  // ---------------------------------------------------------------------------
  // History, Tutor Aggregate & Parent View
  // ---------------------------------------------------------------------------

  @Get('history')
  @ApiOperation({ summary: 'Get student learning event history' })
  getHistory(@CurrentUser() user: AuthenticatedUser) {
    return this.learningDeliveryService.getLearningHistory(user);
  }

  @Get('recently-accessed')
  @ApiOperation({ summary: 'Get recently accessed lessons for Continue Learning' })
  getRecentlyAccessed(@CurrentUser() user: AuthenticatedUser) {
    return this.learningDeliveryService.getRecentlyAccessed(user);
  }

  @Get('tutor/courses/:courseId/progress')
  @Roles('TUTOR', 'TEACHER', 'ACADEMIC_MANAGER', 'PLATFORM_ADMIN', 'SUPER_ADMIN')
  @ApiOperation({ summary: 'Get aggregate learner progress for an assigned tutor course' })
  getTutorCourseAggregate(
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.learningDeliveryService.getTutorCourseProgressAggregate(courseId, user);
  }

  @Get('parent/students/:studentId/progress')
  @Roles('PARENT', 'PLATFORM_ADMIN', 'SUPER_ADMIN')
  @ApiOperation({ summary: 'Get read-only learning progress for an authorised linked child' })
  getParentChildProgress(
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.learningDeliveryService.getParentChildProgressSummary(studentId, user);
  }
}
