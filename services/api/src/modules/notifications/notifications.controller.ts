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
import { CurrentUser, Roles } from '../../common/decorators/auth.decorators';
import { AuthenticatedUser } from '../identity/interfaces/identity.interfaces';
import {
  AudienceQueryDto,
  CreateAnnouncementDto,
  NotificationInboxQueryDto,
  PublishAnnouncementDto,
  RegisterDeviceTokenDto,
  UpdateAnnouncementDto,
  UpdateNotificationPreferencesDto,
} from './dto/notifications.dto';
import { AnnouncementAccessService } from './announcement-access.service';
import { NotificationSyncService } from './notification-sync.service';
import { NotificationsService } from './notifications.service';

@ApiTags('Student Notifications & Announcements')
@ApiBearerAuth()
@Controller('api/v1/students/me')
export class StudentNotificationsController {
  constructor(
    private readonly notificationsService: NotificationsService,
    private readonly sync: NotificationSyncService,
  ) {}

  @Get('notifications')
  @ApiOperation({ summary: 'List student notifications with category/unread filters' })
  async listNotifications(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: NotificationInboxQueryDto,
  ) {
    // Looks again unless it looked a moment ago (this person's own records only; nothing is shared between people).
    await this.sync.syncForInbox(user);
    return this.notificationsService.listInbox(user.userId, query);
  }

  @Get('notifications/unread-count')
  @ApiOperation({ summary: 'Get unread notification count' })
  async getUnreadCount(@CurrentUser() user: AuthenticatedUser) {
    await this.sync.syncIfStale(user);
    return this.notificationsService.getUnreadCount(user.userId);
  }

  @Get('notifications/:id')
  @ApiOperation({ summary: 'Get notification detail and delivery attempts' })
  getNotificationDetail(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.notificationsService.getNotificationDetail(user.userId, id);
  }

  @Post('notifications/:id/read')
  @ApiOperation({ summary: 'Mark notification as read' })
  markAsRead(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.notificationsService.markAsRead(user.userId, id);
  }

  @Post('notifications/:id/unread')
  @ApiOperation({ summary: 'Mark notification as unread' })
  markAsUnread(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.notificationsService.markAsUnread(user.userId, id);
  }

  @Post('notifications/read-all')
  @ApiOperation({ summary: 'Mark all notifications as read' })
  markAllAsRead(@CurrentUser() user: AuthenticatedUser) {
    return this.notificationsService.markAllAsRead(user.userId);
  }

  @Post('notifications/:id/archive')
  @ApiOperation({ summary: 'Archive notification' })
  archiveNotification(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.notificationsService.archiveNotification(user.userId, id);
  }

  @Get('notification-preferences')
  @ApiOperation({ summary: 'Get student notification preferences' })
  getPreferences(@CurrentUser() user: AuthenticatedUser) {
    return this.notificationsService.getPreferences(user.userId);
  }

  @Put('notification-preferences')
  @ApiOperation({ summary: 'Update student notification preferences' })
  updatePreferences(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateNotificationPreferencesDto,
  ) {
    return this.notificationsService.updatePreferences(user.userId, dto);
  }

  @Post('devices')
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @ApiOperation({ summary: 'Register or update a mobile/web push device token' })
  registerDevice(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: RegisterDeviceTokenDto,
  ) {
    return this.notificationsService.registerDevice(user.userId, dto);
  }

  @Delete('devices/:id')
  @ApiOperation({ summary: 'Remove a registered device token' })
  removeDevice(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.notificationsService.removeDevice(user.userId, id);
  }

  @Get('announcements')
  @ApiOperation({ summary: 'List eligible published announcements for the student' })
  listAnnouncements(@CurrentUser() user: AuthenticatedUser) {
    return this.notificationsService.listStudentAnnouncements(user.userId);
  }

  @Get('announcements/:id')
  @ApiOperation({ summary: 'Get announcement detail if eligible' })
  getAnnouncementDetail(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.notificationsService.getStudentAnnouncementDetail(user.userId, id);
  }
}

@ApiTags('Admin Announcements')
@ApiBearerAuth()
@Roles('SUPER_ADMIN', 'PLATFORM_ADMIN', 'OPERATIONS_ADMIN', 'ACADEMIC_ADMIN', 'INSTITUTION_ADMIN', 'ACADEMIC_MANAGER', 'TUTOR')
@Controller('api/v1/admin/announcements')
export class AdminAnnouncementsController {
  constructor(
    private readonly notificationsService: NotificationsService,
    private readonly access: AnnouncementAccessService,
  ) {}

  @Post()
  @ApiOperation({ summary: 'Create a draft announcement' })
  async create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateAnnouncementDto) {
    await this.access.assertCanTarget(user, dto);
    return this.notificationsService.createAnnouncement(user.userId, dto);
  }

  @Get('audience')
  @ApiOperation({ summary: 'How many accounts an audience covers, after checking the caller may address it' })
  async audience(@CurrentUser() user: AuthenticatedUser, @Query() query: AudienceQueryDto) {
    await this.access.assertCanTarget(user, query);
    return { recipients: await this.access.audienceSize(query.targetType, query.courseId) };
  }

  @Put(':id')
  @ApiOperation({ summary: 'Update a draft or published announcement' })
  async update(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateAnnouncementDto) {
    await this.access.assertCanManage(user, id);
    return this.notificationsService.updateAnnouncement(id, dto);
  }

  @Post(':id/publish')
  @ApiOperation({ summary: 'Publish an announcement now, or schedule it' })
  async publish(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: PublishAnnouncementDto) {
    await this.access.assertCanManage(user, id);
    return this.notificationsService.publishAnnouncement(id, dto.publishAt);
  }

  @Post(':id/cancel')
  @ApiOperation({ summary: 'Cancel an announcement' })
  async cancel(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    await this.access.assertCanManage(user, id);
    return this.notificationsService.cancelAnnouncement(id);
  }

  @Get()
  @ApiOperation({ summary: 'Announcement history: all for platform administrators, otherwise your own' })
  async listAll(@CurrentUser() user: AuthenticatedUser) {
    const { announcements } = await this.notificationsService.listAdminAnnouncements();
    const mine = this.access.visibleTo(user, announcements);
    const reach = await this.access.reach(mine.map((a) => a.id));
    return { announcements: mine.map((a) => ({ ...a, ...(reach.get(a.id) ?? { delivered: 0, read: 0 }) })) };
  }
}
