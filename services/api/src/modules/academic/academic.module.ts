import { Module } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { AuthorizationModule } from '../authorization/authorization.module';
import { IdentityModule } from '../identity/identity.module';
import { AcademicController } from './academic.controller';
import { AcademicRepository } from './academic.repository';
import { AcademicService } from './academic.service';
import { AcademicValidationService } from './academic-validation.service';
import { AdminAcademicController } from './admin-academic.controller';
import { AdminCalendarController } from './calendar/admin-calendar.controller';
import { CalendarController } from './calendar/calendar.controller';
import { CALENDAR_REPOSITORY } from './calendar/calendar.interfaces';
import { CalendarRepository } from './calendar/calendar.repository';
import { CalendarService } from './calendar/calendar.service';
import { COURSE_CONTENT_REPOSITORY } from './courses/course-content.interfaces';
import { CourseContentRepository } from './courses/course-content.repository';
import { CourseContentService } from './courses/course-content.service';
import { AdminGroupsController } from './groups/admin-groups.controller';
import { GroupsController } from './groups/groups.controller';
import { GROUPS_REPOSITORY } from './groups/groups.interfaces';
import { GroupsRepository } from './groups/groups.repository';
import { GroupsService } from './groups/groups.service';
import { ACADEMIC_REPOSITORY } from './interfaces/academic.interfaces';

@Module({
  imports: [IdentityModule, AuthorizationModule],
  controllers: [
    AcademicController,
    AdminAcademicController,
    CalendarController,
    AdminCalendarController,
    GroupsController,
    AdminGroupsController,
  ],
  providers: [
    PrismaService,
    AcademicService,
    AcademicValidationService,
    CourseContentService,
    CalendarService,
    GroupsService,
    { provide: ACADEMIC_REPOSITORY, useClass: AcademicRepository },
    { provide: COURSE_CONTENT_REPOSITORY, useClass: CourseContentRepository },
    { provide: CALENDAR_REPOSITORY, useClass: CalendarRepository },
    { provide: GROUPS_REPOSITORY, useClass: GroupsRepository },
  ],
  exports: [
    AcademicService,
    AcademicValidationService,
    CourseContentService,
    CalendarService,
    GroupsService,
    ACADEMIC_REPOSITORY,
    COURSE_CONTENT_REPOSITORY,
    CALENDAR_REPOSITORY,
    GROUPS_REPOSITORY,
  ],
})
export class AcademicModule {}
