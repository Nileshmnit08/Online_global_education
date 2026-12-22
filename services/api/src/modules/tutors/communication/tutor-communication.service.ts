import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { StudentTutorAccess } from './ask-tutor/student-tutor-access';
import { NotificationsService } from '../../notifications/notifications.service';
import { IParentsRepository, PARENTS_REPOSITORY } from '../../parents/interfaces/parents.interfaces';
import {
  ITutorDiscoveryRepository,
  TUTOR_DISCOVERY_REPOSITORY,
} from '../discovery/tutor-discovery.interfaces';
import { ITutorsRepository, TUTORS_REPOSITORY } from '../interfaces/tutors.interfaces';
import {
  AdminModerationDecisionDto,
  CreateConsultationRequestDto,
  CreateTutorEnquiryDto,
  ProposeConsultationTimeDto,
  ReportConversationDto,
  RespondConsultationDto,
  SendTutorMessageDto,
  TutorEnquiryFilterDto,
} from './tutor-communication.dto';
import {
  ITutorCommunicationRepository,
  TUTOR_COMMUNICATION_REPOSITORY,
  TutorMessageRecord,
} from './tutor-communication.interfaces';

@Injectable()
export class TutorCommunicationService {
  constructor(
    @Inject(TUTOR_COMMUNICATION_REPOSITORY) private readonly commRepo: ITutorCommunicationRepository,
    @Inject(TUTORS_REPOSITORY) private readonly tutorsRepo: ITutorsRepository,
    @Inject(TUTOR_DISCOVERY_REPOSITORY) private readonly discoveryRepo: ITutorDiscoveryRepository,
    @Inject(PARENTS_REPOSITORY) private readonly parentsRepo: IParentsRepository,
    private readonly notificationsService: NotificationsService,
    private readonly studentTutorAccess: StudentTutorAccess,
  ) {}

  // --- Enquiry Creation (Student & Parent) ---

  async createStudentEnquiry(studentUserId: string, dto: CreateTutorEnquiryDto) {
    const tutor = await this.requirePublishedTutor(dto.tutorId);
    if (tutor.userId === studentUserId) {
      throw new BadRequestException('Cannot send an enquiry to yourself');
    }
    await this.assertStudentMayAskTutor(studentUserId, tutor.id, dto.courseId ?? null, dto.subjectId ?? null);

    const created = await this.commRepo.createEnquiryWithConversation(
      {
        tutorId: tutor.id,
        studentId: studentUserId,
        initiatedByUserId: studentUserId,
        relatedServiceId: dto.relatedServiceId ?? null,
        academicContextId: dto.academicContextId ?? null,
        subjectId: dto.subjectId ?? null,
        courseId: dto.courseId ?? null,
        enquiryCategory: dto.enquiryCategory,
        initialMessage: dto.message.trim(),
        preferredLanguage: dto.preferredLanguage ?? 'en',
        enquiryStatus: 'OPEN',
      },
      [
        { userId: studentUserId, participantRole: 'STUDENT' },
        { userId: tutor.userId, participantRole: 'TUTOR' },
      ],
    );

    await this.safeNotify(
      tutor.userId,
      'NEW_TUTOR_ENQUIRY',
      'New Student Enquiry',
      'You have received a new enquiry from a student.',
      created.enquiry.id,
    );

    return created;
  }

  async createParentEnquiry(
    parentUserId: string,
    studentId: string,
    dto: CreateTutorEnquiryDto,
  ) {
    await this.requireActiveParentForStudent(parentUserId, studentId);
    const tutor = await this.requirePublishedTutor(dto.tutorId);

    const created = await this.commRepo.createEnquiryWithConversation(
      {
        tutorId: tutor.id,
        studentId,
        initiatedByUserId: parentUserId,
        relatedServiceId: dto.relatedServiceId ?? null,
        academicContextId: dto.academicContextId ?? null,
        subjectId: dto.subjectId ?? null,
        courseId: dto.courseId ?? null,
        enquiryCategory: dto.enquiryCategory,
        initialMessage: dto.message.trim(),
        preferredLanguage: dto.preferredLanguage ?? 'en',
        enquiryStatus: 'OPEN',
      },
      [
        { userId: parentUserId, participantRole: 'PARENT' },
        { userId: studentId, participantRole: 'STUDENT' },
        { userId: tutor.userId, participantRole: 'TUTOR' },
      ],
    );

    await this.safeNotify(
      tutor.userId,
      'NEW_PARENT_ENQUIRY',
      'New Parent Enquiry',
      'You have received a new enquiry from a parent.',
      created.enquiry.id,
    );

    return created;
  }

  // --- Listing & Details ---

  async listStudentEnquiries(studentUserId: string) {
    return { enquiries: await this.commRepo.listEnquiriesForStudent(studentUserId) };
  }

  async listParentChildEnquiries(parentUserId: string, studentId: string) {
    await this.requireActiveParentForStudent(parentUserId, studentId);
    return { enquiries: await this.commRepo.listEnquiriesForStudent(studentId) };
  }

  async listTutorEnquiries(tutorUserId: string, filter: TutorEnquiryFilterDto) {
    const tutor = await this.tutorsRepo.findProfileByUserId(tutorUserId);
    if (!tutor) throw new NotFoundException('Tutor profile not found');
    return {
      enquiries: await this.commRepo.listEnquiriesForTutor(tutor.id, filter.status),
    };
  }

  async getEnquiryDetail(actorUserId: string, enquiryId: string) {
    const { enquiry, conversation } = await this.requireParticipant(actorUserId, enquiryId);
    const messages = await this.commRepo.listMessages(conversation.id);
    return {
      enquiry,
      conversation,
      messages: messages.map((m) => this.sanitizeMessageForViewer(m)),
    };
  }

  // --- Messaging ---

  async sendMessage(actorUserId: string, enquiryId: string, dto: SendTutorMessageDto) {
    const { enquiry, conversation, participant } = await this.requireParticipant(
      actorUserId,
      enquiryId,
    );

    if (
      conversation.conversationStatus === 'CLOSED' ||
      conversation.conversationStatus === 'RESTRICTED' ||
      enquiry.enquiryStatus === 'CLOSED'
    ) {
      throw new ForbiddenException('Cannot send messages to a closed or restricted conversation');
    }

    if (dto.attachments?.length) {
      for (const att of dto.attachments) {
        if (
          att.storageReference.startsWith('http://') ||
          att.storageReference.startsWith('https://') ||
          att.storageReference.startsWith('/public/')
        ) {
          throw new BadRequestException('Attachments must use private object storage references');
        }
      }
    }

    const msg = await this.commRepo.createMessage(
      {
        conversationId: conversation.id,
        senderUserId: actorUserId,
        messageType: dto.attachments?.length ? 'ATTACHMENT' : 'TEXT',
        messageText: dto.messageText.trim(),
        messageStatus: 'SENT',
        replyToMessageId: dto.replyToMessageId ?? null,
      },
      dto.attachments?.map((a) => ({
        storageReference: a.storageReference,
        fileName: a.fileName,
        mimeType: a.mimeType,
        fileSize: a.fileSize,
        scanStatus: 'PENDING' as const,
      })),
    );

    const nextStatus =
      participant.participantRole === 'TUTOR' ? 'AWAITING_STUDENT' : 'AWAITING_TUTOR';
    await this.commRepo.updateEnquiry(enquiry.id, {
      enquiryStatus: nextStatus,
      lastMessageAt: msg.sentAt,
    });
    await this.commRepo.updateConversation(conversation.id, {
      lastMessageId: msg.id,
      lastActivityAt: msg.sentAt,
    });

    const participants = await this.commRepo.listParticipants(conversation.id);
    for (const p of participants) {
      if (p.userId !== actorUserId && p.participantStatus === 'ACTIVE') {
        await this.safeNotify(
          p.userId,
          'NEW_ENQUIRY_MESSAGE',
          'New Enquiry Message',
          'You have a new message in your tutor enquiry.',
          enquiry.id,
        );
      }
    }

    return this.sanitizeMessageForViewer(msg);
  }

  async getMessages(actorUserId: string, enquiryId: string) {
    const { conversation } = await this.requireParticipant(actorUserId, enquiryId);
    await this.commRepo.updateParticipantLastRead(conversation.id, actorUserId);
    const messages = await this.commRepo.listMessages(conversation.id);
    return {
      messages: messages.map((m) => this.sanitizeMessageForViewer(m)),
    };
  }

  // --- Enquiry Status Transitions ---

  async acceptEnquiryByTutor(tutorUserId: string, enquiryId: string) {
    const { enquiry, participant } = await this.requireParticipant(tutorUserId, enquiryId);
    if (participant.participantRole !== 'TUTOR') {
      throw new ForbiddenException('Only the assigned tutor can accept this enquiry');
    }
    return this.commRepo.updateEnquiry(enquiry.id, { enquiryStatus: 'AWAITING_STUDENT' });
  }

  async declineEnquiryByTutor(tutorUserId: string, enquiryId: string) {
    const { enquiry, conversation, participant } = await this.requireParticipant(
      tutorUserId,
      enquiryId,
    );
    if (participant.participantRole !== 'TUTOR') {
      throw new ForbiddenException('Only the assigned tutor can decline this enquiry');
    }
    await this.commRepo.updateConversation(conversation.id, { conversationStatus: 'CLOSED' });
    return this.commRepo.updateEnquiry(enquiry.id, {
      enquiryStatus: 'CLOSED',
      closedAt: new Date(),
    });
  }

  async resolveEnquiry(actorUserId: string, enquiryId: string) {
    const { enquiry } = await this.requireParticipant(actorUserId, enquiryId);
    return this.commRepo.updateEnquiry(enquiry.id, {
      enquiryStatus: 'RESOLVED',
      resolvedAt: new Date(),
    });
  }

  async closeEnquiry(actorUserId: string, enquiryId: string) {
    const { enquiry, conversation } = await this.requireParticipant(actorUserId, enquiryId);
    await this.commRepo.updateConversation(conversation.id, { conversationStatus: 'CLOSED' });
    return this.commRepo.updateEnquiry(enquiry.id, {
      enquiryStatus: 'CLOSED',
      closedAt: new Date(),
    });
  }

  async reportConversation(
    actorUserId: string,
    enquiryId: string,
    dto: ReportConversationDto,
  ) {
    const { enquiry, conversation } = await this.requireParticipant(actorUserId, enquiryId);
    const report = await this.commRepo.createReport({
      conversationId: conversation.id,
      reportedMessageId: dto.reportedMessageId ?? null,
      reportedByUserId: actorUserId,
      reportCategory: dto.reportCategory,
      reportDescription: dto.reportDescription,
    });
    await this.commRepo.updateEnquiry(enquiry.id, { enquiryStatus: 'REPORTED' });
    return report;
  }

  // --- Pre-Booking Consultations ---

  async requestConsultation(actorUserId: string, dto: CreateConsultationRequestDto) {
    const { enquiry } = await this.requireParticipant(actorUserId, dto.enquiryId);
    this.assertValidTimezone(dto.timezone);

    const start = new Date(dto.preferredStartAt);
    const end = new Date(dto.preferredEndAt);
    if (end.getTime() <= start.getTime()) {
      throw new BadRequestException('preferredEndAt must be after preferredStartAt');
    }

    const consultation = await this.commRepo.createConsultation({
      enquiryId: enquiry.id,
      tutorId: enquiry.tutorId,
      studentId: enquiry.studentId,
      requestedByUserId: actorUserId,
      preferredStartAt: start,
      preferredEndAt: end,
      timezone: dto.timezone,
      consultationFormat: dto.consultationFormat ?? 'VIDEO_CALL',
      consultationStatus: 'REQUESTED',
    });

    await this.commRepo.updateEnquiry(enquiry.id, { enquiryStatus: 'CONSULTATION_PENDING' });
    return {
      ...consultation,
      bookingStatus: 'NOT_A_CONFIRMED_BOOKING',
    };
  }

  async getConsultationDetail(actorUserId: string, consultationId: string) {
    const consultation = await this.commRepo.findConsultationById(consultationId);
    if (!consultation) throw new NotFoundException('Consultation request not found');
    await this.requireParticipant(actorUserId, consultation.enquiryId);
    const proposals = await this.commRepo.listProposals(consultationId);
    return { consultation, proposals };
  }

  async acceptConsultation(tutorUserId: string, consultationId: string, dto: RespondConsultationDto) {
    const consultation = await this.commRepo.findConsultationById(consultationId);
    if (!consultation) throw new NotFoundException('Consultation request not found');
    const { participant } = await this.requireParticipant(tutorUserId, consultation.enquiryId);
    if (participant.participantRole !== 'TUTOR') {
      throw new ForbiddenException('Only the tutor can accept this consultation request');
    }
    const updated = await this.commRepo.updateConsultation(consultationId, {
      consultationStatus: 'ACCEPTED',
      tutorResponse: dto.tutorResponse ?? null,
      respondedAt: new Date(),
    });
    return { ...updated, bookingStatus: 'NOT_A_CONFIRMED_BOOKING' };
  }

  async declineConsultation(tutorUserId: string, consultationId: string, dto: RespondConsultationDto) {
    const consultation = await this.commRepo.findConsultationById(consultationId);
    if (!consultation) throw new NotFoundException('Consultation request not found');
    const { participant } = await this.requireParticipant(tutorUserId, consultation.enquiryId);
    if (participant.participantRole !== 'TUTOR') {
      throw new ForbiddenException('Only the tutor can decline this consultation request');
    }
    return this.commRepo.updateConsultation(consultationId, {
      consultationStatus: 'DECLINED',
      tutorResponse: dto.tutorResponse ?? null,
      respondedAt: new Date(),
    });
  }

  async proposeAlternativeTime(
    actorUserId: string,
    consultationId: string,
    dto: ProposeConsultationTimeDto,
  ) {
    const consultation = await this.commRepo.findConsultationById(consultationId);
    if (!consultation) throw new NotFoundException('Consultation request not found');
    await this.requireParticipant(actorUserId, consultation.enquiryId);
    this.assertValidTimezone(dto.timezone);

    const start = new Date(dto.proposedStartAt);
    const end = new Date(dto.proposedEndAt);
    if (end.getTime() <= start.getTime()) {
      throw new BadRequestException('proposedEndAt must be after proposedStartAt');
    }

    const proposal = await this.commRepo.createProposal({
      consultationRequestId: consultationId,
      proposedStartAt: start,
      proposedEndAt: end,
      timezone: dto.timezone,
      proposedByUserId: actorUserId,
      proposalStatus: 'PENDING',
    });
    await this.commRepo.updateConsultation(consultationId, {
      consultationStatus: 'RESCHEDULE_REQUESTED',
    });
    return proposal;
  }

  async cancelConsultation(actorUserId: string, consultationId: string) {
    const consultation = await this.commRepo.findConsultationById(consultationId);
    if (!consultation) throw new NotFoundException('Consultation request not found');
    await this.requireParticipant(actorUserId, consultation.enquiryId);
    return this.commRepo.updateConsultation(consultationId, {
      consultationStatus: 'CANCELLED',
    });
  }

  // --- Admin Moderation ---

  async listModerationReports() {
    return { reports: await this.commRepo.listReports() };
  }

  async getModerationReportDetail(reportId: string) {
    const report = await this.commRepo.findReportById(reportId);
    if (!report) throw new NotFoundException('Moderation report not found');
    const messages = await this.commRepo.listMessages(report.conversationId);
    return { report, messages };
  }

  async resolveModerationReport(
    moderatorUserId: string,
    reportId: string,
    dto: AdminModerationDecisionDto,
  ) {
    const report = await this.commRepo.findReportById(reportId);
    if (!report) throw new NotFoundException('Moderation report not found');
    return this.commRepo.updateReport(reportId, {
      moderationStatus: 'RESOLVED',
      reviewedBy: moderatorUserId,
      reviewedAt: new Date(),
      resolutionNotes: dto.resolutionNotes ?? 'Resolved by moderator',
    });
  }

  async restrictConversation(conversationId: string) {
    const conv = await this.commRepo.findConversationById(conversationId);
    if (!conv) throw new NotFoundException('Conversation not found');
    return this.commRepo.updateConversation(conversationId, { conversationStatus: 'RESTRICTED' });
  }

  // --- Helpers ---

  /**
   * EDU-STUDENT-ASK-TUTOR-001: a student can write only to a tutor who teaches them now. Being published and verified is
   * not enough. With a course or subject named, the tutor must teach that one.
   */
  private async assertStudentMayAskTutor(studentUserId: string, tutorProfileId: string, courseId: string | null, subjectId: string | null) {
    const pairs = await this.studentTutorAccess.authorizedPairs(studentUserId, { tutorProfileId, courseId: courseId ?? undefined });
    if (!pairs.some((p) => !subjectId || p.subjectId === subjectId)) {
      throw new ForbiddenException('You can only write to a tutor who currently teaches you.');
    }
  }

  private async requirePublishedTutor(tutorId: string) {
    const [tutor, settings] = await Promise.all([
      this.tutorsRepo.findProfileById(tutorId),
      this.discoveryRepo.getPublicSettings(tutorId),
    ]);
    if (
      !tutor ||
      tutor.verificationStatus !== 'APPROVED' ||
      !settings ||
      settings.publicationStatus !== 'PUBLISHED'
    ) {
      throw new ForbiddenException('Only published verified tutors can receive new enquiries');
    }
    return tutor;
  }

  private async requireActiveParentForStudent(parentUserId: string, studentId: string) {
    const rel = await this.parentsRepo.findActiveOrPendingRelationship(studentId, parentUserId);
    if (!rel || rel.accessStatus !== 'ACTIVE') {
      throw new ForbiddenException('Active verified guardian relationship required');
    }
  }

  private async requireParticipant(actorUserId: string, enquiryId: string) {
    const enquiry = await this.commRepo.findEnquiryById(enquiryId);
    if (!enquiry) throw new NotFoundException('Tutor enquiry not found');
    const conversation = await this.commRepo.findConversationByEnquiryId(enquiry.id);
    if (!conversation) throw new NotFoundException('Conversation not found');
    const participants = await this.commRepo.listParticipants(conversation.id);
    const participant = participants.find(
      (p) => p.userId === actorUserId && p.participantStatus === 'ACTIVE',
    );
    if (!participant) {
      throw new ForbiddenException('Not an authorised participant in this conversation');
    }
    return { enquiry, conversation, participant };
  }

  private sanitizeMessageForViewer(msg: TutorMessageRecord) {
    return {
      ...msg,
      // Unscanned or infected attachments cannot expose download storage references
      attachments: msg.attachments.map((a) => ({
        id: a.id,
        fileName: a.fileName,
        mimeType: a.mimeType,
        fileSize: a.fileSize,
        scanStatus: a.scanStatus,
        storageReference: a.scanStatus === 'CLEAN' ? a.storageReference : null,
      })),
    };
  }

  private assertValidTimezone(tz: string) {
    try {
      Intl.DateTimeFormat('en-US', { timeZone: tz });
    } catch {
      throw new BadRequestException(`Invalid timezone: ${tz}`);
    }
  }

  private async safeNotify(
    recipientUserId: string,
    notificationType: string,
    title: string,
    message: string,
    enquiryId?: string,
  ) {
    try {
      await this.notificationsService.dispatchNotification({
        recipientUserId,
        notificationType,
        category: 'TUTOR',
        title,
        message,
        sourceModule: 'TUTOR_COMMUNICATION',
        sourceRecordId: enquiryId ?? null,
        deepLinkType: enquiryId ? 'CONVERSATION' : null,
        deepLinkReference: enquiryId ?? null,
      });
    } catch {
      // Non-fatal in isolated tests
    }
  }
}
