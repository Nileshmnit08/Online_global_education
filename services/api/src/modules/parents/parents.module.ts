import { Module } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { AcademicModule } from '../academic/academic.module';
import { AuthorizationModule } from '../authorization/authorization.module';
import { EnrolmentModule } from '../enrolments/enrolment.module';
import { IdentityModule } from '../identity/identity.module';
import { UsersModule } from '../users/users.module';
import { PARENTS_REPOSITORY } from './interfaces/parents.interfaces';
import {
  DefaultAcademicCalendarProvider,
  DefaultAssessmentSummaryProvider,
  DefaultAssignmentSummaryProvider,
  DefaultAttendanceSummaryProvider,
  DefaultClassScheduleProvider,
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
  ],
  controllers: [ParentsController],
  providers: [
    PrismaService,
    ParentsService,
    ParentMonitoringService,
    { provide: PARENTS_REPOSITORY, useClass: ParentsRepository },
    { provide: ATTENDANCE_SUMMARY_PROVIDER, useClass: DefaultAttendanceSummaryProvider },
    { provide: ASSIGNMENT_SUMMARY_PROVIDER, useClass: DefaultAssignmentSummaryProvider },
    { provide: ASSESSMENT_SUMMARY_PROVIDER, useClass: DefaultAssessmentSummaryProvider },
    { provide: LEARNING_PROGRESS_PROVIDER, useClass: DefaultLearningProgressProvider },
    { provide: ACADEMIC_CALENDAR_PROVIDER, useClass: DefaultAcademicCalendarProvider },
    { provide: CLASS_SCHEDULE_PROVIDER, useClass: DefaultClassScheduleProvider },
  ],
  exports: [ParentsService, ParentMonitoringService, PARENTS_REPOSITORY],
})
export class ParentsModule {}
