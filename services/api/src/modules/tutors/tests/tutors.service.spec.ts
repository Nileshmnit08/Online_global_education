import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { InMemoryGroupsRepository } from '../../academic/groups/tests/in-memory-groups.repository';
import { InMemoryAcademicRepository } from '../../academic/tests/in-memory-academic.repository';
import { InMemoryEnrolmentRepository } from '../../enrolments/tests/in-memory-enrolment.repository';
import { InMemoryIdentityRepository } from '../../identity/tests/in-memory-identity.repository';
import {
  MockEmailNotificationAdapter,
  MockPushAdapter,
} from '../../notifications/adapters/mock-notification-providers';
import { NotificationsService } from '../../notifications/notifications.service';
import { InMemoryNotificationsRepository } from '../../notifications/tests/in-memory-notifications.repository';
import { TutorsService } from '../tutors.service';
import { InMemoryTutorsRepository } from './in-memory-tutors.repository';

describe('EDU-025: TutorsService Unit & Security Tests', () => {
  let service: TutorsService;
  let academicRepo: InMemoryAcademicRepository;
  let pathwayId: string;
  let subjectId: string;
  const tutorA = '11111111-1111-1111-1111-111111111111';
  const tutorB = '22222222-2222-2222-2222-222222222222';
  const adminUser = '33333333-3333-3333-3333-333333333333';

  beforeEach(async () => {
    const tutorsRepo = new InMemoryTutorsRepository();
    academicRepo = new InMemoryAcademicRepository();
    const notificationsService = new NotificationsService(
      new InMemoryNotificationsRepository(),
      new MockPushAdapter(),
      new MockEmailNotificationAdapter(),
      new InMemoryIdentityRepository(),
      new InMemoryEnrolmentRepository(),
      new InMemoryGroupsRepository(),
    );

    service = new TutorsService(tutorsRepo, academicRepo, notificationsService);

    const pathway = await academicRepo.createPathway({
      pathwayCode: 'VET',
      pathwayName: 'Veterinary Learning',
      pathwayType: 'PROFESSIONAL',
      description: null,
      progressionModel: 'LEVEL',
      isActive: true,
    });
    const subject = await academicRepo.createSubject({
      code: 'ANAT',
      name: 'Animal Anatomy',
      subjectCategory: 'VETERINARY',
      description: null,
      isActive: true,
    });
    pathwayId = pathway.id;
    subjectId = subject.id;
  });

  it('does not let a tutor assign themselves to a course', async () => {
    await service.initOnboarding(tutorA, { categoryCodes: ['VETERINARY_EXPERT'] });
    await expect(
      service.addExpertise(tutorA, {
        educationPathwayId: pathwayId,
        subjectId,
        courseId: '44444444-4444-4444-4444-444444444444',
      }),
    ).rejects.toThrow();
    expect((await service.listExpertise(tutorA)).expertise).toHaveLength(0);
  });

  describe('addExpertiseBatch (EDU-PERF-004)', () => {
    const second = async () =>
      (await academicRepo.createSubject({ code: 'PHYS', name: 'Physiology', subjectCategory: 'VETERINARY', description: null, isActive: true })).id;

    it('adds several subjects in one call and reports each one', async () => {
      await service.initOnboarding(tutorA, { categoryCodes: ['VETERINARY_EXPERT'] });
      const other = await second();
      const res = await service.addExpertiseBatch(tutorA, [
        { educationPathwayId: pathwayId, subjectId, experienceYears: 3 },
        { educationPathwayId: pathwayId, subjectId: other, experienceYears: 5 },
      ]);
      expect(res.added).toBe(2);
      expect(res.results.map((r) => r.ok)).toEqual([true, true]);
      expect((await service.listExpertise(tutorA)).expertise.map((e) => e.subjectId).sort()).toEqual([subjectId, other].sort());
    });

    it('lets one entry fail without losing the others, as separate requests did', async () => {
      await service.initOnboarding(tutorA, { categoryCodes: ['VETERINARY_EXPERT'] });
      await service.addExpertise(tutorA, { educationPathwayId: pathwayId, subjectId });
      const other = await second();
      const res = await service.addExpertiseBatch(tutorA, [
        { educationPathwayId: pathwayId, subjectId }, // already held
        { educationPathwayId: pathwayId, subjectId: other },
        { educationPathwayId: pathwayId, subjectId: '55555555-5555-4555-8555-555555555555' }, // not in the catalogue
      ]);
      expect(res.added).toBe(1);
      expect(res.results[0]).toMatchObject({ ok: false, statusCode: 409 });
      expect(res.results[1]).toMatchObject({ ok: true });
      expect(res.results[2]).toMatchObject({ ok: false, statusCode: 400 });
      expect((await service.listExpertise(tutorA)).expertise).toHaveLength(2);
    });

    it('rejects the same subject twice inside one request', async () => {
      await service.initOnboarding(tutorA, { categoryCodes: ['VETERINARY_EXPERT'] });
      const res = await service.addExpertiseBatch(tutorA, [
        { educationPathwayId: pathwayId, subjectId },
        { educationPathwayId: pathwayId, subjectId },
      ]);
      expect(res.results.map((r) => r.ok)).toEqual([true, false]);
      expect((await service.listExpertise(tutorA)).expertise).toHaveLength(1);
    });

    it('still refuses to let a tutor link themselves to a course, and keeps tutors apart', async () => {
      await service.initOnboarding(tutorA, { categoryCodes: ['VETERINARY_EXPERT'] });
      await service.initOnboarding(tutorB, { categoryCodes: ['VETERINARY_EXPERT'] });
      const res = await service.addExpertiseBatch(tutorA, [
        { educationPathwayId: pathwayId, subjectId, courseId: '44444444-4444-4444-4444-444444444444' },
        { educationPathwayId: pathwayId, subjectId },
      ]);
      expect(res.results[0]).toMatchObject({ ok: false, statusCode: 403 });
      expect(res.results[1]).toMatchObject({ ok: true });
      expect((await service.listExpertise(tutorB)).expertise).toHaveLength(0);
    });

    it('reports an unknown pathway and an inactive subject as before', async () => {
      await service.initOnboarding(tutorA, { categoryCodes: ['VETERINARY_EXPERT'] });
      const inactive = (await academicRepo.createSubject({ code: 'OLD', name: 'Retired', subjectCategory: 'VETERINARY', description: null, isActive: false })).id;
      const res = await service.addExpertiseBatch(tutorA, [
        { educationPathwayId: '66666666-6666-4666-8666-666666666666', subjectId },
        { educationPathwayId: pathwayId, subjectId: inactive },
      ]);
      expect(res.results[0]).toMatchObject({ ok: false, statusCode: 400, message: 'Invalid educationPathwayId' });
      expect(res.results[1]).toMatchObject({ ok: false, statusCode: 400, message: 'This subject is not currently offered.' });
    });
  });

  it('completes tutor onboarding, prevents duplicate expertise & public doc URLs, and tracks admin verification', async () => {
    await service.initOnboarding(tutorA, { categoryCodes: ['VETERINARY_EXPERT'] });
    await service.updateProfile(tutorA, {
      professionalDisplayName: 'Dr. Meera Nair',
      headline: 'Veterinary Anatomy & Dairy Specialist',
      experienceYears: 8,
    });

    const qual = await service.addQualification(tutorA, {
      qualificationName: 'BVSc & AH',
      institutionName: 'Kerala Veterinary University',
      completionYear: 2016,
    });
    // Tutor B cannot modify Tutor A's qualification
    await expect(
      service.updateQualification(tutorB, qual.id, { qualificationName: 'Hacked' }),
    ).rejects.toThrow(ForbiddenException);

    await service.addExperience(tutorA, {
      organisationName: 'National Dairy Institute',
      designation: 'Senior Veterinary Officer',
      startDate: '2018-01-01',
      currentlyWorking: true,
    });

    await service.addExpertise(tutorA, {
      educationPathwayId: pathwayId,
      subjectId,
      experienceYears: 6,
    });
    // Duplicate expertise rejected
    await expect(
      service.addExpertise(tutorA, { educationPathwayId: pathwayId, subjectId }),
    ).rejects.toThrow(ConflictException);

    await service.updateLanguages(tutorA, {
      languages: [{ languageCode: 'en', proficiencyLevel: 'NATIVE', isPrimary: true }],
    });

    // Public document URL rejected
    await expect(
      service.uploadDocument(tutorA, {
        documentType: 'DEGREE_CERTIFICATE',
        documentName: 'bvsc.pdf',
        storageReference: 'https://public.example.com/bvsc.pdf',
        mimeType: 'application/pdf',
        fileSize: 1024,
      }),
    ).rejects.toThrow(BadRequestException);

    const ownTutorId = (await service.getFullTutorProfile(tutorA)).profile.id;
    await service.uploadDocument(tutorA, {
      documentType: 'DEGREE_CERTIFICATE',
      documentName: 'bvsc.pdf',
      storageReference: `private/tutors/${ownTutorId}/bvsc.pdf`,
      mimeType: 'application/pdf',
      fileSize: 1024,
    });

    const submitted = await service.submitApplication(tutorA, { declarationAccepted: true });
    expect(submitted.verificationStatus).toBe('SUBMITTED');

    // Tutor cannot approve own application
    await expect(service.approveTutor(tutorA, submitted.tutorId, {})).rejects.toThrow(
      ForbiddenException,
    );

    // Admin requests info -> hides internal reviewNotes from tutor
    await service.requestAdditionalInformation(adminUser, submitted.tutorId, {
      reviewNotes: 'Internal reviewer-only note',
      additionalInformationRequested: 'Upload veterinary council registration',
    });
    const status = await service.getVerificationStatus(tutorA);
    expect(status.verificationStatus).toBe('ADDITIONAL_INFORMATION_REQUIRED');
    expect(status.additionalInformationRequested).toBe('Upload veterinary council registration');
    expect((status as { reviewNotes?: string }).reviewNotes).toBeUndefined();

    // Admin approves -> then suspends -> suspended tutor blocked from editing
    await service.approveTutor(adminUser, submitted.tutorId, { reviewNotes: 'Verified' });
    await service.suspendTutor(adminUser, submitted.tutorId, { reviewNotes: 'Policy hold' });
    await expect(service.updateProfile(tutorA, { headline: 'Blocked' })).rejects.toThrow(
      ForbiddenException,
    );
  });
});
