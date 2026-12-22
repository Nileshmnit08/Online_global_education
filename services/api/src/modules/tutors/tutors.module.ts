import { Module } from '@nestjs/common';
import { AcademicModule } from '../academic/academic.module';
import { AuthorizationModule } from '../authorization/authorization.module';
import { IdentityModule } from '../identity/identity.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { ParentsModule } from '../parents/parents.module';
import {
  AdminTutorAvailabilityController,
  TutorAvailabilityController,
} from './availability/tutor-availability.controller';
import { TUTOR_AVAILABILITY_REPOSITORY } from './availability/tutor-availability.interfaces';
import { TutorAvailabilityRepository } from './availability/tutor-availability.repository';
import { TutorAvailabilityService } from './availability/tutor-availability.service';
import {
  AdminTutorCommunicationController,
  ParentTutorEnquiriesController,
  StudentTutorEnquiriesController,
  TutorConsultationsController,
  TutorEnquiriesInboxController,
} from './communication/tutor-communication.controller';
import { TUTOR_COMMUNICATION_REPOSITORY } from './communication/tutor-communication.interfaces';
import { TutorCommunicationRepository } from './communication/tutor-communication.repository';
import { TutorCommunicationService } from './communication/tutor-communication.service';
import { StudentAskTutorController, TutorStudentQueriesController } from './communication/ask-tutor/ask-tutor.controller';
import { AskTutorService } from './communication/ask-tutor/ask-tutor.service';
import { QueryObjectStorage } from './communication/ask-tutor/query-object-storage';
import { StudentTutorAccess } from './communication/ask-tutor/student-tutor-access';
import {
  AdminTutorPublicationsController,
  PublicTutorDiscoveryController,
  StudentFavouriteTutorsController,
  TutorPublicProfileController,
} from './discovery/tutor-discovery.controller';
import { TUTOR_DISCOVERY_REPOSITORY } from './discovery/tutor-discovery.interfaces';
import { TutorDiscoveryRepository } from './discovery/tutor-discovery.repository';
import { TutorDiscoveryService } from './discovery/tutor-discovery.service';
import { TUTORS_REPOSITORY } from './interfaces/tutors.interfaces';
import { TutorReputationService } from './reviews/tutor-reputation.service';
import {
  AdminTutorReviewsController,
  ParentTutorReviewsController,
  PublicTutorReviewsController,
  StudentTutorReviewsController,
  TutorReviewsMeController,
} from './reviews/tutor-reviews.controller';
import { TUTOR_REVIEWS_REPOSITORY } from './reviews/tutor-reviews.interfaces';
import { TutorReviewsRepository } from './reviews/tutor-reviews.repository';
import { TutorReviewsService } from './reviews/tutor-reviews.service';
import { TutorServicePricingService } from './services/tutor-service-pricing.service';
import {
  AdminTutorServicesController,
  TutorServicesController,
} from './services/tutor-services.controller';
import { TUTOR_SERVICES_REPOSITORY } from './services/tutor-services.interfaces';
import { TutorServicesRepository } from './services/tutor-services.repository';
import { TutorServicesService } from './services/tutor-services.service';
import { AdminTutorsController, TutorsController } from './tutors.controller';
import { AdminTutorManagementService } from './admin-tutor-management.service';
import { TutorsRepository } from './tutors.repository';
import { TutorsService } from './tutors.service';

@Module({
  imports: [
    IdentityModule,
    AuthorizationModule,
    AcademicModule,
    NotificationsModule,
    ParentsModule,
  ],
  controllers: [
    TutorsController,
    AdminTutorsController,
    TutorAvailabilityController,
    AdminTutorAvailabilityController,
    TutorServicesController,
    AdminTutorServicesController,
    PublicTutorDiscoveryController,
    StudentFavouriteTutorsController,
    TutorPublicProfileController,
    AdminTutorPublicationsController,
    StudentTutorEnquiriesController,
    StudentAskTutorController,
    TutorStudentQueriesController,
    ParentTutorEnquiriesController,
    TutorEnquiriesInboxController,
    TutorConsultationsController,
    AdminTutorCommunicationController,
    StudentTutorReviewsController,
    ParentTutorReviewsController,
    TutorReviewsMeController,
    PublicTutorReviewsController,
    AdminTutorReviewsController,
  ],
  providers: [
    TutorsService,
    AdminTutorManagementService,
    TutorAvailabilityService,
    TutorServicePricingService,
    TutorServicesService,
    TutorDiscoveryService,
    TutorCommunicationService,
    StudentTutorAccess,
    AskTutorService,
    QueryObjectStorage,
    TutorReputationService,
    TutorReviewsService,
    { provide: TUTORS_REPOSITORY, useClass: TutorsRepository },
    { provide: TUTOR_AVAILABILITY_REPOSITORY, useClass: TutorAvailabilityRepository },
    { provide: TUTOR_SERVICES_REPOSITORY, useClass: TutorServicesRepository },
    { provide: TUTOR_DISCOVERY_REPOSITORY, useClass: TutorDiscoveryRepository },
    { provide: TUTOR_COMMUNICATION_REPOSITORY, useClass: TutorCommunicationRepository },
    { provide: TUTOR_REVIEWS_REPOSITORY, useClass: TutorReviewsRepository },
  ],
  exports: [
    TutorsService,
    TutorAvailabilityService,
    TutorServicePricingService,
    TutorServicesService,
    TutorDiscoveryService,
    TutorCommunicationService,
    TutorReputationService,
    TutorReviewsService,
    TUTORS_REPOSITORY,
    TUTOR_AVAILABILITY_REPOSITORY,
    TUTOR_SERVICES_REPOSITORY,
    TUTOR_DISCOVERY_REPOSITORY,
    TUTOR_COMMUNICATION_REPOSITORY,
    TUTOR_REVIEWS_REPOSITORY,
  ],
})
export class TutorsModule {}
