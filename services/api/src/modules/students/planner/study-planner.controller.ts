import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from '../../../common/decorators/auth.decorators';
import { AuthenticatedUser } from '../../identity/interfaces/identity.interfaces';
import {
  ActivityHistoryQueryDto,
  CreateLearningGoalDto,
  CreateStudyActivityDto,
  RecordManualStudySessionDto,
  StartStudySessionDto,
  StopStudySessionDto,
  StudyPlanQueryDto,
  UpdateLearningGoalDto,
  UpdateStudyActivityDto,
  UpdateStudyRemindersDto,
} from './study-planner.dto';
import { StudyPlannerService } from './study-planner.service';

@ApiTags('Student Study Planner & Learning Goals')
@ApiBearerAuth()
@Controller('api/v1/students/me')
export class StudyPlannerController {
  constructor(private readonly plannerService: StudyPlannerService) {}

  @Get('study-plan')
  @ApiOperation({ summary: 'Retrieve daily, weekly, or monthly student study plan' })
  getStudyPlan(@CurrentUser() user: AuthenticatedUser, @Query() query: StudyPlanQueryDto) {
    return this.plannerService.getStudyPlan(user.userId, query);
  }

  @Post('study-activities')
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  @ApiOperation({ summary: 'Create a planned study activity' })
  createStudyActivity(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateStudyActivityDto,
  ) {
    return this.plannerService.createStudyActivity(user.userId, dto);
  }

  @Put('study-activities/:id')
  @ApiOperation({ summary: 'Update or reschedule a study activity' })
  updateStudyActivity(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateStudyActivityDto,
  ) {
    return this.plannerService.updateStudyActivity(user.userId, id, dto);
  }

  @Post('study-activities/:id/complete')
  @ApiOperation({ summary: 'Mark a study activity completed' })
  completeStudyActivity(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.plannerService.completeStudyActivity(user.userId, id);
  }

  @Post('study-activities/:id/skip')
  @ApiOperation({ summary: 'Skip a study activity without counting completion' })
  skipStudyActivity(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.plannerService.skipStudyActivity(user.userId, id);
  }

  @Get('learning-goals')
  @ApiOperation({ summary: 'List personal learning goals' })
  listLearningGoals(@CurrentUser() user: AuthenticatedUser) {
    return this.plannerService.listLearningGoals(user.userId);
  }

  @Post('learning-goals')
  @ApiOperation({ summary: 'Create a personal learning goal' })
  createLearningGoal(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateLearningGoalDto,
  ) {
    return this.plannerService.createLearningGoal(user.userId, dto);
  }

  @Put('learning-goals/:id')
  @ApiOperation({ summary: 'Update progress or target of a personal learning goal' })
  updateLearningGoal(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateLearningGoalDto,
  ) {
    return this.plannerService.updateLearningGoal(user.userId, id, dto);
  }

  @Get('study-sessions')
  @ApiOperation({ summary: 'Get study session history' })
  listStudySessions(@CurrentUser() user: AuthenticatedUser) {
    return this.plannerService.listStudySessions(user.userId);
  }

  @Post('study-sessions/start')
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @ApiOperation({ summary: 'Start a live study timer session (prevents overlap)' })
  startStudySession(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: StartStudySessionDto,
  ) {
    return this.plannerService.startStudySession(user.userId, dto);
  }

  @Post('study-sessions/:id/stop')
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @ApiOperation({ summary: 'Stop an active study timer session' })
  stopStudySession(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: StopStudySessionDto,
  ) {
    return this.plannerService.stopStudySession(user.userId, id, dto);
  }

  @Post('study-sessions/manual')
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @ApiOperation({ summary: 'Record an offline manual study session' })
  recordManualStudySession(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: RecordManualStudySessionDto,
  ) {
    return this.plannerService.recordManualStudySession(user.userId, dto);
  }

  @Get('learning-activity')
  @ApiOperation({ summary: 'Get chronological learning activity timeline' })
  getLearningActivityTimeline(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ActivityHistoryQueryDto,
  ) {
    return this.plannerService.getLearningActivityTimeline(user.userId, query);
  }

  @Get('study-summary')
  @ApiOperation({ summary: 'Get personal study summary metrics' })
  getStudySummary(@CurrentUser() user: AuthenticatedUser) {
    return this.plannerService.getStudySummary(user.userId);
  }

  @Get('study-reminders')
  @ApiOperation({ summary: 'Get study reminder preferences and quiet hours' })
  getReminderPreferences(@CurrentUser() user: AuthenticatedUser) {
    return this.plannerService.getReminderPreferences(user.userId);
  }

  @Put('study-reminders')
  @ApiOperation({ summary: 'Update study reminder preferences and quiet hours' })
  updateReminderPreferences(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateStudyRemindersDto,
  ) {
    return this.plannerService.updateReminderPreferences(user.userId, dto);
  }
}
