import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { tutorCourseIds } from '../../learning-content/tutor-course-access';
import {
  ITutorAvailabilityRepository,
  TUTOR_AVAILABILITY_REPOSITORY,
} from '../availability/tutor-availability.interfaces';
import { ITutorsRepository, TUTORS_REPOSITORY, TutorProfileRecord } from '../interfaces/tutors.interfaces';
import { TutorServicePricingService } from './tutor-service-pricing.service';
import {
  AdminServiceDecisionDto,
  AdminServiceQueryDto,
  CreateServicePricingDto,
  CreateTutorServiceDto,
  UpdateServiceCapacityDto,
  UpdateServiceDurationsDto,
  UpdateServiceLanguagesDto,
  UpdateTutorServiceDto,
} from './tutor-services.dto';
import { ITutorServicesRepository, TUTOR_SERVICES_REPOSITORY } from './tutor-services.interfaces';

@Injectable()
export class TutorServicesService {
  constructor(
    @Inject(TUTOR_SERVICES_REPOSITORY) private readonly servicesRepo: ITutorServicesRepository,
    @Inject(TUTORS_REPOSITORY) private readonly tutorsRepo: ITutorsRepository,
    @Inject(TUTOR_AVAILABILITY_REPOSITORY) private readonly availRepo: ITutorAvailabilityRepository,
    private readonly pricingService: TutorServicePricingService,
    @Optional() private readonly prisma?: PrismaService,
  ) {}

  async listMyServices(userId: string) {
    const tutor = await this.requireTutorProfile(userId);
    const services = await this.servicesRepo.listServicesByTutor(tutor.id);
    return {
      services: await Promise.all(
        services.map(async (s) => ({ ...s, activePricing: (await this.pricingService.getServicePricing(s.id)).activePricing })),
      ),
    };
  }

  async createService(userId: string, dto: CreateTutorServiceDto) {
    const tutor = await this.requireApprovedTutor(userId);
    const expertise = await this.tutorsRepo.listExpertise(tutor.id);
    const matchesExpertise = expertise.some(
      (e) => e.educationPathwayId === dto.academicPathwayId && e.subjectId === dto.subjectId,
    );
    if (!matchesExpertise) {
      throw new BadRequestException(
        'Service pathway and subject must match verified tutor expertise',
      );
    }
    if (dto.courseId) {
      // Only a course this tutor teaches. Without database access, fall back to the narrower expertise list.
      const taught = this.prisma
        ? await tutorCourseIds(this.prisma, userId, dto.courseId)
        : expertise.map((e) => e.courseId).filter((id) => id === dto.courseId);
      if (!taught.length) throw new ForbiddenException('You can only link a service to a course you teach');
    }

    const service = await this.servicesRepo.createService({
      tutorId: tutor.id,
      serviceTitle: dto.serviceTitle.trim(),
      serviceDescription: dto.serviceDescription ?? null,
      serviceType: dto.serviceType,
      teachingFormat: dto.teachingFormat,
      academicPathwayId: dto.academicPathwayId,
      subjectId: dto.subjectId,
      courseId: dto.courseId ?? null,
      educationLevelId: dto.educationLevelId ?? null,
      serviceStatus: 'DRAFT',
      publicationStatus: 'DRAFT',
    });

    await this.servicesRepo.upsertCapacity(service.id, {
      minimumStudents: 1,
      maximumStudents: dto.serviceType === 'ONE_TO_ONE' ? 1 : 10,
      recommendedStudents: dto.serviceType === 'ONE_TO_ONE' ? 1 : 5,
    });

    await this.servicesRepo.upsertPolicy(service.id, {
      cancellationPolicyCode: dto.cancellationPolicyCode ?? 'STANDARD_24H',
      reschedulingPolicyCode: dto.reschedulingPolicyCode ?? 'STANDARD_12H',
      noShowPolicyCode: 'PLATFORM_STANDARD',
    });

    return this.getServiceDetail(userId, service.id);
  }

  async getServiceDetail(userId: string, serviceId: string) {
    const tutor = await this.requireTutorProfile(userId);
    const service = await this.requireOwnedService(tutor.id, serviceId);
    const [durations, languages, capacity, pricing, packages, policy] = await Promise.all([
      this.servicesRepo.listDurations(serviceId),
      this.servicesRepo.listLanguages(serviceId),
      this.servicesRepo.getCapacity(serviceId),
      this.pricingService.getServicePricing(serviceId),
      this.servicesRepo.listPackages(serviceId),
      this.servicesRepo.getPolicy(serviceId),
    ]);
    return {
      service,
      durations,
      languages,
      capacity,
      ...pricing,
      packages,
      policy,
    };
  }

  async updateService(userId: string, serviceId: string, dto: UpdateTutorServiceDto) {
    const tutor = await this.requireTutorProfile(userId);
    await this.requireOwnedService(tutor.id, serviceId);
    return this.servicesRepo.updateService(serviceId, {
      ...(dto.serviceTitle !== undefined ? { serviceTitle: dto.serviceTitle.trim() } : {}),
      ...(dto.serviceDescription !== undefined
        ? { serviceDescription: dto.serviceDescription }
        : {}),
      ...(dto.teachingFormat !== undefined ? { teachingFormat: dto.teachingFormat } : {}),
    });
  }

  async archiveDraftService(userId: string, serviceId: string) {
    const tutor = await this.requireTutorProfile(userId);
    const service = await this.requireOwnedService(tutor.id, serviceId);
    if (service.publicationStatus === 'APPROVED') {
      throw new BadRequestException('Approved services must be deactivated instead of deleted');
    }
    return this.servicesRepo.updateService(serviceId, { serviceStatus: 'ARCHIVED' });
  }

  async submitForPublication(userId: string, serviceId: string) {
    const tutor = await this.requireApprovedTutor(userId);
    const service = await this.requireOwnedService(tutor.id, serviceId);
    if (service.publicationStatus === 'SUSPENDED') {
      throw new BadRequestException('Suspended services cannot be submitted for publication');
    }
    const { activePricing } = await this.pricingService.getServicePricing(serviceId);
    if (!activePricing) {
      throw new BadRequestException('Active pricing is required before submitting for publication');
    }
    return this.servicesRepo.updateService(serviceId, {
      publicationStatus: 'PENDING_APPROVAL',
    });
  }

  async deactivateService(userId: string, serviceId: string) {
    const tutor = await this.requireTutorProfile(userId);
    await this.requireOwnedService(tutor.id, serviceId);
    return this.servicesRepo.updateService(serviceId, { serviceStatus: 'INACTIVE' });
  }

  /** Undoes a tutor's own deactivation. It never approves anything: only an approved service can become active. */
  async activateService(userId: string, serviceId: string) {
    const tutor = await this.requireApprovedTutor(userId);
    const service = await this.requireOwnedService(tutor.id, serviceId);
    if (service.publicationStatus !== 'APPROVED' || service.serviceStatus !== 'INACTIVE') {
      throw new BadRequestException('Only an approved, deactivated service can be activated');
    }
    return this.servicesRepo.updateService(serviceId, { serviceStatus: 'ACTIVE' });
  }

  async getPricing(userId: string, serviceId: string) {
    const tutor = await this.requireTutorProfile(userId);
    await this.requireOwnedService(tutor.id, serviceId);
    return this.pricingService.getServicePricing(serviceId);
  }

  async createPricing(userId: string, serviceId: string, dto: CreateServicePricingDto) {
    const tutor = await this.requireApprovedTutor(userId);
    await this.requireOwnedService(tutor.id, serviceId);
    return this.pricingService.createPricingVersion(serviceId, dto);
  }

  async updateCapacity(userId: string, serviceId: string, dto: UpdateServiceCapacityDto) {
    const tutor = await this.requireTutorProfile(userId);
    const service = await this.requireOwnedService(tutor.id, serviceId);

    if (service.serviceType === 'ONE_TO_ONE' && dto.maximumStudents > 1) {
      throw new BadRequestException('ONE_TO_ONE services cannot have maximumStudents > 1');
    }
    if (dto.maximumStudents < dto.minimumStudents) {
      throw new BadRequestException('maximumStudents must be >= minimumStudents');
    }
    return this.servicesRepo.upsertCapacity(serviceId, {
      minimumStudents: dto.minimumStudents,
      maximumStudents: dto.maximumStudents,
      recommendedStudents: dto.recommendedStudents ?? null,
    });
  }

  async updateDurations(userId: string, serviceId: string, dto: UpdateServiceDurationsDto) {
    const tutor = await this.requireTutorProfile(userId);
    await this.requireOwnedService(tutor.id, serviceId);

    const tutorDurations = await this.availRepo.listDurationPreferences(tutor.id);
    if (tutorDurations.length > 0) {
      const enabledSet = new Set(
        tutorDurations.filter((d) => d.isEnabled).map((d) => d.durationMinutes),
      );
      for (const item of dto.durations) {
        if (item.isEnabled && !enabledSet.has(item.durationMinutes)) {
          throw new BadRequestException(
            `Duration ${item.durationMinutes}m is not enabled in tutor scheduling preferences`,
          );
        }
      }
    }

    return { durations: await this.servicesRepo.replaceDurations(serviceId, dto.durations) };
  }

  async updateLanguages(userId: string, serviceId: string, dto: UpdateServiceLanguagesDto) {
    const tutor = await this.requireTutorProfile(userId);
    await this.requireOwnedService(tutor.id, serviceId);
    return { languages: await this.servicesRepo.replaceLanguages(serviceId, dto.languageCodes) };
  }

  // --- Admin Review ---

  async listAdminServices(query: AdminServiceQueryDto) {
    return {
      services: await this.servicesRepo.listAllServices({ publicationStatus: query.status }),
    };
  }

  async getAdminServiceDetail(serviceId: string) {
    const service = await this.servicesRepo.findServiceById(serviceId);
    if (!service) throw new NotFoundException('Tutor service not found');
    const [durations, languages, capacity, pricing, policy, reviews] = await Promise.all([
      this.servicesRepo.listDurations(serviceId),
      this.servicesRepo.listLanguages(serviceId),
      this.servicesRepo.getCapacity(serviceId),
      this.pricingService.getServicePricing(serviceId),
      this.servicesRepo.getPolicy(serviceId),
      this.servicesRepo.listReviews(serviceId),
    ]);
    return { service, durations, languages, capacity, ...pricing, policy, reviews };
  }

  async approveService(reviewerUserId: string, serviceId: string, dto: AdminServiceDecisionDto) {
    const service = await this.servicesRepo.findServiceById(serviceId);
    if (!service) throw new NotFoundException('Tutor service not found');
    const tutor = await this.tutorsRepo.findProfileById(service.tutorId);
    if (tutor && tutor.userId === reviewerUserId) {
      throw new ForbiddenException('Tutors cannot approve their own service');
    }
    const updated = await this.servicesRepo.updateService(serviceId, {
      publicationStatus: 'APPROVED',
      serviceStatus: 'ACTIVE',
    });
    await this.servicesRepo.createReview({
      serviceId,
      reviewerUserId,
      reviewStatus: 'APPROVED',
      reviewNotes: dto.reviewNotes ?? null,
    });
    return updated;
  }

  async rejectService(reviewerUserId: string, serviceId: string, dto: AdminServiceDecisionDto) {
    const service = await this.servicesRepo.findServiceById(serviceId);
    if (!service) throw new NotFoundException('Tutor service not found');
    const updated = await this.servicesRepo.updateService(serviceId, {
      publicationStatus: 'REJECTED',
    });
    await this.servicesRepo.createReview({
      serviceId,
      reviewerUserId,
      reviewStatus: 'REJECTED',
      reviewNotes: dto.reviewNotes ?? null,
    });
    return updated;
  }

  async suspendService(reviewerUserId: string, serviceId: string, dto: AdminServiceDecisionDto) {
    const service = await this.servicesRepo.findServiceById(serviceId);
    if (!service) throw new NotFoundException('Tutor service not found');
    const updated = await this.servicesRepo.updateService(serviceId, {
      publicationStatus: 'SUSPENDED',
      serviceStatus: 'INACTIVE',
    });
    await this.servicesRepo.createReview({
      serviceId,
      reviewerUserId,
      reviewStatus: 'SUSPENDED',
      reviewNotes: dto.reviewNotes ?? null,
    });
    return updated;
  }

  private async requireTutorProfile(userId: string): Promise<TutorProfileRecord> {
    const tutor = await this.tutorsRepo.findProfileByUserId(userId);
    if (!tutor) throw new NotFoundException('Tutor profile not found');
    return tutor;
  }

  private async requireApprovedTutor(userId: string): Promise<TutorProfileRecord> {
    const tutor = await this.requireTutorProfile(userId);
    if (tutor.verificationStatus !== 'APPROVED') {
      throw new ForbiddenException('Only approved tutors can create or publish teaching services');
    }
    return tutor;
  }

  private async requireOwnedService(tutorId: string, serviceId: string) {
    const service = await this.servicesRepo.findServiceById(serviceId);
    if (!service) throw new NotFoundException('Tutor service not found');
    if (service.tutorId !== tutorId) {
      throw new ForbiddenException('Cannot access or modify another tutor’s service');
    }
    return service;
  }
}
