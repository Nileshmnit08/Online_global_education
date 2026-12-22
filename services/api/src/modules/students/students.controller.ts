import { Body, Controller, Get, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Roles } from '../../common/decorators/auth.decorators';
import { AuthenticatedUser } from '../identity/interfaces/identity.interfaces';
import {
  SaveOnboardingDto,
  SetActiveContextDto,
  UpdateLearningPreferencesDto,
  UpdateStudentSelfProfileDto,
} from './dto/students.dto';
import { StudentsService } from './students.service';

@ApiTags('Student Self-Service & Learning Dashboard')
@ApiBearerAuth()
@Controller('api/v1/students/me')
export class StudentsController {
  constructor(private readonly studentsService: StudentsService) {}

  @Get('onboarding')
  @ApiOperation({ summary: 'Get student onboarding state and saved steps' })
  getOnboarding(@CurrentUser() user: AuthenticatedUser) {
    return this.studentsService.getOnboardingState(user.userId);
  }

  @Put('onboarding')
  @ApiOperation({ summary: 'Save or complete student onboarding step' })
  saveOnboarding(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: SaveOnboardingDto,
  ) {
    return this.studentsService.saveOnboardingProgress(user.userId, dto);
  }

  @Get('profile')
  @ApiOperation({ summary: 'Get authenticated student profile' })
  getProfile(@CurrentUser() user: AuthenticatedUser) {
    return this.studentsService.getStudentProfile(user.userId);
  }

  @Put('profile')
  @ApiOperation({ summary: 'Update permitted student profile fields' })
  updateProfile(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateStudentSelfProfileDto,
  ) {
    return this.studentsService.updateStudentProfile(user.userId, dto);
  }

  @Get('profile-completion')
  @ApiOperation({ summary: 'Get student profile completion percentage' })
  getCompletion(@CurrentUser() user: AuthenticatedUser) {
    return this.studentsService.getProfileCompletion(user.userId);
  }

  @Get('dashboard')
  @ApiOperation({ summary: 'Get personalised student learning dashboard' })
  getDashboard(@CurrentUser() user: AuthenticatedUser) {
    return this.studentsService.getDashboard(user.userId, user.roles);
  }

  @Get('academic-contexts')
  @ApiOperation({ summary: 'List available active academic contexts for student' })
  getAcademicContexts(@CurrentUser() user: AuthenticatedUser) {
    return this.studentsService.getAcademicContexts(user.userId);
  }

  @Post('active-context')
  @ApiOperation({ summary: 'Switch active academic context for dashboard' })
  setActiveContext(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: SetActiveContextDto,
  ) {
    return this.studentsService.setActiveContext(user.userId, dto);
  }

  @Get('learning-preferences')
  @ApiOperation({ summary: 'Get student learning preferences' })
  getLearningPreferences(@CurrentUser() user: AuthenticatedUser) {
    return this.studentsService.getLearningPreferences(user.userId);
  }

  @Get('tutors')
  @Roles('STUDENT')
  @ApiOperation({ summary: 'List unique active tutors assigned to the student via enrolled courses' })
  getAssignedTutors(@CurrentUser() user: AuthenticatedUser) {
    return this.studentsService.getAssignedTutors(user.userId);
  }

  @Put('learning-preferences')
  @ApiOperation({ summary: 'Update student learning preferences' })
  updateLearningPreferences(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateLearningPreferencesDto,
  ) {
    return this.studentsService.updateLearningPreferences(user.userId, dto);
  }
}
