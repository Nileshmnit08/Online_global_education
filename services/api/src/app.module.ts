import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { GlobalExceptionFilter } from './common/filters/global-exception.filter';
import { ResponseEnvelopeInterceptor } from './common/interceptors/response-envelope.interceptor';
import { AcademicModule } from './modules/academic/academic.module';
import { AuthorizationModule } from './modules/authorization/authorization.module';
import { EnrolmentModule } from './modules/enrolments/enrolment.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { ParentsModule } from './modules/parents/parents.module';
import { StudentsModule } from './modules/students/students.module';
import { TutorsModule } from './modules/tutors/tutors.module';
import { AcademicOversightModule } from './modules/academic-oversight/academic-oversight.module';
import { TutorWorkspaceModule } from './modules/tutor-workspace/tutor-workspace.module';
import { PermissionGuard } from './modules/authorization/permission.guard';
import { PolicyGuard } from './modules/authorization/policy.guard';
import { JwtAuthGuard } from './modules/identity/guards/jwt-auth.guard';
import { RolesGuard } from './modules/identity/guards/roles.guard';
import { IdentityModule } from './modules/identity/identity.module';
import { DatabaseModule } from './database/database.module';
import { HealthController } from './health.controller';
import { AssessmentsModule } from './modules/assessments/assessments.module';
import { CertificatesModule } from './modules/certificates/certificates.module';
import { ClassesModule } from './modules/classes/classes.module';
import { CommunicationsModule } from './modules/communications/communications.module';
import { CourseAdminModule } from './modules/course-admin/course-admin.module';
import { CourseAiModule } from './modules/course-ai/course-ai.module';
import { AssignmentsModule } from './modules/assignments/assignments.module';
import { LearningAnalyticsModule } from './modules/learning-analytics/learning-analytics.module';
import { LearningContentModule } from './modules/learning-content/learning-content.module';
import { LearningDeliveryModule } from './modules/learning-delivery/learning-delivery.module';
import { UsersModule } from './modules/users/users.module';
import { AccountAdminModule } from './modules/account-admin/account-admin.module';
import { AdminDashboardModule } from './modules/admin-dashboard/admin-dashboard.module';
import { AdminParentsModule } from './modules/admin-parents/admin-parents.module';
import { AdminStudentsModule } from './modules/admin-students/admin-students.module';
import { AdminAssignmentsModule } from './modules/admin-assignments/admin-assignments.module';
import { AdminExaminationsModule } from './modules/admin-examinations/admin-examinations.module';
import { AdminAcademicReportsModule } from './modules/admin-academic-reports/admin-academic-reports.module';
import { AdminCommunicationsModule } from './modules/admin-communications/admin-communications.module';
import { AdminSettingsModule } from './modules/admin-settings/admin-settings.module';
import { AttendanceModule } from './modules/attendance/attendance.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    DatabaseModule,
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => [
        {
          ttl: Number(config.get('THROTTLE_TTL_MS', 60000)),
          limit: Number(config.get('THROTTLE_LIMIT', 60)),
        },
      ],
    }),
    IdentityModule,
    AuthorizationModule,
    UsersModule,
    AccountAdminModule,
    AdminDashboardModule,
    AdminParentsModule,
    AdminStudentsModule,
    AdminAssignmentsModule,
    AdminExaminationsModule,
    AdminAcademicReportsModule,
    AdminCommunicationsModule,
    AdminSettingsModule,
    AttendanceModule,
    AcademicModule,
    EnrolmentModule,
    StudentsModule,
    ParentsModule,
    NotificationsModule,
    TutorsModule,
    TutorWorkspaceModule,
    AcademicOversightModule,
    LearningContentModule,
    LearningDeliveryModule,
    AssignmentsModule,
    AssessmentsModule,
    LearningAnalyticsModule,
    CourseAdminModule,
    CourseAiModule,
    CertificatesModule,
    CommunicationsModule,
    ClassesModule,
  ],
  controllers: [HealthController],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_GUARD, useClass: PermissionGuard },
    { provide: APP_GUARD, useClass: PolicyGuard },
    { provide: APP_FILTER, useClass: GlobalExceptionFilter },
    { provide: APP_INTERCEPTOR, useClass: ResponseEnvelopeInterceptor },
  ],
})
export class AppModule {}
