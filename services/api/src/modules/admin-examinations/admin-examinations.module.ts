import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module';
import { AssessmentsModule } from '../assessments/assessments.module';
import { AuthorizationModule } from '../authorization/authorization.module';
import { AdminExaminationsController } from './admin-examinations.controller';
import { AdminExaminationsService } from './admin-examinations.service';

@Module({
  imports: [DatabaseModule, AuthorizationModule, AssessmentsModule],
  controllers: [AdminExaminationsController],
  providers: [AdminExaminationsService],
  exports: [AdminExaminationsService],
})
export class AdminExaminationsModule {}
