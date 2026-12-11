import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser, Public, Roles } from '../../../common/decorators/auth.decorators';
import { AuthenticatedUser } from '../../identity/interfaces/identity.interfaces';
import {
  AdminPublicationDecisionDto,
  AdminPublicationQueryDto,
  DiscoverySearchQueryDto,
  UpdatePublicProfileDto,
} from './tutor-discovery.dto';
import { TutorDiscoveryService } from './tutor-discovery.service';

@ApiTags('Public Tutor Discovery')
@Controller('api/v1/discovery/tutors')
export class PublicTutorDiscoveryController {
  constructor(private readonly discoveryService: TutorDiscoveryService) {}

  @Public()
  @Get()
  @Throttle({ default: { limit: 60, ttl: 60000 } })
  @ApiOperation({ summary: 'Browse published tutors' })
  browseTutors(@Query() query: DiscoverySearchQueryDto) {
    return this.discoveryService.searchTutors(null, query);
  }

  @Public()
  @Get('search')
  @Throttle({ default: { limit: 60, ttl: 60000 } })
  @ApiOperation({ summary: 'Search published tutors with filters and ranking' })
  searchTutors(@Query() query: DiscoverySearchQueryDto) {
    return this.discoveryService.searchTutors(null, query);
  }

  @Public()
  @Get('filters')
  @ApiOperation({ summary: 'Get available filter facets from published tutors' })
  getFilters() {
    return this.discoveryService.getAvailableFilters();
  }

  @Public()
  @Get(':slug')
  @ApiOperation({ summary: 'Get public tutor profile by SEO slug' })
  getProfileBySlug(@Param('slug') slug: string) {
    return this.discoveryService.getPublicProfileBySlug(slug);
  }

  @Public()
  @Get(':id/services')
  @ApiOperation({ summary: 'Get published teaching services for a tutor' })
  getPublishedServices(@Param('id', ParseUUIDPipe) id: string) {
    return this.discoveryService.getPublishedServicesForTutor(id);
  }

  @Public()
  @Get(':id/availability')
  @ApiOperation({ summary: 'Get read-only availability preview for a published tutor' })
  getAvailabilityPreview(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('fromDate') fromDate?: string,
    @Query('toDate') toDate?: string,
    @Query('viewerTimezone') viewerTimezone?: string,
  ) {
    return this.discoveryService.getAvailabilityPreview(id, fromDate, toDate, viewerTimezone);
  }
}

@ApiTags('Student Favourite Tutors')
@ApiBearerAuth()
@Controller('api/v1/students/me/favourite-tutors')
export class StudentFavouriteTutorsController {
  constructor(private readonly discoveryService: TutorDiscoveryService) {}

  @Get()
  @ApiOperation({ summary: 'List student saved/favourite tutors' })
  listFavourites(@CurrentUser() user: AuthenticatedUser) {
    return this.discoveryService.listFavouriteTutors(user.userId);
  }

  @Post(':id')
  @ApiOperation({ summary: 'Save tutor to student shortlist' })
  addFavourite(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) tutorId: string,
  ) {
    return this.discoveryService.addFavouriteTutor(user.userId, tutorId);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Remove tutor from student shortlist' })
  removeFavourite(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) tutorId: string,
  ) {
    return this.discoveryService.removeFavouriteTutor(user.userId, tutorId);
  }
}

@ApiTags('Tutor Public Profile & Publication')
@ApiBearerAuth()
@Controller('api/v1/tutors/me/public-profile')
export class TutorPublicProfileController {
  constructor(private readonly discoveryService: TutorDiscoveryService) {}

  @Get()
  @ApiOperation({ summary: 'Get tutor public profile settings' })
  getMyPublicProfile(@CurrentUser() user: AuthenticatedUser) {
    return this.discoveryService.getMyPublicProfile(user.userId);
  }

  @Put()
  @ApiOperation({ summary: 'Update tutor public profile visibility & SEO slug' })
  updateMyPublicProfile(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdatePublicProfileDto,
  ) {
    return this.discoveryService.updateMyPublicProfile(user.userId, dto);
  }

  @Post('submit')
  @ApiOperation({ summary: 'Submit public profile for admin publication review' })
  submitForReview(@CurrentUser() user: AuthenticatedUser) {
    return this.discoveryService.submitForPublicationReview(user.userId);
  }

  @Post('publish')
  @ApiOperation({ summary: 'Publish approved tutor profile to discovery' })
  publish(@CurrentUser() user: AuthenticatedUser) {
    return this.discoveryService.publishMyProfile(user.userId);
  }

  @Post('unpublish')
  @ApiOperation({ summary: 'Unpublish tutor profile from discovery' })
  unpublish(@CurrentUser() user: AuthenticatedUser) {
    return this.discoveryService.unpublishMyProfile(user.userId);
  }

  @Get('status')
  @ApiOperation({ summary: 'Get tutor publication status' })
  getStatus(@CurrentUser() user: AuthenticatedUser) {
    return this.discoveryService.getMyPublicationStatus(user.userId);
  }
}

@ApiTags('Admin Tutor Publication Review')
@ApiBearerAuth()
@Roles('SUPER_ADMIN', 'PLATFORM_ADMIN', 'ACADEMIC_MANAGER')
@Controller('api/v1/admin/tutor-publications')
export class AdminTutorPublicationsController {
  constructor(private readonly discoveryService: TutorDiscoveryService) {}

  @Get()
  @ApiOperation({ summary: 'List tutor publication review queue' })
  listQueue(@Query() query: AdminPublicationQueryDto) {
    return this.discoveryService.listAdminPublications(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get tutor publication review details' })
  getDetail(@Param('id', ParseUUIDPipe) tutorId: string) {
    return this.discoveryService.getAdminPublicationDetail(tutorId);
  }

  @Post(':id/approve')
  @ApiOperation({ summary: 'Approve tutor profile publication' })
  approve(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) tutorId: string,
    @Body() dto: AdminPublicationDecisionDto,
  ) {
    return this.discoveryService.approvePublication(user.userId, tutorId, dto);
  }

  @Post(':id/reject')
  @ApiOperation({ summary: 'Reject tutor profile publication' })
  reject(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) tutorId: string,
    @Body() dto: AdminPublicationDecisionDto,
  ) {
    return this.discoveryService.rejectPublication(user.userId, tutorId, dto);
  }

  @Post(':id/suspend')
  @ApiOperation({ summary: 'Suspend tutor profile publication' })
  suspend(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) tutorId: string,
    @Body() dto: AdminPublicationDecisionDto,
  ) {
    return this.discoveryService.suspendPublication(user.userId, tutorId, dto);
  }
}
