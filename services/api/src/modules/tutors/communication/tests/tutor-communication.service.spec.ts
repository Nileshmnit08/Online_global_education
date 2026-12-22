import { ForbiddenException } from '@nestjs/common';
import { InMemoryGroupsRepository } from '../../../academic/groups/tests/in-memory-groups.repository';
import { InMemoryEnrolmentRepository } from '../../../enrolments/tests/in-memory-enrolment.repository';
import { InMemoryIdentityRepository } from '../../../identity/tests/in-memory-identity.repository';
import {
  MockEmailNotificationAdapter,
  MockPushAdapter,
} from '../../../notifications/adapters/mock-notification-providers';
import { NotificationsService } from '../../../notifications/notifications.service';
import { InMemoryNotificationsRepository } from '../../../notifications/tests/in-memory-notifications.repository';
import { InMemoryParentsRepository } from '../../../parents/tests/in-memory-parents.repository';
import { InMemoryTutorDiscoveryRepository } from '../../discovery/tests/in-memory-tutor-discovery.repository';
import { InMemoryTutorsRepository } from '../../tests/in-memory-tutors.repository';
import { StudentTutorAccess } from '../ask-tutor/student-tutor-access';
import { TutorCommunicationService } from '../tutor-communication.service';
import { InMemoryTutorCommunicationRepository } from './in-memory-tutor-communication.repository';

describe('EDU-029: TutorCommunicationService Unit & Child-Safety Tests', () => {
  let service: TutorCommunicationService;
  let parentsRepo: InMemoryParentsRepository;
  // Who a student may write to is a database rule, tested in ask-tutor.db.spec.ts. Here the student teaches with every tutor,
  // unless a test switches that off.
  let teachesStudent = true;
  const access = { authorizedPairs: async () => (teachesStudent ? [{ subjectId: null }] : []) } as unknown as StudentTutorAccess;
  const tutorUser = '11111111-1111-1111-1111-111111111111';
  const studentA = '22222222-2222-2222-2222-222222222222';
  const studentB = '33333333-3333-3333-3333-333333333333';
  const parentUser = '44444444-4444-4444-4444-444444444444';
  const unlinkedParent = '55555555-5555-5555-5555-555555555555';
  let publishedTutorId: string;
  let unpublishedTutorId: string;

  beforeEach(async () => {
    const commRepo = new InMemoryTutorCommunicationRepository();
    const tutorsRepo = new InMemoryTutorsRepository();
    const discoveryRepo = new InMemoryTutorDiscoveryRepository();
    parentsRepo = new InMemoryParentsRepository();
    teachesStudent = true;
    const notificationsService = new NotificationsService(
      new InMemoryNotificationsRepository(),
      new MockPushAdapter(),
      new MockEmailNotificationAdapter(),
      new InMemoryIdentityRepository(),
      new InMemoryEnrolmentRepository(),
      new InMemoryGroupsRepository(),
    );

    service = new TutorCommunicationService(
      commRepo,
      tutorsRepo,
      discoveryRepo,
      parentsRepo,
      notificationsService,
      access,
    );

    const pub = await tutorsRepo.upsertProfile(tutorUser, {
      verificationStatus: 'APPROVED',
      professionalDisplayName: 'Dr. Meera',
    });
    publishedTutorId = pub.id;
    await discoveryRepo.upsertPublicSettings(publishedTutorId, {
      publicationStatus: 'PUBLISHED',
      seoSlug: 'dr-meera',
    });

    const unpub = await tutorsRepo.upsertProfile('66666666-6666-6666-6666-666666666666', {
      verificationStatus: 'APPROVED',
      professionalDisplayName: 'Unpublished Tutor',
    });
    unpublishedTutorId = unpub.id;

    const rel = await parentsRepo.createRelationship({
      studentId: studentA,
      guardianUserId: parentUser,
      relationshipType: 'MOTHER',
      isPrimaryGuardian: true,
      accessStatus: 'ACTIVE',
      requestedBy: parentUser,
    });
    await parentsRepo.updateRelationship(rel.id, { verifiedAt: new Date(), activatedAt: new Date() });
  });

  it('refuses an enquiry to a published tutor who does not teach the student (EDU-STUDENT-ASK-TUTOR-001)', async () => {
    teachesStudent = false;
    await expect(
      service.createStudentEnquiry(studentA, { tutorId: publishedTutorId, enquiryCategory: 'GENERAL_ENQUIRY', message: 'Hello' }),
    ).rejects.toThrow('currently teaches you');
  });

  it('enforces published tutor eligibility, participant isolation, unscanned attachment masking, and closed blocking', async () => {
    // Unpublished tutor cannot receive enquiries
    await expect(
      service.createStudentEnquiry(studentA, {
        tutorId: unpublishedTutorId,
        enquiryCategory: 'GENERAL_ENQUIRY',
        message: 'Hello?',
      }),
    ).rejects.toThrow(ForbiddenException);

    // Unlinked parent cannot enquire for studentA
    await expect(
      service.createParentEnquiry(unlinkedParent, studentA, {
        tutorId: publishedTutorId,
        enquiryCategory: 'GENERAL_ENQUIRY',
        message: 'Parent enquiry',
      }),
    ).rejects.toThrow(ForbiddenException);

    const { enquiry } = await service.createStudentEnquiry(studentA, {
      tutorId: publishedTutorId,
      enquiryCategory: 'COURSE_INFORMATION',
      message: 'Is this suitable for Class 10?',
    });

    // Student B cannot access Student A's conversation
    await expect(service.getMessages(studentB, enquiry.id)).rejects.toThrow(ForbiddenException);

    // Attachment with PENDING scan masks storageReference
    const sent = await service.sendMessage(tutorUser, enquiry.id, {
      messageText: 'Yes, see syllabus attached.',
      attachments: [
        {
          storageReference: 'private/attachments/syllabus.pdf',
          fileName: 'syllabus.pdf',
          mimeType: 'application/pdf',
          fileSize: 2048,
        },
      ],
    });
    expect(sent.attachments[0].scanStatus).toBe('PENDING');
    expect(sent.attachments[0].storageReference).toBeNull();

    // Close conversation -> blocks new ordinary messages
    await service.closeEnquiry(studentA, enquiry.id);
    await expect(
      service.sendMessage(studentA, enquiry.id, { messageText: 'After close' }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('handles pre-booking consultation requests and alternative time proposals without creating a booking', async () => {
    const { enquiry } = await service.createParentEnquiry(parentUser, studentA, {
      tutorId: publishedTutorId,
      enquiryCategory: 'CONSULTATION_REQUEST',
      message: 'Can we have a 15-min call?',
    });

    const consult = await service.requestConsultation(parentUser, {
      enquiryId: enquiry.id,
      preferredStartAt: '2026-12-15T10:00:00Z',
      preferredEndAt: '2026-12-15T10:15:00Z',
      timezone: 'Asia/Kolkata',
    });
    expect(consult.bookingStatus).toBe('NOT_A_CONFIRMED_BOOKING');

    const proposal = await service.proposeAlternativeTime(tutorUser, consult.id, {
      proposedStartAt: '2026-12-15T11:00:00Z',
      proposedEndAt: '2026-12-15T11:15:00Z',
      timezone: 'Asia/Kolkata',
    });
    expect(proposal.proposalStatus).toBe('PENDING');

    const accepted = await service.acceptConsultation(tutorUser, consult.id, {
      tutorResponse: 'See you then',
    });
    expect(accepted.consultationStatus).toBe('ACCEPTED');
    expect(accepted.bookingStatus).toBe('NOT_A_CONFIRMED_BOOKING');
  });
});
