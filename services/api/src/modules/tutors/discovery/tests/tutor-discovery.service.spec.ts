import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { InMemoryTutorAvailabilityRepository } from '../../availability/tests/in-memory-tutor-availability.repository';
import { TutorAvailabilityService } from '../../availability/tutor-availability.service';
import { InMemoryTutorServicesRepository } from '../../services/tests/in-memory-tutor-services.repository';
import { InMemoryTutorsRepository } from '../../tests/in-memory-tutors.repository';
import { TutorDiscoveryService } from '../tutor-discovery.service';
import { InMemoryTutorDiscoveryRepository } from './in-memory-tutor-discovery.repository';

describe('EDU-028: TutorDiscoveryService Search, Publication & Security Tests', () => {
  let service: TutorDiscoveryService;
  let tutorsRepo: InMemoryTutorsRepository;
  let servicesRepo: InMemoryTutorServicesRepository;
  const tutorUser = '11111111-1111-1111-1111-111111111111';
  const adminUser = '22222222-2222-2222-2222-222222222222';
  const studentUser = '33333333-3333-3333-3333-333333333333';
  const pathwayId = '44444444-4444-4444-8444-444444444444';
  const subjectId = '55555555-5555-5555-8555-555555555555';
  let tutorId: string;

  beforeEach(async () => {
    tutorsRepo = new InMemoryTutorsRepository();
    servicesRepo = new InMemoryTutorServicesRepository();
    const availRepo = new InMemoryTutorAvailabilityRepository();
    const discoveryRepo = new InMemoryTutorDiscoveryRepository();
    const availService = new TutorAvailabilityService(availRepo, tutorsRepo);

    service = new TutorDiscoveryService(discoveryRepo, tutorsRepo, servicesRepo, availService);

    const profile = await tutorsRepo.upsertProfile(tutorUser, {
      verificationStatus: 'APPROVED',
      professionalDisplayName: 'Dr. Meera Nair',
      headline: 'Veterinary & Dairy Specialist',
      experienceYears: 9,
      city: 'Kochi',
    });
    tutorId = profile.id;

    await tutorsRepo.createExpertise({
      tutorId,
      educationPathwayId: pathwayId,
      subjectId,
      courseId: null,
      educationLevelId: null,
      expertiseDescription: null,
      experienceYears: 9,
    });
    await tutorsRepo.replaceLanguages(tutorId, [
      { languageCode: 'en', proficiencyLevel: 'NATIVE', isPrimary: true },
    ]);
    await tutorsRepo.createDocument({
      tutorId,
      documentType: 'ID_CARD',
      documentName: 'private-id.pdf',
      storageReference: 'private/tutors/private-id.pdf',
      mimeType: 'application/pdf',
      fileSize: 1024,
      verificationStatus: 'APPROVED',
      reviewedBy: adminUser,
      reviewedAt: new Date(),
      rejectionReason: null,
    });

    const svc = await servicesRepo.createService({
      tutorId,
      serviceTitle: 'Dairy Nutrition 1-on-1',
      serviceDescription: null,
      serviceType: 'ONE_TO_ONE',
      teachingFormat: 'LIVE_ONLINE',
      academicPathwayId: pathwayId,
      subjectId,
      courseId: null,
      educationLevelId: null,
      serviceStatus: 'ACTIVE',
      publicationStatus: 'APPROVED',
    });
    await servicesRepo.createPricingVersion({
      serviceId: svc.id,
      pricingModel: 'PER_SESSION',
      amountMinor: 50000,
      currencyCode: 'INR',
      pricePerStudentMinor: null,
      effectiveFrom: new Date(),
      effectiveUntil: null,
      pricingStatus: 'ACTIVE',
    });
  });

  it('excludes unpublished & suspended tutors, protects private fields, and enforces currency-aware price filters', async () => {
    await service.updateMyPublicProfile(tutorUser, {
      publicDisplayName: 'Dr. Meera Nair',
      publicBiography: 'Specialist in ruminant and dairy nutrition.',
      seoSlug: 'dr-meera-nair',
      showCity: false,
    });

    // Unpublished tutor is NOT in search results
    const beforePub = await service.searchTutors(studentUser, { q: 'Meera' });
    expect(beforePub.tutors).toHaveLength(0);
    await expect(service.getPublicProfileBySlug('dr-meera-nair')).rejects.toThrow(
      NotFoundException,
    );

    // Submit & cannot self-approve
    await service.submitForPublicationReview(tutorUser);
    await expect(service.approvePublication(tutorUser, tutorId, {})).rejects.toThrow(
      ForbiddenException,
    );

    // Admin approves -> tutor publishes
    await service.approvePublication(adminUser, tutorId, {});
    await service.publishMyProfile(tutorUser);

    // Price filter without currencyCode rejected
    await expect(
      service.searchTutors(studentUser, { minPriceMinor: 10000 }),
    ).rejects.toThrow(BadRequestException);

    const found = await service.searchTutors(studentUser, {
      q: 'Meera',
      subjectId,
      language: 'en',
      currencyCode: 'INR',
      minPriceMinor: 40000,
      maxPriceMinor: 60000,
    });
    expect(found.tutors).toHaveLength(1);
    expect(found.tutors[0].startingPriceMinor).toBe(50000);

    // Public profile hides city (showCity=false), private documents, and returns honest reviews placeholder
    const publicProfile = await service.getPublicProfileBySlug('dr-meera-nair');
    expect(publicProfile.city).toBeNull();
    expect((publicProfile as { documents?: unknown }).documents).toBeUndefined();
    expect(publicProfile.reviews.status).toBe('NOT_INTEGRATED');

    // Suspend removes from search immediately
    await service.suspendPublication(adminUser, tutorId, { reviewNotes: 'Suspended' });
    const afterSuspend = await service.searchTutors(studentUser, { q: 'Meera' });
    expect(afterSuspend.tutors).toHaveLength(0);
  });

  it('manages saved/favourite tutors per student and blocks self-favouriting', async () => {
    await expect(service.addFavouriteTutor(tutorUser, tutorId)).rejects.toThrow(
      BadRequestException,
    );
    await service.addFavouriteTutor(studentUser, tutorId);
    await service.addFavouriteTutor(studentUser, tutorId); // idempotent
    expect((await service.listFavouriteTutors(studentUser)).favourites).toHaveLength(1);
    await service.removeFavouriteTutor(studentUser, tutorId);
    expect((await service.listFavouriteTutors(studentUser)).favourites).toHaveLength(0);
  });
});
