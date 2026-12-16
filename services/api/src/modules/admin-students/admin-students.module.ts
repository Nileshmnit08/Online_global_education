import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module';
import { AuthorizationModule } from '../authorization/authorization.module';
import { AdminStudentsController } from './admin-students.controller';
import { AdminStudentsService } from './admin-students.service';

@Module({
  imports: [DatabaseModule, AuthorizationModule],
  controllers: [AdminStudentsController],
  providers: [AdminStudentsService],
  exports: [AdminStudentsService],
})
export class AdminStudentsModule {}
