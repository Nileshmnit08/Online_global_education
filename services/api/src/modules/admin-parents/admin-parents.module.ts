import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module';
import { AuthorizationModule } from '../authorization/authorization.module';
import { AdminParentsController } from './admin-parents.controller';
import { AdminParentsService } from './admin-parents.service';

@Module({
  imports: [DatabaseModule, AuthorizationModule],
  controllers: [AdminParentsController],
  providers: [AdminParentsService],
  exports: [AdminParentsService],
})
export class AdminParentsModule {}
