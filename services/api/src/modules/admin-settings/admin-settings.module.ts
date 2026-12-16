import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module';
import { AuthorizationModule } from '../authorization/authorization.module';
import { AdminSettingsController } from './admin-settings.controller';
import { AdminSettingsService } from './admin-settings.service';

@Module({
  imports: [DatabaseModule, AuthorizationModule],
  controllers: [AdminSettingsController],
  providers: [AdminSettingsService],
  exports: [AdminSettingsService],
})
export class AdminSettingsModule {}
