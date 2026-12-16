import {
  Body,
  Controller,
  Delete,
  Get,
  Optional,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Roles } from '../../common/decorators/auth.decorators';
import { AuthenticatedUser } from '../identity/interfaces/identity.interfaces';
import {
  AdminTutorApplicationsQueryDto,
  AdminTutorDecisionDto,
  CreateTutorExperienceDto,
  CreateTutorExpertiseBatchDto,
  CreateTutorExpertiseDto,
  CreateTutorQualificationDto,
  InitTutorOnboardingDto,
  ReviewTutorDocumentDto,
  SubmitTutorApplicationDto,
  UpdateTutorExpertiseDto,
  UpdateTutorExperienceDto,
  UpdateTutorLanguagesDto,
  UpdateTutorProfileDto,
  UpdateTutorQualificationDto,
  UploadTutorDocumentDto,
} from './dto/tutors.dto';
import { AdminTutorManagementService } from './admin-tutor-management.service';
import { TutorsService } from './tutors.service';

@ApiTags('Tutor Onboarding & Professional Profile')
@ApiBearerAuth()
@Roles('TUTOR', 'TEACHER')
@Controller('api/v1/tutors/me')
export class TutorsController {
  constructor(private readonly tutorsService: TutorsService) {}

  @Post('onboarding')
  @ApiOperation({ summary: 'Initialise tutor onboarding' })
  initOnboarding(@CurrentUser() user: AuthenticatedUser, @Body() dto: InitTutorOnboardingDto) {
    return this.tutorsService.initOnboarding(user.userId, dto);
  }

  @Get('profile')
  @ApiOperation({ summary: 'Get authenticated tutor professional profile bundle' })
  getProfile(@CurrentUser() user: AuthenticatedUser) {
    return this.tutorsService.getFullTutorProfile(user.userId);
  }

  @Put('profile')
  @ApiOperation({ summary: 'Update tutor professional profile' })
  updateProfile(@CurrentUser() user: AuthenticatedUser, @Body() dto: UpdateTutorProfileDto) {
    return this.tutorsService.updateProfile(user.userId, dto);
  }

  @Get('qualifications')
  @ApiOperation({ summary: 'List tutor educational qualifications' })
  listQualifications(@CurrentUser() user: AuthenticatedUser) {
    return this.tutorsService.listQualifications(user.userId);
  }

  @Post('qualifications')
  @ApiOperation({ summary: 'Add educational qualification' })
  addQualification(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateTutorQualificationDto,
  ) {
    return this.tutorsService.addQualification(user.userId, dto);
  }

  @Put('qualifications/:id')
  @ApiOperation({ summary: 'Update educational qualification' })
  updateQualification(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTutorQualificationDto,
  ) {
    return this.tutorsService.updateQualification(user.userId, id, dto);
  }

  @Delete('qualifications/:id')
  @ApiOperation({ summary: 'Remove educational qualification' })
  removeQualification(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.tutorsService.removeQualification(user.userId, id);
  }

  @Get('experience')
  @ApiOperation({ summary: 'List tutor teaching experience' })
  listExperience(@CurrentUser() user: AuthenticatedUser) {
    return this.tutorsService.listExperience(user.userId);
  }

  @Post('experience')
  @ApiOperation({ summary: 'Add teaching experience' })
  addExperience(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateTutorExperienceDto,
  ) {
    return this.tutorsService.addExperience(user.userId, dto);
  }

  @Put('experience/:id')
  @ApiOperation({ summary: 'Update teaching experience' })
  updateExperience(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTutorExperienceDto,
  ) {
    return this.tutorsService.updateExperience(user.userId, id, dto);
  }

  @Delete('experience/:id')
  @ApiOperation({ summary: 'Remove teaching experience' })
  removeExperience(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.tutorsService.removeExperience(user.userId, id);
  }

  @Get('expertise')
  @ApiOperation({ summary: 'List subject and course expertise' })
  listExpertise(@CurrentUser() user: AuthenticatedUser) {
    return this.tutorsService.listExpertise(user.userId);
  }

  @Post('expertise')
  @ApiOperation({ summary: 'Add subject/course expertise from Academic Master Data' })
  addExpertise(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateTutorExpertiseDto,
  ) {
    return this.tutorsService.addExpertise(user.userId, dto);
  }

  @Post('expertise/batch')
  @ApiOperation({ summary: 'Add several subject expertise entries in one request; each succeeds or fails on its own' })
  addExpertiseBatch(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateTutorExpertiseBatchDto,
  ) {
    return this.tutorsService.addExpertiseBatch(user.userId, dto.items);
  }

  @Get('expertise/options')
  @ApiOperation({ summary: 'Pathways and specialisations (education levels) the catalogue offers for a subject' })
  expertiseOptions(@Query('subjectId', ParseUUIDPipe) subjectId: string) {
    return this.tutorsService.expertiseOptions(subjectId);
  }

  @Patch('expertise/:id')
  @ApiOperation({ summary: 'Change the description or years of experience of an expertise entry' })
  updateExpertise(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTutorExpertiseDto,
  ) {
    return this.tutorsService.updateExpertise(user.userId, id, dto);
  }

  @Delete('expertise/:id')
  @ApiOperation({ summary: 'Remove subject/course expertise' })
  removeExpertise(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.tutorsService.removeExpertise(user.userId, id);
  }

  @Get('languages')
  @ApiOperation({ summary: 'List teaching languages' })
  listLanguages(@CurrentUser() user: AuthenticatedUser) {
    return this.tutorsService.listLanguages(user.userId);
  }

  @Put('languages')
  @ApiOperation({ summary: 'Update teaching languages' })
  updateLanguages(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateTutorLanguagesDto,
  ) {
    return this.tutorsService.updateLanguages(user.userId, dto);
  }

  @Post('documents')
  @ApiOperation({ summary: 'Upload private verification document reference' })
  uploadDocument(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UploadTutorDocumentDto,
  ) {
    return this.tutorsService.uploadDocument(user.userId, dto);
  }

  @Get('documents')
  @ApiOperation({ summary: 'List tutor verification documents' })
  listDocuments(@CurrentUser() user: AuthenticatedUser) {
    return this.tutorsService.listDocuments(user.userId);
  }

  @Post('submit')
  @ApiOperation({ summary: 'Submit completed tutor profile for verification' })
  submitApplication(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: SubmitTutorApplicationDto,
  ) {
    return this.tutorsService.submitApplication(user.userId, dto);
  }

  @Get('verification-status')
  @ApiOperation({ summary: 'Get tutor onboarding & verification status' })
  getVerificationStatus(@CurrentUser() user: AuthenticatedUser) {
    return this.tutorsService.getVerificationStatus(user.userId);
  }
}

@ApiTags('Admin Tutor Verification')
@ApiBearerAuth()
@Roles('SUPER_ADMIN', 'PLATFORM_ADMIN', 'OPERATIONS_ADMIN', 'ACADEMIC_ADMIN', 'ACADEMIC_MANAGER')
@Controller('api/v1/admin/tutors')
export class AdminTutorsController {
  constructor(
    private readonly tutorsService: TutorsService,
    @Optional() private readonly adminTutors?: AdminTutorManagementService,
  ) {}

  @Get('summary')
  @ApiOperation({ summary: 'Get tutor counts by verification and account status' })
  getSummary() {
    return this.adminTutors!.getSummary();
  }

  @Get('applications')
  @ApiOperation({ summary: 'List tutor verification applications' })
  listApplications(@Query() query: AdminTutorApplicationsQueryDto) {
    return this.tutorsService.listAdminApplications(query);
  }

  @Get(':id/review')
  @ApiOperation({ summary: 'Get full tutor application details for admin review' })
  getApplicationDetail(@Param('id', ParseUUIDPipe) id: string) {
    return this.tutorsService.getAdminApplicationDetail(id);
  }

  @Post(':id/approve')
  @ApiOperation({ summary: 'Approve tutor application' })
  approveTutor(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AdminTutorDecisionDto,
  ) {
    return this.tutorsService.approveTutor(user.userId, id, dto);
  }

  @Post(':id/reject')
  @ApiOperation({ summary: 'Reject tutor application' })
  rejectTutor(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AdminTutorDecisionDto,
  ) {
    return this.tutorsService.rejectTutor(user.userId, id, dto);
  }

  @Post(':id/request-information')
  @ApiOperation({ summary: 'Request additional information from tutor' })
  requestInfo(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AdminTutorDecisionDto,
  ) {
    return this.tutorsService.requestAdditionalInformation(user.userId, id, dto);
  }

  @Post(':id/suspend')
  @ApiOperation({ summary: 'Suspend tutor account' })
  suspendTutor(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AdminTutorDecisionDto,
  ) {
    return this.tutorsService.suspendTutor(user.userId, id, dto);
  }

  @Get(':id/verification-history')
  @ApiOperation({ summary: 'Get tutor verification audit history' })
  getVerificationHistory(@Param('id', ParseUUIDPipe) id: string) {
    return this.tutorsService.getVerificationHistory(id);
  }

  @Get(':id/performance')
  @ApiOperation({ summary: 'Get verified tutor teaching performance metrics' })
  getPerformance(@Param('id', ParseUUIDPipe) id: string) {
    return this.adminTutors!.getPerformance(id);
  }

  @Post(':id/reopen')
  @ApiOperation({ summary: 'Reopen a rejected or suspended tutor application for review' })
  reopenTutor(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AdminTutorDecisionDto,
  ) {
    return this.adminTutors!.reopenApplication(user.userId, id, dto);
  }

  @Post(':id/documents/:docId/review')
  @ApiOperation({ summary: 'Approve, reject, or request replacement for a tutor verification document' })
  reviewDocument(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('docId', ParseUUIDPipe) docId: string,
    @Body() dto: ReviewTutorDocumentDto,
  ) {
    return this.adminTutors!.reviewDocument(user.userId, id, docId, dto);
  }

  @Get(':id/documents/:docId/access')
  @ApiOperation({ summary: 'Get private signed access descriptor for a tutor document' })
  getDocumentAccess(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('docId', ParseUUIDPipe) docId: string,
  ) {
    return this.adminTutors!.getDocumentAccess(user.userId, id, docId);
  }
}
