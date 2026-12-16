import { Controller, Get, Headers, Post, UnauthorizedException } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { createHash, timingSafeEqual } from 'node:crypto';
import { Public, Roles } from '../../common/decorators/auth.decorators';
import { NotificationMonitorService } from './notification-monitor.service';

const digest = (value: string) => createHash('sha256').update(value).digest();

/**
 * Called by a scheduler, not by a person. It takes `Authorization: Bearer <NOTIFICATION_JOB_SECRET>`, and refuses
 * every call while no secret of at least 32 characters is configured. It returns counts only.
 */
@ApiTags('Notification job')
@Controller('api/v1/internal/notification-job')
export class NotificationJobController {
  constructor(private readonly monitor: NotificationMonitorService) {}

  private run(authorization?: string) {
    const secret = process.env.NOTIFICATION_JOB_SECRET ?? '';
    if (secret.length < 32 || !timingSafeEqual(digest(authorization ?? ''), digest(`Bearer ${secret}`))) {
      throw new UnauthorizedException();
    }
    return this.monitor.run();
  }

  @Public()
  @Post()
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @ApiOperation({ summary: 'Send due class reminders and recover unsent notices' })
  post(@Headers('authorization') authorization?: string) {
    return this.run(authorization);
  }

  /** The same, for schedulers that can only call with GET. */
  @Public()
  @Get()
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  get(@Headers('authorization') authorization?: string) {
    return this.run(authorization);
  }
}

@ApiTags('Admin Notifications')
@ApiBearerAuth()
@Roles('SUPER_ADMIN', 'PLATFORM_ADMIN', 'OPERATIONS_ADMIN')
@Controller('api/v1/admin/notifications')
export class AdminNotificationsController {
  constructor(private readonly monitor: NotificationMonitorService) {}

  @Get('stats')
  stats() {
    return this.monitor.stats();
  }

  @Get('failures')
  failures() {
    return this.monitor.failures();
  }

  @Get('events')
  events() {
    return this.monitor.events();
  }

  @Post('retry')
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @ApiOperation({ summary: 'Run the notification job now' })
  retry() {
    return this.monitor.run();
  }
}
