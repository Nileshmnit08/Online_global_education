import { Module } from '@nestjs/common';
import { AcademicModule } from '../academic/academic.module';
import { AuthorizationModule } from '../authorization/authorization.module';
import { IdentityModule } from '../identity/identity.module';
import { AdminEnrolmentController } from './admin-enrolment.controller';
import { EnrolmentValidationService } from './enrolment-validation.service';
import { EnrolmentController } from './enrolment.controller';
import { EnrolmentRepository } from './enrolment.repository';
import { EnrolmentService } from './enrolment.service';
import { ENROLMENT_REPOSITORY } from './interfaces/enrolment.interfaces';

@Module({
  imports: [IdentityModule, AuthorizationModule, AcademicModule],
  controllers: [EnrolmentController, AdminEnrolmentController],
  providers: [
    EnrolmentValidationService,
    EnrolmentService,
    { provide: ENROLMENT_REPOSITORY, useClass: EnrolmentRepository },
  ],
  exports: [EnrolmentService, EnrolmentValidationService, ENROLMENT_REPOSITORY],
})
export class EnrolmentModule {}
