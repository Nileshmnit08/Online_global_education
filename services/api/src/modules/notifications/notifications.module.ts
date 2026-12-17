import { Module } from '@nestjs/common';
import { AcademicModule } from '../academic/academic.module';
import { AuthorizationModule } from '../authorization/authorization.module';
import { EnrolmentModule } from '../enrolments/enrolment.module';
import { IdentityModule } from '../identity/identity.module';
import { AnnouncementAccessService } from './announcement-access.service';
import { NotificationSyncService } from './notification-sync.service';
import { UnconfiguredEmailProvider, UnconfiguredPushProvider } from './adapters/unconfigured-providers';
import { AdminNotificationsController, NotificationJobController } from './notification-monitor.controller';
import { NotificationMonitorService } from './notification-monitor.service';
import {
  EMAIL_NOTIFICATION_PROVIDER,
  NOTIFICATIONS_REPOSITORY,
  PUSH_NOTIFICATION_PROVIDER,
} from './interfaces/notifications.interfaces';
import {
  AdminAnnouncementsController,
  StudentNotificationsController,
} from './notifications.controller';
import { NotificationsRepository } from './notifications.repository';
import { NotificationsService } from './notifications.service';

@Module({
  imports: [IdentityModule, AuthorizationModule, AcademicModule, EnrolmentModule],
  controllers: [StudentNotificationsController, AdminAnnouncementsController, AdminNotificationsController, NotificationJobController],
  providers: [
    NotificationsService,
    AnnouncementAccessService,
    NotificationSyncService,
    NotificationMonitorService,
    { provide: NOTIFICATIONS_REPOSITORY, useClass: NotificationsRepository },
    { provide: PUSH_NOTIFICATION_PROVIDER, useClass: UnconfiguredPushProvider },
    { provide: EMAIL_NOTIFICATION_PROVIDER, useClass: UnconfiguredEmailProvider },
  ],
  exports: [NotificationsService, NotificationMonitorService, NOTIFICATIONS_REPOSITORY],
})
export class NotificationsModule {}
