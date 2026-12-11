import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Roles } from '../../common/decorators/auth.decorators';
import { AuthenticatedUser } from '../identity/interfaces/identity.interfaces';
import { AssignmentsService } from './assignments.service';
import {
  CompleteAssignmentUploadDto,
  CreateAssignmentDto,
  EvaluateSubmissionDto,
  InitiateAssignmentUploadDto,
  ReturnForRevisionDto,
  UpdateAssignmentDto,
  UpsertSubmissionDraftDto,
} from './dto/assignments.dto';

@ApiTags('Assignments, Homework & Submissions')
@ApiBearerAuth()
@Controller('api/v1')
export class AssignmentsController {
  constructor(private readonly assignmentsService: AssignmentsService) {}

  // ---------------------------------------------------------------------------
  // Tutor Assignment Management APIs
  // ---------------------------------------------------------------------------

  @Post('assignments')
  @Roles('TUTOR', 'TEACHER', 'ACADEMIC_MANAGER', 'PLATFORM_ADMIN', 'SUPER_ADMIN', 'INSTITUTION_ADMIN')
  @ApiOperation({ summary: 'Create a draft assignment with targets and reference resources' })
  createAssignment(@Body() dto: CreateAssignmentDto, @CurrentUser() user: AuthenticatedUser) {
    return this.assignmentsService.createAssignment(dto, user);
  }

  @Get('assignments')
  @Roles('TUTOR', 'TEACHER', 'ACADEMIC_MANAGER', 'PLATFORM_ADMIN', 'SUPER_ADMIN', 'INSTITUTION_ADMIN')
  @ApiOperation({ summary: 'List assignments created by tutor or across platform for admins' })
  listTutorAssignments(
    @Query('courseId') courseId: string | undefined,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.assignmentsService.listTutorAssignments(user, courseId);
  }

  @Get('assignments/:assignmentId')
  @Roles('TUTOR', 'TEACHER', 'ACADEMIC_MANAGER', 'PLATFORM_ADMIN', 'SUPER_ADMIN', 'INSTITUTION_ADMIN')
  @ApiOperation({ summary: 'Get assignment details, targets, and resources' })
  getTutorAssignmentDetail(
    @Param('assignmentId', ParseUUIDPipe) assignmentId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.assignmentsService.getTutorAssignmentDetail(assignmentId, user);
  }

  @Patch('assignments/:assignmentId')
  @Roles('TUTOR', 'TEACHER', 'ACADEMIC_MANAGER', 'PLATFORM_ADMIN', 'SUPER_ADMIN', 'INSTITUTION_ADMIN')
  @ApiOperation({ summary: 'Update assignment metadata (restricted once submissions exist)' })
  updateAssignment(
    @Param('assignmentId', ParseUUIDPipe) assignmentId: string,
    @Body() dto: UpdateAssignmentDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.assignmentsService.updateAssignment(assignmentId, dto, user);
  }

  @Post('assignments/:assignmentId/publish')
  @Roles('TUTOR', 'TEACHER', 'ACADEMIC_MANAGER', 'PLATFORM_ADMIN', 'SUPER_ADMIN', 'INSTITUTION_ADMIN')
  @ApiOperation({ summary: 'Publish an assignment to its assigned targets' })
  publishAssignment(
    @Param('assignmentId', ParseUUIDPipe) assignmentId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.assignmentsService.publishAssignment(assignmentId, user);
  }

  @Post('assignments/:assignmentId/cancel')
  @Roles('TUTOR', 'TEACHER', 'ACADEMIC_MANAGER', 'PLATFORM_ADMIN', 'SUPER_ADMIN', 'INSTITUTION_ADMIN')
  @ApiOperation({ summary: 'Cancel an assignment' })
  cancelAssignment(
    @Param('assignmentId', ParseUUIDPipe) assignmentId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.assignmentsService.cancelAssignment(assignmentId, user);
  }

  @Get('assignments/:assignmentId/submissions')
  @Roles('TUTOR', 'TEACHER', 'ACADEMIC_MANAGER', 'PLATFORM_ADMIN', 'SUPER_ADMIN', 'INSTITUTION_ADMIN')
  @ApiOperation({ summary: 'List all student submissions for an assignment' })
  listAssignmentSubmissions(
    @Param('assignmentId', ParseUUIDPipe) assignmentId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.assignmentsService.listAssignmentSubmissions(assignmentId, user);
  }

  @Get('assignments/:assignmentId/submissions/:submissionId')
  @Roles('TUTOR', 'TEACHER', 'ACADEMIC_MANAGER', 'PLATFORM_ADMIN', 'SUPER_ADMIN', 'INSTITUTION_ADMIN')
  @ApiOperation({ summary: 'Inspect a specific student submission for evaluation' })
  getTutorSubmissionDetail(
    @Param('assignmentId', ParseUUIDPipe) assignmentId: string,
    @Param('submissionId', ParseUUIDPipe) submissionId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.assignmentsService.getTutorSubmissionDetail(assignmentId, submissionId, user);
  }

  @Post('assignments/submissions/:submissionId/evaluate')
  @Roles('TUTOR', 'TEACHER', 'ACADEMIC_MANAGER', 'PLATFORM_ADMIN', 'SUPER_ADMIN', 'INSTITUTION_ADMIN')
  @ApiOperation({ summary: 'Evaluate a submission with marks, feedback, and optional private notes' })
  evaluateSubmission(
    @Param('submissionId', ParseUUIDPipe) submissionId: string,
    @Body() dto: EvaluateSubmissionDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.assignmentsService.evaluateSubmission(submissionId, dto, user);
  }

  @Post('assignments/submissions/:submissionId/return')
  @Roles('TUTOR', 'TEACHER', 'ACADEMIC_MANAGER', 'PLATFORM_ADMIN', 'SUPER_ADMIN', 'INSTITUTION_ADMIN')
  @ApiOperation({ summary: 'Return a student submission for revision with clear instructions' })
  returnSubmissionForRevision(
    @Param('submissionId', ParseUUIDPipe) submissionId: string,
    @Body() dto: ReturnForRevisionDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.assignmentsService.returnSubmissionForRevision(submissionId, dto, user);
  }

  // ---------------------------------------------------------------------------
  // Student Assignment & Submission APIs
  // ---------------------------------------------------------------------------

  @Get('students/me/assignments')
  @ApiOperation({ summary: 'List assignments assigned to the authenticated student' })
  listStudentAssignments(@CurrentUser() user: AuthenticatedUser) {
    return this.assignmentsService.listStudentAssignments(user);
  }

  @Get('students/me/assignments/:assignmentId')
  @ApiOperation({ summary: 'Get student assignment details, resources, and attempt history' })
  getStudentAssignmentDetail(
    @Param('assignmentId', ParseUUIDPipe) assignmentId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.assignmentsService.getStudentAssignmentDetail(assignmentId, user);
  }

  @Post('assignments/:assignmentId/start')
  @ApiOperation({ summary: 'Start an assignment attempt' })
  startStudentAssignment(
    @Param('assignmentId', ParseUUIDPipe) assignmentId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.assignmentsService.startStudentAssignment(assignmentId, user);
  }

  @Post('assignments/:assignmentId/submissions')
  @ApiOperation({ summary: 'Create or save a draft submission with written answer and files' })
  createSubmissionDraft(
    @Param('assignmentId', ParseUUIDPipe) assignmentId: string,
    @Body() dto: UpsertSubmissionDraftDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.assignmentsService.createOrSaveSubmissionDraft(assignmentId, dto, user);
  }

  @Patch('assignments/submissions/:submissionId')
  @ApiOperation({ summary: 'Update a draft submission before final submit' })
  updateSubmissionDraft(
    @Param('submissionId', ParseUUIDPipe) submissionId: string,
    @Body() dto: UpsertSubmissionDraftDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.assignmentsService.updateSubmissionDraft(submissionId, dto, user);
  }

  @Post('assignments/submissions/:submissionId/submit')
  @ApiOperation({ summary: 'Finalize and submit a draft attempt (enforces server-side UTC deadline)' })
  submitSubmission(
    @Param('submissionId', ParseUUIDPipe) submissionId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.assignmentsService.submitSubmission(submissionId, user);
  }

  @Get('assignments/submissions/:submissionId/status')
  @ApiOperation({ summary: 'Check submission status and published evaluation' })
  getSubmissionStatus(
    @Param('submissionId', ParseUUIDPipe) submissionId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.assignmentsService.getSubmissionStatus(submissionId, user);
  }

  @Post('assignments/submissions/:submissionId/resubmit')
  @ApiOperation({ summary: 'Create a new resubmission attempt preserving prior attempt history' })
  resubmitSubmission(
    @Param('submissionId', ParseUUIDPipe) submissionId: string,
    @Body() dto: UpsertSubmissionDraftDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.assignmentsService.resubmitSubmission(submissionId, dto, user);
  }

  // ---------------------------------------------------------------------------
  // Parent Monitoring APIs
  // ---------------------------------------------------------------------------

  @Get('parents/me/children/:studentId/assignments')
  @Roles('PARENT', 'PLATFORM_ADMIN', 'SUPER_ADMIN')
  @ApiOperation({ summary: 'List assignments and published evaluations for an authorised child' })
  listParentChildAssignments(
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.assignmentsService.listParentChildAssignments(studentId, user);
  }

  @Get('parents/me/children/:studentId/assignments/:assignmentId')
  @Roles('PARENT', 'PLATFORM_ADMIN', 'SUPER_ADMIN')
  @ApiOperation({ summary: 'Get assignment details and published marks for an authorised child' })
  getParentChildAssignmentDetail(
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @Param('assignmentId', ParseUUIDPipe) assignmentId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.assignmentsService.getParentChildAssignmentDetail(studentId, assignmentId, user);
  }

  // ---------------------------------------------------------------------------
  // Private Assignment & Submission File Upload APIs
  // ---------------------------------------------------------------------------

  @Post('assignment-uploads/initiate')
  @ApiOperation({ summary: 'Initiate presigned upload for assignment reference or student submission file' })
  initiateAssignmentUpload(
    @Body() dto: InitiateAssignmentUploadDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.assignmentsService.initiateAssignmentUpload(dto, user);
  }

  @Post('assignment-uploads/complete')
  @ApiOperation({ summary: 'Complete assignment file upload and record malware scan status' })
  completeAssignmentUpload(
    @Body() dto: CompleteAssignmentUploadDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.assignmentsService.completeAssignmentUpload(dto, user);
  }
}
