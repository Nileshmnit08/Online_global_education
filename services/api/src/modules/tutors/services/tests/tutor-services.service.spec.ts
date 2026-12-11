import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { InMemoryTutorAvailabilityRepository } from '../../availability/tests/in-memory-tutor-availability.repository';
import { InMemoryTutorsRepository } from '../../tests/in-memory-tutors.repository';
import { TutorServicePricingService } from '../tutor-service-pricing.service';
import { TutorServicesService } from '../tutor-services.service';
import { InMemoryTutorServicesRepository } from './in-memory-tutor-services.repository';

describe('EDU-027: TutorServicesService & Pricing Unit Tests', () => {
  let service: TutorServicesService;
  let pricingService: TutorServicePricingService;
  const approvedTutorUser = '11111111-1111-1111-1111-111111111111';
  const unapprovedTutorUser = '22222222-2222-2222-2222-222222222222';
  const adminUser = '33333333-3333-3333-3333-333333333333';
  const pathwayId = '44444444-4444-4444-4444-444444444444';
  const subjectId = '55555555-5555-5555-5555-555555555555';
  const unverifiedSubjectId = '66666666-6666-6666-6666-666666666666';

  beforeEach(async () => {
    const servicesRepo = new InMemoryTutorServicesRepository();
    const tutorsRepo = new InMemoryTutorsRepository();
    const availRepo = new InMemoryTutorAvailabilityRepository();
    pricingService = new TutorServicePricingService(servicesRepo);
    service = new TutorServicesService(servicesRepo, tutorsRepo, availRepo, pricingService);

    const approvedProfile = await tutorsRepo.upsertProfile(approvedTutorUser, {
      verificationStatus: 'APPROVED',
      professionalDisplayName: 'Dr. Ravi',
    });
    await tutorsRepo.upsertProfile(unapprovedTutorUser, {
      verificationStatus: 'DRAFT',
      professionalDisplayName: 'Draft Tutor',
    });
    await tutorsRepo.createExpertise({
      tutorId: approvedProfile.id,
      educationPathwayId: pathwayId,
      subjectId,
      courseId: null,
      educationLevelId: null,
      expertiseDescription: null,
      experienceYears: 5,
    });
  });

  it('validates approved tutor, verified expertise, ONE_TO_ONE capacity, and versioned pricing', async () => {
    await expect(
      service.createService(unapprovedTutorUser, {
        serviceTitle: 'Blocked',
        serviceType: 'ONE_TO_ONE',
        teachingFormat: 'LIVE_ONLINE',
        academicPathwayId: pathwayId,
        subjectId,
      }),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      service.createService(approvedTutorUser, {
        serviceTitle: 'Unverified Subject',
        serviceType: 'ONE_TO_ONE',
        teachingFormat: 'LIVE_ONLINE',
        academicPathwayId: pathwayId,
        subjectId: unverifiedSubjectId,
      }),
    ).rejects.toThrow(BadRequestException);

    const created = await service.createService(approvedTutorUser, {
      serviceTitle: 'Class 10 Maths 1-on-1',
      serviceType: 'ONE_TO_ONE',
      teachingFormat: 'LIVE_ONLINE',
      academicPathwayId: pathwayId,
      subjectId,
    });

    // ONE_TO_ONE cannot exceed capacity 1
    await expect(
      service.updateCapacity(approvedTutorUser, created.service.id, {
        minimumStudents: 1,
        maximumStudents: 5,
      }),
    ).rejects.toThrow(BadRequestException);

    // Pricing versions preserve history in integer minor units
    const p1 = await service.createPricing(approvedTutorUser, created.service.id, {
      pricingModel: 'PER_SESSION',
      amountMinor: 50000,
      currencyCode: 'INR',
    });
    const p2 = await service.createPricing(approvedTutorUser, created.service.id, {
      pricingModel: 'PER_SESSION',
      amountMinor: 60000,
      currencyCode: 'INR',
    });
    const pricing = await service.getPricing(approvedTutorUser, created.service.id);
    expect(pricing.activePricing?.id).toBe(p2.id);
    expect(pricing.history).toHaveLength(2);
    expect(pricing.history.find((h) => h.id === p1.id)?.pricingStatus).toBe('SUPERSEDED');

    // Group pricing calculation in minor units
    expect(
      pricingService.calculateGroupTotalMinor(
        {
          id: 'p-grp',
          serviceId: created.service.id,
          pricingModel: 'PER_STUDENT',
          amountMinor: 20000,
          currencyCode: 'INR',
          pricePerStudentMinor: 20000,
          effectiveFrom: new Date(),
          effectiveUntil: null,
          pricingStatus: 'ACTIVE',
          createdAt: new Date(),
          updatedAt: new Date(),
        },
        4,
      ),
    ).toBe(80000);

    // Submit & block self-approval
    await service.submitForPublication(approvedTutorUser, created.service.id);
    await expect(
      service.approveService(approvedTutorUser, created.service.id, {}),
    ).rejects.toThrow(ForbiddenException);

    const approved = await service.approveService(adminUser, created.service.id, {
      reviewNotes: 'Looks good',
    });
    expect(approved.publicationStatus).toBe('APPROVED');
    expect(approved.serviceStatus).toBe('ACTIVE');
  });
});
