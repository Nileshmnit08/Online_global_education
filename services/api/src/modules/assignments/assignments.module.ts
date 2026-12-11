import { Module } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { LearningContentModule } from '../learning-content/learning-content.module';
import { LearningDeliveryModule } from '../learning-delivery/learning-delivery.module';
import { AssignmentsController } from './assignments.controller';
import { PrismaAssignmentsRepository } from './assignments.repository';
import { ASSIGNMENTS_REPOSITORY, AssignmentsService } from './assignments.service';

@Module({
  imports: [LearningContentModule, LearningDeliveryModule],
  controllers: [AssignmentsController],
  providers: [
    PrismaService,
    {
      provide: ASSIGNMENTS_REPOSITORY,
      useClass: PrismaAssignmentsRepository,
    },
    AssignmentsService,
  ],
  exports: [AssignmentsService, ASSIGNMENTS_REPOSITORY],
})
export class AssignmentsModule {}
