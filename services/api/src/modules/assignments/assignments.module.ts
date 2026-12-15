import { Module } from '@nestjs/common';
import { LearningContentModule } from '../learning-content/learning-content.module';
import { AssignmentsController } from './assignments.controller';
import { PrismaAssignmentsRepository } from './assignments.repository';
import { ASSIGNMENTS_REPOSITORY, AssignmentsService } from './assignments.service';
import { TutorAssignmentsController } from './tutor-assignments.controller';
import { TutorAssignmentsService } from './tutor-assignments.service';

@Module({
  imports: [LearningContentModule],
  controllers: [AssignmentsController, TutorAssignmentsController],
  providers: [
    TutorAssignmentsService,
    {
      provide: ASSIGNMENTS_REPOSITORY,
      useClass: PrismaAssignmentsRepository,
    },
    AssignmentsService,
  ],
  exports: [AssignmentsService, ASSIGNMENTS_REPOSITORY],
})
export class AssignmentsModule {}
