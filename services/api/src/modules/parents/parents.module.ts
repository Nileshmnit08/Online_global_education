import { Module } from '@nestjs/common';
import { AcademicModule } from '../academic/academic.module';
import { AssignmentsModule } from '../assignments/assignments.module';
import { AuthorizationModule } from '../authorization/authorization.module';
import { EnrolmentModule } from '../enrolments/enrolment.module';
import { IdentityModule } from '../identity/identity.module';
import { LearningContentModule } from '../learning-content/learning-content.module';
import { UsersModule } from '../users/users.module';
import { ParentAcademicRecordController } from './academic-record/parent-academic-record.controller';
import { ParentAcademicRecordService } from './academic-record/parent-academic-record.service';
import { ParentAssignmentsController } from './assignments/parent-assignments.controller';
import { ParentAssignmentsService } from './assignments/parent-assignments.service';
import { ParentClassesController } from './classes/parent-classes.controller';
import { ParentClassesService } from './classes/parent-classes.service';
import { PARENTS_REPOSITORY } from './interfaces/parents.interfaces';
import {
  DefaultAcademicCalendarProvider,
  DefaultAssessmentSummaryProvider,
  DefaultAttendanceSummaryProvider,
  DefaultLearningProgressProvider,
} from './monitoring/default-monitoring-providers';
import {
  ACADEMIC_CALENDAR_PROVIDER,
  ASSESSMENT_SUMMARY_PROVIDER,
  ASSIGNMENT_SUMMARY_PROVIDER,
  ATTENDANCE_SUMMARY_PROVIDER,
  CLASS_SCHEDULE_PROVIDER,
  LEARNING_PROGRESS_PROVIDER,
} from './monitoring/monitoring-providers.interfaces';
import { ParentMonitoringService } from './monitoring/parent-monitoring.service';
import { ParentsController } from './parents.controller';
import { ParentsRepository } from './parents.repository';
import { ParentsService } from './parents.service';

@Module({
  imports: [
    IdentityModule,
    AuthorizationModule,
    UsersModule,
    AcademicModule,
    EnrolmentModule,
    AssignmentsModule,
    LearningContentModule,
  ],
  controllers: [ParentsController, ParentAssignmentsController, ParentClassesController, ParentAcademicRecordController],
  providers: [
    ParentsService,
    ParentAcademicRecordService,
    ParentMonitoringService,
    ParentAssignmentsService,
    ParentClassesService,
    { provide: PARENTS_REPOSITORY, useClass: ParentsRepository },
    { provide: ATTENDANCE_SUMMARY_PROVIDER, useClass: DefaultAttendanceSummaryProvider },
    { provide: ASSIGNMENT_SUMMARY_PROVIDER, useExisting: ParentAssignmentsService },
    { provide: ASSESSMENT_SUMMARY_PROVIDER, useClass: DefaultAssessmentSummaryProvider },
    { provide: LEARNING_PROGRESS_PROVIDER, useClass: DefaultLearningProgressProvider },
    { provide: ACADEMIC_CALENDAR_PROVIDER, useClass: DefaultAcademicCalendarProvider },
    { provide: CLASS_SCHEDULE_PROVIDER, useExisting: ParentClassesService },
  ],
  exports: [ParentsService, ParentMonitoringService, PARENTS_REPOSITORY],
})
export class ParentsModule {}
