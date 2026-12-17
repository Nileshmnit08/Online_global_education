import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module';
import { AuthorizationModule } from '../authorization/authorization.module';
import { AttendanceController } from './attendance.controller';
import { AttendanceService } from './attendance.service';

@Module({
  imports: [DatabaseModule, AuthorizationModule],
  controllers: [AttendanceController],
  providers: [AttendanceService],
  exports: [AttendanceService],
})
export class AttendanceModule {}
