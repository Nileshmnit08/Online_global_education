import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Roles } from '../../common/decorators/auth.decorators';
import { AuthenticatedUser } from '../identity/interfaces/identity.interfaces';
import { AssessmentsService } from './assessments.service';
import {
  ApproveQuestionDto,
  CreateExaminationDto,
  CreateQuestionBankDto,
  CreateQuestionDto,
  CreateQuizDto,
  EvaluateAttemptDto,
  SaveAttemptAnswerDto,
  UpdateQuestionDto,
} from './dto/assessments.dto';

@ApiTags('Question Bank, Quizzes & Examinations')
@ApiBearerAuth()
@Controller('api/v1')
export class AssessmentsController {
  constructor(private readonly assessmentsService: AssessmentsService) {}

  // ---------------------------------------------------------------------------
  // Question Bank APIs
  // ---------------------------------------------------------------------------

  @Post('question-banks')
  @Roles('TUTOR', 'TEACHER', 'ACADEMIC_MANAGER', 'CONTENT_MANAGER', 'PLATFORM_ADMIN', 'SUPER_ADMIN', 'INSTITUTION_ADMIN')
  @ApiOperation({ summary: 'Create a reusable question bank' })
  createQuestionBank(@Body() dto: CreateQuestionBankDto, @CurrentUser() user: AuthenticatedUser) {
    return this.assessmentsService.createQuestionBank(dto, user);
  }

  @Get('question-banks')
  @Roles('TUTOR', 'TEACHER', 'ACADEMIC_MANAGER', 'CONTENT_MANAGER', 'PLATFORM_ADMIN', 'SUPER_ADMIN', 'INSTITUTION_ADMIN')
  @ApiOperation({ summary: 'List question banks accessible to tutor or admin' })
  listQuestionBanks(@CurrentUser() user: AuthenticatedUser) {
    return this.assessmentsService.listQuestionBanks(user);
  }

  @Get('question-banks/:bankId')
  @Roles('TUTOR', 'TEACHER', 'ACADEMIC_MANAGER', 'CONTENT_MANAGER', 'PLATFORM_ADMIN', 'SUPER_ADMIN', 'INSTITUTION_ADMIN')
  @ApiOperation({ summary: 'Get question bank details and questions' })
  getQuestionBankDetail(
    @Param('bankId', ParseUUIDPipe) bankId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.assessmentsService.getQuestionBankDetail(bankId, user);
  }

  @Post('question-banks/:bankId/questions')
  @Roles('TUTOR', 'TEACHER', 'ACADEMIC_MANAGER', 'CONTENT_MANAGER', 'PLATFORM_ADMIN', 'SUPER_ADMIN', 'INSTITUTION_ADMIN')
  @ApiOperation({ summary: 'Create a schema-validated question inside a question bank' })
  createQuestion(
    @Param('bankId', ParseUUIDPipe) bankId: string,
    @Body() dto: CreateQuestionDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.assessmentsService.createQuestion(bankId, dto, user);
  }

  @Get('questions/:questionId')
  @Roles('TUTOR', 'TEACHER', 'ACADEMIC_MANAGER', 'CONTENT_MANAGER', 'PLATFORM_ADMIN', 'SUPER_ADMIN', 'INSTITUTION_ADMIN')
  @ApiOperation({ summary: 'Get a question (restricted from students to protect answer keys)' })
  getQuestion(
    @Param('questionId', ParseUUIDPipe) questionId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.assessmentsService.getQuestion(questionId, user);
  }

  @Patch('questions/:questionId')
  @Roles('TUTOR', 'TEACHER', 'ACADEMIC_MANAGER', 'CONTENT_MANAGER', 'PLATFORM_ADMIN', 'SUPER_ADMIN', 'INSTITUTION_ADMIN')
  @ApiOperation({ summary: 'Update question and increment version number' })
  updateQuestion(
    @Param('questionId', ParseUUIDPipe) questionId: string,
    @Body() dto: UpdateQuestionDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.assessmentsService.updateQuestion(questionId, dto, user);
  }

  @Post('questions/:questionId/submit-review')
  @Roles('TUTOR', 'TEACHER', 'ACADEMIC_MANAGER', 'CONTENT_MANAGER', 'PLATFORM_ADMIN', 'SUPER_ADMIN', 'INSTITUTION_ADMIN')
  @ApiOperation({ summary: 'Submit question for academic review' })
  submitQuestionForReview(
    @Param('questionId', ParseUUIDPipe) questionId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.assessmentsService.submitQuestionForReview(questionId, user);
  }

  @Post('questions/:questionId/approve')
  @Roles('ACADEMIC_MANAGER', 'CONTENT_MANAGER', 'PLATFORM_ADMIN', 'SUPER_ADMIN', 'INSTITUTION_ADMIN')
  @ApiOperation({ summary: 'Approve and publish a question to shared bank' })
  approveQuestion(
    @Param('questionId', ParseUUIDPipe) questionId: string,
    @Body() dto: ApproveQuestionDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.assessmentsService.approveQuestion(questionId, dto, user);
  }

  @Post('questions/:questionId/archive')
  @Roles('TUTOR', 'TEACHER', 'ACADEMIC_MANAGER', 'CONTENT_MANAGER', 'PLATFORM_ADMIN', 'SUPER_ADMIN', 'INSTITUTION_ADMIN')
  @ApiOperation({ summary: 'Archive a question' })
  archiveQuestion(
    @Param('questionId', ParseUUIDPipe) questionId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.assessmentsService.archiveQuestion(questionId, user);
  }

  // ---------------------------------------------------------------------------
  // Quiz APIs
  // ---------------------------------------------------------------------------

  @Post('quizzes')
  @Roles('TUTOR', 'TEACHER', 'ACADEMIC_MANAGER', 'PLATFORM_ADMIN', 'SUPER_ADMIN', 'INSTITUTION_ADMIN')
  @ApiOperation({ summary: 'Create a quiz from question bank items' })
  createQuiz(@Body() dto: CreateQuizDto, @CurrentUser() user: AuthenticatedUser) {
    return this.assessmentsService.createQuiz(dto, user);
  }

  @Get('quizzes')
  @Roles('TUTOR', 'TEACHER', 'ACADEMIC_MANAGER', 'PLATFORM_ADMIN', 'SUPER_ADMIN', 'INSTITUTION_ADMIN')
  @ApiOperation({ summary: 'List quizzes' })
  listQuizzes(@CurrentUser() user: AuthenticatedUser) {
    return this.assessmentsService.listQuizzes(user);
  }

  @Get('quizzes/:quizId')
  @Roles('TUTOR', 'TEACHER', 'ACADEMIC_MANAGER', 'PLATFORM_ADMIN', 'SUPER_ADMIN', 'INSTITUTION_ADMIN')
  @ApiOperation({ summary: 'Get quiz metadata' })
  getQuiz(@Param('quizId', ParseUUIDPipe) quizId: string, @CurrentUser() user: AuthenticatedUser) {
    return this.assessmentsService.viewQuiz(quizId, user);
  }

  @Post('quizzes/:quizId/publish')
  @Roles('TUTOR', 'TEACHER', 'ACADEMIC_MANAGER', 'PLATFORM_ADMIN', 'SUPER_ADMIN', 'INSTITUTION_ADMIN')
  @ApiOperation({ summary: 'Publish a quiz' })
  publishQuiz(
    @Param('quizId', ParseUUIDPipe) quizId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.assessmentsService.publishQuiz(quizId, user);
  }

  // ---------------------------------------------------------------------------
  // Examination Management APIs
  // ---------------------------------------------------------------------------

  @Post('examinations')
  @Roles('TUTOR', 'TEACHER', 'ACADEMIC_MANAGER', 'PLATFORM_ADMIN', 'SUPER_ADMIN', 'INSTITUTION_ADMIN')
  @ApiOperation({ summary: 'Create a scheduled examination with question definitions and targets' })
  createExamination(@Body() dto: CreateExaminationDto, @CurrentUser() user: AuthenticatedUser) {
    return this.assessmentsService.createExamination(dto, user);
  }

  @Get('examinations')
  @Roles('TUTOR', 'TEACHER', 'ACADEMIC_MANAGER', 'PLATFORM_ADMIN', 'SUPER_ADMIN', 'INSTITUTION_ADMIN')
  @ApiOperation({ summary: 'List examinations' })
  listExaminations(@CurrentUser() user: AuthenticatedUser) {
    return this.assessmentsService.listExaminations(user);
  }

  @Get('examinations/:examId')
  @Roles('TUTOR', 'TEACHER', 'ACADEMIC_MANAGER', 'PLATFORM_ADMIN', 'SUPER_ADMIN', 'INSTITUTION_ADMIN')
  @ApiOperation({ summary: 'Get examination details' })
  getExamination(@Param('examId', ParseUUIDPipe) examId: string, @CurrentUser() user: AuthenticatedUser) {
    return this.assessmentsService.viewExamination(examId, user);
  }

  @Post('examinations/:examId/publish')
  @Roles('TUTOR', 'TEACHER', 'ACADEMIC_MANAGER', 'PLATFORM_ADMIN', 'SUPER_ADMIN', 'INSTITUTION_ADMIN')
  @ApiOperation({ summary: 'Publish an examination' })
  publishExamination(
    @Param('examId', ParseUUIDPipe) examId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.assessmentsService.publishExamination(examId, user);
  }

  @Post('examinations/:examId/cancel')
  @Roles('TUTOR', 'TEACHER', 'ACADEMIC_MANAGER', 'PLATFORM_ADMIN', 'SUPER_ADMIN', 'INSTITUTION_ADMIN')
  @ApiOperation({ summary: 'Cancel an examination' })
  cancelExamination(
    @Param('examId', ParseUUIDPipe) examId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.assessmentsService.cancelExamination(examId, user);
  }

  // ---------------------------------------------------------------------------
  // Student Examination & Evaluation APIs
  // ---------------------------------------------------------------------------

  @Get('students/me/examinations')
  @ApiOperation({ summary: 'List examinations allocated to the authenticated student' })
  listStudentExaminations(@CurrentUser() user: AuthenticatedUser) {
    return this.assessmentsService.listStudentExaminations(user);
  }

  @Get('examinations/:examId/instructions')
  @ApiOperation({ summary: 'Get examination instructions and availability window' })
  getExamInstructions(
    @Param('examId', ParseUUIDPipe) examId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.assessmentsService.getExamInstructions(examId, user);
  }

  @Post('examinations/:examId/start')
  @ApiOperation({ summary: 'Start or resume an examination attempt with server-controlled deadline' })
  startExamination(
    @Param('examId', ParseUUIDPipe) examId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.assessmentsService.startExamination(examId, user);
  }

  @Get('examination-attempts/:attemptId')
  @ApiOperation({ summary: 'Get examination attempt state (auto-submits if server deadline expired)' })
  getAttemptForStudent(
    @Param('attemptId', ParseUUIDPipe) attemptId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.assessmentsService.getAttemptForStudent(attemptId, user);
  }

  @Put('examination-attempts/:attemptId/answers/:questionId')
  @ApiOperation({ summary: 'Auto-save student answer for an attempt question' })
  saveAttemptAnswer(
    @Param('attemptId', ParseUUIDPipe) attemptId: string,
    @Param('questionId', ParseUUIDPipe) questionId: string,
    @Body() dto: SaveAttemptAnswerDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.assessmentsService.saveAttemptAnswer(attemptId, questionId, dto, user);
  }

  @Post('examination-attempts/:attemptId/submit')
  @ApiOperation({ summary: 'Submit an examination attempt and run automatic objective evaluation' })
  submitAttempt(
    @Param('attemptId', ParseUUIDPipe) attemptId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.assessmentsService.submitAttempt(attemptId, user);
  }

  @Get('examination-attempts/:attemptId/result')
  @ApiOperation({ summary: 'Get published examination result for an attempt' })
  getAttemptResult(
    @Param('attemptId', ParseUUIDPipe) attemptId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.assessmentsService.getAttemptResult(attemptId, user);
  }

  @Get('examinations/:examId/pending-evaluations')
  @Roles('TUTOR', 'TEACHER', 'ACADEMIC_MANAGER', 'PLATFORM_ADMIN', 'SUPER_ADMIN', 'INSTITUTION_ADMIN')
  @ApiOperation({ summary: 'List submitted examination attempts awaiting manual descriptive evaluation' })
  listPendingEvaluations(
    @Param('examId', ParseUUIDPipe) examId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.assessmentsService.listPendingEvaluations(examId, user);
  }

  @Post('examination-attempts/:attemptId/evaluate')
  @Roles('TUTOR', 'TEACHER', 'ACADEMIC_MANAGER', 'PLATFORM_ADMIN', 'SUPER_ADMIN', 'INSTITUTION_ADMIN')
  @ApiOperation({ summary: 'Manually evaluate descriptive answers in an attempt' })
  evaluateAttemptManually(
    @Param('attemptId', ParseUUIDPipe) attemptId: string,
    @Body() dto: EvaluateAttemptDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.assessmentsService.evaluateAttemptManually(attemptId, dto, user);
  }

  @Post('examination-attempts/:attemptId/publish-result')
  @Roles('TUTOR', 'TEACHER', 'ACADEMIC_MANAGER', 'PLATFORM_ADMIN', 'SUPER_ADMIN', 'INSTITUTION_ADMIN')
  @ApiOperation({ summary: 'Publish examination attempt results to the student' })
  publishAttemptResult(
    @Param('attemptId', ParseUUIDPipe) attemptId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.assessmentsService.publishAttemptResult(attemptId, user);
  }
}
