import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module';
import { AuthorizationModule } from '../authorization/authorization.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { AdminCommunicationsController } from './admin-communications.controller';
import { AdminCommunicationsService } from './admin-communications.service';

@Module({
  imports: [DatabaseModule, AuthorizationModule, NotificationsModule],
  controllers: [AdminCommunicationsController],
  providers: [AdminCommunicationsService],
  exports: [AdminCommunicationsService],
})
export class AdminCommunicationsModule {}
