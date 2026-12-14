import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { TutorsModule } from '../tutors/tutors.module';
import { AdminClassesController, StudentClassesController, TutorClassesController } from './classes.controller';
import { ClassesService } from './classes.service';

@Module({
  imports: [TutorsModule, NotificationsModule],
  controllers: [StudentClassesController, TutorClassesController, AdminClassesController],
  providers: [ClassesService],
})
export class ClassesModule {}
