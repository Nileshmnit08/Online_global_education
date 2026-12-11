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
import { Throttle } from '@nestjs/throttler';
import { CurrentUser, Roles } from '../../../common/decorators/auth.decorators';
import { AuthenticatedUser } from '../../identity/interfaces/identity.interfaces';
import {
  AdminModerationDecisionDto,
  CreateConsultationRequestDto,
  CreateTutorEnquiryDto,
  ProposeConsultationTimeDto,
  ReportConversationDto,
  RespondConsultationDto,
  SendTutorMessageDto,
  TutorEnquiryFilterDto,
} from './tutor-communication.dto';
import { TutorCommunicationService } from './tutor-communication.service';

@ApiTags('Student Tutor Enquiries & Messaging')
@ApiBearerAuth()
@Controller('api/v1/students/me/tutor-enquiries')
export class StudentTutorEnquiriesController {
  constructor(private readonly commService: TutorCommunicationService) {}

  @Post()
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @ApiOperation({ summary: 'Create a tutor enquiry' })
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateTutorEnquiryDto) {
    return this.commService.createStudentEnquiry(user.userId, dto);
  }

  @Get()
  @ApiOperation({ summary: 'List student tutor enquiries' })
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.commService.listStudentEnquiries(user.userId);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get enquiry details' })
  getDetail(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.commService.getEnquiryDetail(user.userId, id);
  }

  @Post(':id/messages')
  @Throttle({ default: { limit: 40, ttl: 60000 } })
  @ApiOperation({ summary: 'Send message in enquiry conversation' })
  sendMessage(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SendTutorMessageDto,
  ) {
    return this.commService.sendMessage(user.userId, id, dto);
  }

  @Get(':id/messages')
  @ApiOperation({ summary: 'Get conversation message history' })
  getMessages(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.commService.getMessages(user.userId, id);
  }

  @Post(':id/resolve')
  @ApiOperation({ summary: 'Mark enquiry resolved' })
  resolve(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.commService.resolveEnquiry(user.userId, id);
  }

  @Post(':id/close')
  @ApiOperation({ summary: 'Close enquiry conversation' })
  close(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.commService.closeEnquiry(user.userId, id);
  }

  @Post(':id/report')
  @ApiOperation({ summary: 'Report inappropriate conversation or message' })
  report(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReportConversationDto,
  ) {
    return this.commService.reportConversation(user.userId, id, dto);
  }
}

@ApiTags('Parent Tutor Enquiries & Messaging')
@ApiBearerAuth()
@Controller('api/v1/parents/me')
export class ParentTutorEnquiriesController {
  constructor(private readonly commService: TutorCommunicationService) {}

  @Post('children/:studentId/tutor-enquiries')
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @ApiOperation({ summary: 'Create tutor enquiry on behalf of a linked child' })
  createForChild(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @Body() dto: CreateTutorEnquiryDto,
  ) {
    return this.commService.createParentEnquiry(user.userId, studentId, dto);
  }

  @Get('children/:studentId/tutor-enquiries')
  @ApiOperation({ summary: 'List tutor enquiries for an authorised child' })
  listForChild(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId', ParseUUIDPipe) studentId: string,
  ) {
    return this.commService.listParentChildEnquiries(user.userId, studentId);
  }

  @Post('tutor-enquiries/:id/messages')
  @Throttle({ default: { limit: 40, ttl: 60000 } })
  @ApiOperation({ summary: 'Send parent message in enquiry conversation' })
  sendMessage(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SendTutorMessageDto,
  ) {
    return this.commService.sendMessage(user.userId, id, dto);
  }

  @Get('tutor-enquiries/:id/messages')
  @ApiOperation({ summary: 'View enquiry conversation as authorised parent' })
  getMessages(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.commService.getMessages(user.userId, id);
  }
}

@ApiTags('Tutor Enquiry Inbox')
@ApiBearerAuth()
@Controller('api/v1/tutors/me/enquiries')
export class TutorEnquiriesInboxController {
  constructor(private readonly commService: TutorCommunicationService) {}

  @Get()
  @ApiOperation({ summary: 'Get tutor enquiry inbox' })
  listInbox(@CurrentUser() user: AuthenticatedUser, @Query() filter: TutorEnquiryFilterDto) {
    return this.commService.listTutorEnquiries(user.userId, filter);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get enquiry details for tutor' })
  getDetail(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.commService.getEnquiryDetail(user.userId, id);
  }

  @Post(':id/messages')
  @Throttle({ default: { limit: 40, ttl: 60000 } })
  @ApiOperation({ summary: 'Send tutor response message' })
  sendResponse(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SendTutorMessageDto,
  ) {
    return this.commService.sendMessage(user.userId, id, dto);
  }

  @Post(':id/accept')
  @ApiOperation({ summary: 'Accept tutor enquiry' })
  accept(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.commService.acceptEnquiryByTutor(user.userId, id);
  }

  @Post(':id/decline')
  @ApiOperation({ summary: 'Decline tutor enquiry' })
  decline(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.commService.declineEnquiryByTutor(user.userId, id);
  }

  @Post(':id/resolve')
  @ApiOperation({ summary: 'Resolve tutor enquiry' })
  resolve(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.commService.resolveEnquiry(user.userId, id);
  }

  @Post(':id/close')
  @ApiOperation({ summary: 'Close tutor enquiry' })
  close(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.commService.closeEnquiry(user.userId, id);
  }
}

@ApiTags('Tutor Pre-Booking Consultations')
@ApiBearerAuth()
@Controller('api/v1/tutor-consultations')
export class TutorConsultationsController {
  constructor(private readonly commService: TutorCommunicationService) {}

  @Post()
  @ApiOperation({ summary: 'Request pre-booking consultation' })
  requestConsultation(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateConsultationRequestDto,
  ) {
    return this.commService.requestConsultation(user.userId, dto);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get consultation request and proposals' })
  getDetail(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.commService.getConsultationDetail(user.userId, id);
  }

  @Post(':id/accept')
  @ApiOperation({ summary: 'Accept consultation request (non-booking)' })
  accept(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RespondConsultationDto,
  ) {
    return this.commService.acceptConsultation(user.userId, id, dto);
  }

  @Post(':id/decline')
  @ApiOperation({ summary: 'Decline consultation request' })
  decline(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RespondConsultationDto,
  ) {
    return this.commService.declineConsultation(user.userId, id, dto);
  }

  @Post(':id/propose-time')
  @ApiOperation({ summary: 'Propose alternative consultation time' })
  proposeTime(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ProposeConsultationTimeDto,
  ) {
    return this.commService.proposeAlternativeTime(user.userId, id, dto);
  }

  @Post(':id/cancel')
  @ApiOperation({ summary: 'Cancel consultation request' })
  cancel(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.commService.cancelConsultation(user.userId, id);
  }
}

@ApiTags('Admin Tutor Communication Moderation')
@ApiBearerAuth()
@Roles('SUPER_ADMIN', 'PLATFORM_ADMIN', 'SUPPORT_AGENT')
@Controller('api/v1/admin/tutor-communication')
export class AdminTutorCommunicationController {
  constructor(private readonly commService: TutorCommunicationService) {}

  @Get('reports')
  @ApiOperation({ summary: 'List reported tutor-student conversations' })
  listReports() {
    return this.commService.listModerationReports();
  }

  @Get('reports/:id')
  @ApiOperation({ summary: 'Get reported conversation details for moderation' })
  getReportDetail(@Param('id', ParseUUIDPipe) id: string) {
    return this.commService.getModerationReportDetail(id);
  }

  @Post('reports/:id/resolve')
  @ApiOperation({ summary: 'Resolve a conversation moderation report' })
  resolveReport(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AdminModerationDecisionDto,
  ) {
    return this.commService.resolveModerationReport(user.userId, id, dto);
  }

  @Post('conversations/:id/restrict')
  @ApiOperation({ summary: 'Restrict conversation to block further messages' })
  restrictConversation(@Param('id', ParseUUIDPipe) id: string) {
    return this.commService.restrictConversation(id);
  }
}
