import { Module } from '@nestjs/common';
import { AcademicModule } from '../academic/academic.module';
import { CourseAdminController } from './course-admin.controller';
import { CourseAdminService } from './course-admin.service';
import { TutorCoursesController } from './tutor-courses.controller';
import { TutorCoursesService } from './tutor-courses.service';

@Module({
  imports: [AcademicModule],
  controllers: [CourseAdminController, TutorCoursesController],
  providers: [CourseAdminService, TutorCoursesService],
})
export class CourseAdminModule {}
