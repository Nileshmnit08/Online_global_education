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
import { CurrentUser, Roles } from '../../../common/decorators/auth.decorators';
import { AuthenticatedUser } from '../../identity/interfaces/identity.interfaces';
import {
  AdminServiceDecisionDto,
  AdminServiceQueryDto,
  CreateServicePricingDto,
  CreateTutorServiceDto,
  UpdateServiceCapacityDto,
  UpdateServiceDurationsDto,
  UpdateServiceLanguagesDto,
  UpdateTutorServiceDto,
} from './tutor-services.dto';
import { TutorServicesService } from './tutor-services.service';

@ApiTags('Tutor Teaching Services & Pricing')
@ApiBearerAuth()
@Roles('TUTOR', 'TEACHER')
@Controller('api/v1/tutors/me/services')
export class TutorServicesController {
  constructor(private readonly servicesService: TutorServicesService) {}

  @Get()
  @ApiOperation({ summary: 'List authenticated tutor teaching services' })
  listMyServices(@CurrentUser() user: AuthenticatedUser) {
    return this.servicesService.listMyServices(user.userId);
  }

  @Post()
  @ApiOperation({ summary: 'Create a new draft teaching service' })
  createService(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateTutorServiceDto) {
    return this.servicesService.createService(user.userId, dto);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get full teaching service configuration details' })
  getServiceDetail(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.servicesService.getServiceDetail(user.userId, id);
  }

  @Put(':id')
  @ApiOperation({ summary: 'Update teaching service details' })
  updateService(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTutorServiceDto,
  ) {
    return this.servicesService.updateService(user.userId, id, dto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Archive a draft teaching service' })
  archiveDraftService(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.servicesService.archiveDraftService(user.userId, id);
  }

  @Post(':id/publish')
  @Throttle({ default: { limit: 15, ttl: 60000 } })
  @ApiOperation({ summary: 'Submit teaching service for publication approval' })
  submitForPublication(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.servicesService.submitForPublication(user.userId, id);
  }

  @Post(':id/deactivate')
  @ApiOperation({ summary: 'Temporarily deactivate a teaching service' })
  deactivateService(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.servicesService.deactivateService(user.userId, id);
  }

  @Post(':id/activate')
  @ApiOperation({ summary: 'Reactivate an approved service that the tutor had deactivated' })
  activateService(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.servicesService.activateService(user.userId, id);
  }

  @Get(':id/pricing')
  @ApiOperation({ summary: 'Get active pricing and historical pricing versions' })
  getPricing(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.servicesService.getPricing(user.userId, id);
  }

  @Post(':id/pricing')
  @ApiOperation({ summary: 'Create a new versioned pricing configuration' })
  createPricing(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateServicePricingDto,
  ) {
    return this.servicesService.createPricing(user.userId, id, dto);
  }

  @Put(':id/capacity')
  @ApiOperation({ summary: 'Update student capacity for a teaching service' })
  updateCapacity(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateServiceCapacityDto,
  ) {
    return this.servicesService.updateCapacity(user.userId, id, dto);
  }

  @Put(':id/durations')
  @ApiOperation({ summary: 'Update supported session durations for a teaching service' })
  updateDurations(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateServiceDurationsDto,
  ) {
    return this.servicesService.updateDurations(user.userId, id, dto);
  }

  @Put(':id/languages')
  @ApiOperation({ summary: 'Update teaching languages for a service' })
  updateLanguages(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateServiceLanguagesDto,
  ) {
    return this.servicesService.updateLanguages(user.userId, id, dto);
  }
}

@ApiTags('Admin Tutor Service Publication')
@ApiBearerAuth()
@Roles('SUPER_ADMIN', 'PLATFORM_ADMIN', 'ACADEMIC_MANAGER')
@Controller('api/v1/admin/tutor-services')
export class AdminTutorServicesController {
  constructor(private readonly servicesService: TutorServicesService) {}

  @Get()
  @ApiOperation({ summary: 'List tutor services for admin review' })
  listAll(@Query() query: AdminServiceQueryDto) {
    return this.servicesService.listAdminServices(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get full service details for admin review' })
  getDetail(@Param('id', ParseUUIDPipe) id: string) {
    return this.servicesService.getAdminServiceDetail(id);
  }

  @Post(':id/approve')
  @ApiOperation({ summary: 'Approve tutor service for publication' })
  approve(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AdminServiceDecisionDto,
  ) {
    return this.servicesService.approveService(user.userId, id, dto);
  }

  @Post(':id/reject')
  @ApiOperation({ summary: 'Reject tutor service publication' })
  reject(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AdminServiceDecisionDto,
  ) {
    return this.servicesService.rejectService(user.userId, id, dto);
  }

  @Post(':id/suspend')
  @ApiOperation({ summary: 'Suspend tutor service' })
  suspend(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AdminServiceDecisionDto,
  ) {
    return this.servicesService.suspendService(user.userId, id, dto);
  }
}
