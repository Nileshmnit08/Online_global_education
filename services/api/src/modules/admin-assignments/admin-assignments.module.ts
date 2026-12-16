import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module';
import { AuthorizationModule } from '../authorization/authorization.module';
import { AdminAssignmentsController } from './admin-assignments.controller';
import { AdminAssignmentsService } from './admin-assignments.service';

@Module({
  imports: [DatabaseModule, AuthorizationModule],
  controllers: [AdminAssignmentsController],
  providers: [AdminAssignmentsService],
  exports: [AdminAssignmentsService],
})
export class AdminAssignmentsModule {}
