import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Public, Roles } from '../../../common/decorators/auth.decorators';
import { AuthenticatedUser } from '../../identity/interfaces/identity.interfaces';
import {
  AdminResolveReviewActionDto,
  AdminReviewFilterDto,
  CreateReviewDisputeDto,
  ReportReviewDto,
  SubmitTutorReviewDto,
  TutorReviewResponseDto,
  UpdateTutorReviewDto,
} from './tutor-reviews.dto';
import { TutorReviewsService } from './tutor-reviews.service';

@ApiTags('Student Tutor Reviews')
@ApiBearerAuth()
@Controller('api/v1/students/me')
export class StudentTutorReviewsController {
  constructor(private readonly reviewsService: TutorReviewsService) {}

  @Get('review-eligibility')
  @ApiOperation({ summary: 'List eligible completed sessions for student review' })
  listEligibility(@CurrentUser() user: AuthenticatedUser) {
    return this.reviewsService.listStudentEligibility(user.userId);
  }

  @Post('tutor-reviews')
  @ApiOperation({ summary: 'Submit a verified tutor review' })
  submitReview(@CurrentUser() user: AuthenticatedUser, @Body() dto: SubmitTutorReviewDto) {
    return this.reviewsService.submitStudentReview(user.userId, dto);
  }

  @Get('tutor-reviews')
  @ApiOperation({ summary: 'List reviews submitted for the student' })
  listMyReviews(@CurrentUser() user: AuthenticatedUser) {
    return this.reviewsService.listStudentReviews(user.userId);
  }

  @Put('tutor-reviews/:id')
  @ApiOperation({ summary: 'Edit eligible submitted review' })
  updateReview(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTutorReviewDto,
  ) {
    return this.reviewsService.updateStudentReview(user.userId, id, dto);
  }

  @Post('tutor-reviews/:id/report')
  @ApiOperation({ summary: 'Report an inappropriate or misleading review' })
  reportReview(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReportReviewDto,
  ) {
    return this.reviewsService.reportReview(user.userId, id, dto);
  }
}

@ApiTags('Parent Tutor Reviews')
@ApiBearerAuth()
@Controller('api/v1/parents/me/children/:studentId')
export class ParentTutorReviewsController {
  constructor(private readonly reviewsService: TutorReviewsService) {}

  @Get('review-eligibility')
  @ApiOperation({ summary: 'List eligible reviews for an authorised child' })
  listEligibility(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId', ParseUUIDPipe) studentId: string,
  ) {
    return this.reviewsService.listParentChildEligibility(user.userId, studentId);
  }

  @Post('tutor-reviews')
  @ApiOperation({ summary: 'Submit an authorised parent review for a child' })
  submitReview(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @Body() dto: SubmitTutorReviewDto,
  ) {
    return this.reviewsService.submitParentReview(user.userId, studentId, dto);
  }
}

@ApiTags('Tutor Reviews & Reputation')
@ApiBearerAuth()
@Controller('api/v1/tutors/me')
export class TutorReviewsMeController {
  constructor(private readonly reviewsService: TutorReviewsService) {}

  @Get('reviews')
  @ApiOperation({ summary: 'View published reviews for authenticated tutor' })
  listReviews(@CurrentUser() user: AuthenticatedUser) {
    return this.reviewsService.listTutorReviews(user.userId);
  }

  @Get('reputation')
  @ApiOperation({ summary: 'View reputation snapshot for authenticated tutor' })
  getReputation(@CurrentUser() user: AuthenticatedUser) {
    return this.reviewsService.getTutorReputation(user.userId);
  }

  @Post('reviews/:id/response')
  @ApiOperation({ summary: 'Respond to a published review' })
  respond(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: TutorReviewResponseDto,
  ) {
    return this.reviewsService.respondToReview(user.userId, id, dto);
  }

  @Put('reviews/:id/response')
  @ApiOperation({ summary: 'Update tutor response to a published review' })
  updateResponse(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: TutorReviewResponseDto,
  ) {
    return this.reviewsService.respondToReview(user.userId, id, dto);
  }

  @Post('reviews/:id/dispute')
  @ApiOperation({ summary: 'Raise a dispute against a review' })
  dispute(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateReviewDisputeDto,
  ) {
    return this.reviewsService.disputeReview(user.userId, id, dto);
  }
}

@ApiTags('Public Tutor Discovery Reviews')
@Controller('api/v1/discovery/tutors/:id')
export class PublicTutorReviewsController {
  constructor(private readonly reviewsService: TutorReviewsService) {}

  @Public()
  @Get('reviews')
  @ApiOperation({ summary: 'Get published reviews for a tutor' })
  getPublishedReviews(@Param('id', ParseUUIDPipe) tutorId: string) {
    return this.reviewsService.getPublicTutorReviews(tutorId);
  }

  @Public()
  @Get('rating-summary')
  @ApiOperation({ summary: 'Get public rating summary for a tutor' })
  getRatingSummary(@Param('id', ParseUUIDPipe) tutorId: string) {
    return this.reviewsService.getPublicRatingSummary(tutorId);
  }
}

@ApiTags('Admin Tutor Review Moderation & Quality')
@ApiBearerAuth()
@Roles('SUPER_ADMIN', 'PLATFORM_ADMIN', 'ACADEMIC_MANAGER', 'SUPPORT_AGENT')
@Controller('api/v1/admin')
export class AdminTutorReviewsController {
  constructor(private readonly reviewsService: TutorReviewsService) {}

  @Get('tutor-reviews')
  @ApiOperation({ summary: 'List tutor reviews moderation queue' })
  listReviews(@Query() filter: AdminReviewFilterDto) {
    return this.reviewsService.listAdminReviews(filter);
  }

  @Get('tutor-reviews/:id')
  @ApiOperation({ summary: 'Get review details for moderation' })
  getDetail(@Param('id', ParseUUIDPipe) id: string) {
    return this.reviewsService.getAdminReviewDetail(id);
  }

  @Post('tutor-reviews/:id/publish')
  @ApiOperation({ summary: 'Publish review and recalculate tutor reputation' })
  publish(@Param('id', ParseUUIDPipe) id: string) {
    return this.reviewsService.publishReview(id);
  }

  @Post('tutor-reviews/:id/reject')
  @ApiOperation({ summary: 'Reject review and recalculate tutor reputation' })
  reject(@Param('id', ParseUUIDPipe) id: string) {
    return this.reviewsService.rejectReview(id);
  }

  @Post('tutor-reviews/:id/hide')
  @ApiOperation({ summary: 'Hide review and recalculate tutor reputation' })
  hide(@Param('id', ParseUUIDPipe) id: string) {
    return this.reviewsService.hideReview(id);
  }

  @Get('tutor-review-reports')
  @ApiOperation({ summary: 'List reported reviews queue' })
  listReports() {
    return this.reviewsService.listAdminReports();
  }

  @Post('tutor-review-reports/:id/resolve')
  @ApiOperation({ summary: 'Resolve a review report' })
  resolveReport(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AdminResolveReviewActionDto,
  ) {
    return this.reviewsService.resolveReport(user.userId, id, dto);
  }

  @Get('tutor-review-disputes')
  @ApiOperation({ summary: 'List tutor review disputes queue' })
  listDisputes() {
    return this.reviewsService.listAdminDisputes();
  }

  @Post('tutor-review-disputes/:id/resolve')
  @ApiOperation({ summary: 'Resolve a tutor review dispute' })
  resolveDispute(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AdminResolveReviewActionDto,
  ) {
    return this.reviewsService.resolveDispute(user.userId, id, dto);
  }

  @Get('tutors/:id/quality-summary')
  @ApiOperation({ summary: 'Get internal tutor quality & reputation overview' })
  getQualitySummary(@Param('id', ParseUUIDPipe) tutorId: string) {
    return this.reviewsService.getAdminTutorQualitySummary(tutorId);
  }
}
