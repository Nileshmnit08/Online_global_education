import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Roles } from '../../common/decorators/auth.decorators';
import { AuthenticatedUser } from '../identity/interfaces/identity.interfaces';
import {
  AnalyticsFilterQueryDto,
  ConfigureWeightsDto,
  RecalculateAnalyticsDto,
  TutorProgressQueryDto,
} from './dto/learning-analytics.dto';
import { LearningAnalyticsService } from './learning-analytics.service';

@ApiTags('Learning Analytics & Progress Intelligence')
@ApiBearerAuth()
@Controller('api/v1/analytics')
export class LearningAnalyticsController {
  constructor(private readonly analyticsService: LearningAnalyticsService) {}

  // ---------------------------------------------------------------------------
  // Student Analytics APIs
  // ---------------------------------------------------------------------------

  @Get('students/me/overview')
  @ApiOperation({ summary: 'Get authenticated student performance overview & KPIs' })
  getMyOverview(
    @Query() query: AnalyticsFilterQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.analyticsService.getStudentOverview(user.userId, query);
  }

  @Get('students/me/subjects')
  @ApiOperation({ summary: 'Get subject-wise performance breakdown for student' })
  getMySubjects(@CurrentUser() user: AuthenticatedUser) {
    return this.analyticsService.getStudentSubjectAnalytics(user.userId);
  }

  @Get('students/me/topics')
  @ApiOperation({ summary: 'Get topic-wise learning analysis for student' })
  getMyTopics(@CurrentUser() user: AuthenticatedUser) {
    return this.analyticsService.getStudentTopicAnalytics(user.userId);
  }

  @Get('students/me/assignments')
  @ApiOperation({ summary: 'Get student assignment submission and score analytics' })
  getMyAssignments(@CurrentUser() user: AuthenticatedUser) {
    return this.analyticsService.getStudentAssignmentAnalytics(user.userId);
  }

  @Get('students/me/examinations')
  @ApiOperation({ summary: 'Get student examination analytics (formal vs practice separated)' })
  getMyExaminations(
    @Query() query: AnalyticsFilterQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.analyticsService.getStudentExaminationAnalytics(
      user.userId,
      query.assessmentType ?? 'FORMAL_EXAM',
    );
  }

  @Get('students/me/engagement')
  @ApiOperation({ summary: 'Get validated student engagement & active study consistency' })
  getMyEngagement(@CurrentUser() user: AuthenticatedUser) {
    return this.analyticsService.getStudentEngagementAnalytics(user.userId);
  }

  @Get('students/me/recommendations')
  @ApiOperation({ summary: 'Get explainable rules-based learning recommendations' })
  getMyRecommendations(@CurrentUser() user: AuthenticatedUser) {
    return this.analyticsService.getStudentRecommendations(user.userId);
  }

  // ---------------------------------------------------------------------------
  // Parent Analytics APIs
  // ---------------------------------------------------------------------------

  @Get('parents/me/children/:studentId/overview')
  @Roles('PARENT', 'PLATFORM_ADMIN', 'SUPER_ADMIN')
  @ApiOperation({ summary: 'Get authorised child overall academic performance overview' })
  getParentChildOverview(
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.analyticsService.getParentChildOverview(studentId, user);
  }

  @Get('parents/me/children/:studentId/subjects')
  @Roles('PARENT', 'PLATFORM_ADMIN', 'SUPER_ADMIN')
  @ApiOperation({ summary: 'Get authorised child subject-wise performance' })
  getParentChildSubjects(
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.analyticsService.getParentChildSubjects(studentId, user);
  }

  @Get('parents/me/children/:studentId/progress')
  @Roles('PARENT', 'PLATFORM_ADMIN', 'SUPER_ADMIN')
  @ApiOperation({ summary: 'Get authorised child consolidated progress summary' })
  getParentChildProgress(
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.analyticsService.getParentChildProgress(studentId, user);
  }

  // ---------------------------------------------------------------------------
  // Tutor Analytics APIs
  // ---------------------------------------------------------------------------

  @Get('tutors/me/students')
  @Roles('TUTOR', 'TEACHER', 'ACADEMIC_MANAGER', 'PLATFORM_ADMIN', 'SUPER_ADMIN')
  @ApiOperation({ summary: 'List performance overviews for students assigned to tutor' })
  getTutorStudents(@CurrentUser() user: AuthenticatedUser) {
    return this.analyticsService.getTutorStudentsSummary(user);
  }

  @Get('tutors/me/progress')
  @Header('Cache-Control', 'private, no-store')
  @Roles('TUTOR', 'TEACHER', 'ACADEMIC_MANAGER', 'PLATFORM_ADMIN', 'SUPER_ADMIN')
  @ApiOperation({ summary: 'One page of the tutor’s students with category, performance score and completion' })
  getTutorProgress(@Query() query: TutorProgressQueryDto, @CurrentUser() user: AuthenticatedUser) {
    return this.analyticsService.getTutorProgressPage(user, query);
  }

  @Get('tutors/me/course-learners')
  @Roles('TUTOR', 'TEACHER', 'ACADEMIC_MANAGER', 'PLATFORM_ADMIN', 'SUPER_ADMIN')
  @ApiOperation({ summary: 'Learner count and student ids for each of the tutor’s assigned courses' })
  getTutorCourseLearners(@CurrentUser() user: AuthenticatedUser) {
    return this.analyticsService.getTutorCourseLearners(user);
  }

  @Get('tutors/me/courses/:courseId')
  @Roles('TUTOR', 'TEACHER', 'ACADEMIC_MANAGER', 'PLATFORM_ADMIN', 'SUPER_ADMIN')
  @ApiOperation({ summary: 'Get course-level analytics for tutor-assigned course' })
  getTutorCourse(
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.analyticsService.getTutorCourseAnalytics(courseId, user);
  }

  @Get('tutors/me/students/:studentId')
  @Roles('TUTOR', 'TEACHER', 'ACADEMIC_MANAGER', 'PLATFORM_ADMIN', 'SUPER_ADMIN')
  @ApiOperation({ summary: 'Get drill-down analytics for an assigned student' })
  getTutorStudentDetail(
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.analyticsService.getTutorStudentDetail(studentId, user);
  }

  // ---------------------------------------------------------------------------
  // Admin & Calculation APIs
  // ---------------------------------------------------------------------------

  @Get('admin/institutions/:institutionId/overview')
  @Roles('INSTITUTION_ADMIN', 'ACADEMIC_MANAGER', 'PLATFORM_ADMIN', 'SUPER_ADMIN')
  @ApiOperation({ summary: 'Get institution-wide analytics overview with tenant isolation' })
  getAdminInstitutionOverview(
    @Param('institutionId', ParseUUIDPipe) institutionId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.analyticsService.getAdminInstitutionOverview(institutionId, user);
  }

  @Put('admin/weights')
  @Roles('ACADEMIC_MANAGER', 'PLATFORM_ADMIN', 'SUPER_ADMIN')
  @ApiOperation({ summary: 'Configure composite KPI weights (must sum to 100%)' })
  configureWeights(@Body() dto: ConfigureWeightsDto, @CurrentUser() user: AuthenticatedUser) {
    return this.analyticsService.configureWeights(dto, user);
  }

  @Post('recalculate')
  @Roles('ACADEMIC_MANAGER', 'PLATFORM_ADMIN', 'SUPER_ADMIN', 'INSTITUTION_ADMIN')
  @ApiOperation({ summary: 'Trigger idempotent analytics snapshot recalculation' })
  recalculate(@Body() dto: RecalculateAnalyticsDto, @CurrentUser() user: AuthenticatedUser) {
    return this.analyticsService.recalculateAnalytics(dto, user);
  }

  @Get('calculation-runs/:runId')
  @Roles('ACADEMIC_MANAGER', 'PLATFORM_ADMIN', 'SUPER_ADMIN', 'INSTITUTION_ADMIN')
  @ApiOperation({ summary: 'Get status of an analytics calculation run' })
  getCalculationRun(
    @Param('runId', ParseUUIDPipe) runId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.analyticsService.getCalculationRun(runId, user);
  }
}
