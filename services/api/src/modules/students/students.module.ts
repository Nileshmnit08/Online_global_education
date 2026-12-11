import { Module } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { AcademicModule } from '../academic/academic.module';
import { AuthorizationModule } from '../authorization/authorization.module';
import { EnrolmentModule } from '../enrolments/enrolment.module';
import { IdentityModule } from '../identity/identity.module';
import { UsersModule } from '../users/users.module';
import { STUDENTS_REPOSITORY } from './interfaces/students.interfaces';
import { StudyPlannerController } from './planner/study-planner.controller';
import { STUDY_PLANNER_REPOSITORY } from './planner/study-planner.interfaces';
import { StudyPlannerRepository } from './planner/study-planner.repository';
import { StudyPlannerService } from './planner/study-planner.service';
import { StudentsController } from './students.controller';
import { StudentsRepository } from './students.repository';
import { StudentsService } from './students.service';

@Module({
  imports: [
    IdentityModule,
    AuthorizationModule,
    UsersModule,
    AcademicModule,
    EnrolmentModule,
  ],
  controllers: [StudentsController, StudyPlannerController],
  providers: [
    PrismaService,
    StudentsService,
    StudyPlannerService,
    { provide: STUDENTS_REPOSITORY, useClass: StudentsRepository },
    { provide: STUDY_PLANNER_REPOSITORY, useClass: StudyPlannerRepository },
  ],
  exports: [StudentsService, StudyPlannerService, STUDENTS_REPOSITORY, STUDY_PLANNER_REPOSITORY],
})
export class StudentsModule {}
