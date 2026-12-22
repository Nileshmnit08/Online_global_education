import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser, Roles } from '../../../../common/decorators/auth.decorators';
import { AuthenticatedUser } from '../../../identity/interfaces/identity.interfaces';
import { AskTutorService } from './ask-tutor.service';
import {
  ChaptersQueryDto, CreateQuestionDto, InitiateAttachmentDto, QuestionListQueryDto, ReplyDto, TutorQueryListQueryDto,
} from './ask-tutor.dto';

// Learning questions: the student asks, the tutor answers. Nothing here takes a student or tutor id as the caller's
// identity: it is always the signed-in user, and the other party must be one the platform says they teach or study with.

@ApiTags('Ask My Tutor')
@ApiBearerAuth()
@Roles('STUDENT')
@Controller('api/v1/students/me/ask-tutor')
export class StudentAskTutorController {
  constructor(private readonly service: AskTutorService) {}

  @Get('options')
  @ApiOperation({ summary: 'Subjects the student studies now, with the tutors who may be asked' })
  options(@CurrentUser() user: AuthenticatedUser) {
    return this.service.options(user.userId);
  }

  @Get('chapters')
  @ApiOperation({ summary: 'Published chapters and topics of a course the student is studying' })
  chapters(@Query() q: ChaptersQueryDto, @CurrentUser() user: AuthenticatedUser) {
    return this.service.chapters(user.userId, q.courseId);
  }

  @Post('attachments')
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @ApiOperation({ summary: 'Get a short-lived upload address for one attachment' })
  attachment(@Body() dto: InitiateAttachmentDto, @CurrentUser() user: AuthenticatedUser) {
    return this.service.initiateAttachment(user.userId, dto);
  }

  @Get('attachments/:id/download')
  @Throttle({ default: { limit: 60, ttl: 60000 } })
  download(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.service.attachmentDownload(user.userId, 'STUDENT', id);
  }

  @Post('questions')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @ApiOperation({ summary: 'Ask a tutor a question (typed or dictated; the text is what is sent)' })
  create(@Body() dto: CreateQuestionDto, @CurrentUser() user: AuthenticatedUser) {
    return this.service.createQuestion(user.userId, dto);
  }

  @Get('questions')
  @ApiOperation({ summary: 'My questions, newest activity first' })
  list(@Query() q: QuestionListQueryDto, @CurrentUser() user: AuthenticatedUser) {
    return this.service.listForStudent(user.userId, q);
  }

  @Get('questions/:id')
  detail(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.service.getForStudent(user.userId, id);
  }

  @Post('questions/:id/messages')
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  reply(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ReplyDto, @CurrentUser() user: AuthenticatedUser) {
    return this.service.reply(user.userId, 'STUDENT', id, dto);
  }

  @Post('questions/:id/resolve')
  resolve(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.service.resolve(user.userId, 'STUDENT', id);
  }
}

@ApiTags('Ask My Tutor')
@ApiBearerAuth()
@Roles('TUTOR', 'TEACHER')
@Controller('api/v1/tutors/me/student-queries')
export class TutorStudentQueriesController {
  constructor(private readonly service: AskTutorService) {}

  @Get()
  @ApiOperation({ summary: 'Questions addressed to this tutor, from students they currently teach' })
  list(@Query() q: TutorQueryListQueryDto, @CurrentUser() user: AuthenticatedUser) {
    return this.service.listForTutor(user.userId, q);
  }

  @Get('attachments/:id/download')
  @Throttle({ default: { limit: 60, ttl: 60000 } })
  download(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.service.attachmentDownload(user.userId, 'TUTOR', id);
  }

  @Post('attachments')
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  attachment(@Body() dto: InitiateAttachmentDto, @CurrentUser() user: AuthenticatedUser) {
    return this.service.initiateAttachment(user.userId, dto);
  }

  @Get(':id')
  detail(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.service.getForTutor(user.userId, id);
  }

  @Post(':id/messages')
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  reply(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ReplyDto, @CurrentUser() user: AuthenticatedUser) {
    return this.service.reply(user.userId, 'TUTOR', id, dto);
  }

  @Post(':id/resolve')
  resolve(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.service.resolve(user.userId, 'TUTOR', id);
  }

  @Post(':id/reopen')
  reopen(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.service.reopen(user.userId, id);
  }
}
