import { Module } from '@nestjs/common';
import { AcademicModule } from '../academic/academic.module';
import { CourseAdminController } from './course-admin.controller';
import { CourseAdminService } from './course-admin.service';

@Module({
  imports: [AcademicModule],
  controllers: [CourseAdminController],
  providers: [CourseAdminService],
})
export class CourseAdminModule {}
