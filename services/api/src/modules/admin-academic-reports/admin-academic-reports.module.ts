import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module';
import { AuthorizationModule } from '../authorization/authorization.module';
import { AdminAcademicReportsController } from './admin-academic-reports.controller';
import { AdminAcademicReportsService } from './admin-academic-reports.service';

@Module({
  imports: [DatabaseModule, AuthorizationModule],
  controllers: [AdminAcademicReportsController],
  providers: [AdminAcademicReportsService],
  exports: [AdminAcademicReportsService],
})
export class AdminAcademicReportsModule {}
