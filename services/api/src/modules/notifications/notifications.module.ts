import { Module } from '@nestjs/common';
import { AcademicModule } from '../academic/academic.module';
import { AuthorizationModule } from '../authorization/authorization.module';
import { EnrolmentModule } from '../enrolments/enrolment.module';
import { IdentityModule } from '../identity/identity.module';
import { AnnouncementAccessService } from './announcement-access.service';
import { NotificationSyncService } from './notification-sync.service';
import {
  MockEmailNotificationAdapter,
  MockPushAdapter,
} from './adapters/mock-notification-providers';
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
  controllers: [StudentNotificationsController, AdminAnnouncementsController],
  providers: [
    NotificationsService,
    AnnouncementAccessService,
    NotificationSyncService,
    { provide: NOTIFICATIONS_REPOSITORY, useClass: NotificationsRepository },
    { provide: PUSH_NOTIFICATION_PROVIDER, useClass: MockPushAdapter },
    { provide: EMAIL_NOTIFICATION_PROVIDER, useClass: MockEmailNotificationAdapter },
  ],
  exports: [NotificationsService, NOTIFICATIONS_REPOSITORY],
})
export class NotificationsModule {}
