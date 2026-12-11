import { randomUUID } from 'crypto';
import {
  EnquiryStatus,
  ITutorCommunicationRepository,
  TutorConsultationProposalRecord,
  TutorConsultationRequestRecord,
  TutorConversationParticipantRecord,
  TutorConversationRecord,
  TutorConversationReportRecord,
  TutorEnquiryRecord,
  TutorMessageAttachmentRecord,
  TutorMessageRecord,
} from '../tutor-communication.interfaces';

export class InMemoryTutorCommunicationRepository implements ITutorCommunicationRepository {
  private readonly enquiries = new Map<string, TutorEnquiryRecord>();
  private readonly conversations = new Map<string, TutorConversationRecord>();
  private readonly participants = new Map<string, TutorConversationParticipantRecord[]>();
  private readonly messages = new Map<string, TutorMessageRecord[]>();
  private readonly consultations = new Map<string, TutorConsultationRequestRecord>();
  private readonly proposals = new Map<string, TutorConsultationProposalRecord[]>();
  private readonly reports = new Map<string, TutorConversationReportRecord>();

  async createEnquiryWithConversation(
    enquiry: Omit<
      TutorEnquiryRecord,
      'id' | 'lastMessageAt' | 'resolvedAt' | 'closedAt' | 'createdAt' | 'updatedAt'
    >,
    participants: Array<{ userId: string; participantRole: 'STUDENT' | 'PARENT' | 'TUTOR' }>,
  ) {
    const now = new Date();
    const enq: TutorEnquiryRecord = {
      ...enquiry,
      id: randomUUID(),
      lastMessageAt: now,
      resolvedAt: null,
      closedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    this.enquiries.set(enq.id, enq);

    const convId = randomUUID();
    const msg: TutorMessageRecord = {
      id: randomUUID(),
      conversationId: convId,
      senderUserId: enquiry.initiatedByUserId,
      messageType: 'TEXT',
      messageText: enquiry.initialMessage,
      messageStatus: 'SENT',
      replyToMessageId: null,
      sentAt: now,
      editedAt: null,
      deletedAt: null,
      createdAt: now,
      attachments: [],
    };
    this.messages.set(convId, [msg]);

    const conv: TutorConversationRecord = {
      id: convId,
      enquiryId: enq.id,
      conversationStatus: 'ACTIVE',
      lastMessageId: msg.id,
      lastActivityAt: now,
      createdAt: now,
      updatedAt: now,
    };
    this.conversations.set(convId, conv);

    this.participants.set(
      convId,
      participants.map((p) => ({
        id: randomUUID(),
        conversationId: convId,
        userId: p.userId,
        participantRole: p.participantRole,
        participantStatus: 'ACTIVE',
        joinedAt: now,
        lastReadAt: null,
        leftAt: null,
      })),
    );

    return { enquiry: enq, conversation: conv, initialMessage: msg };
  }

  async findEnquiryById(id: string): Promise<TutorEnquiryRecord | null> {
    return this.enquiries.get(id) ?? null;
  }

  async listEnquiriesForStudent(studentId: string): Promise<TutorEnquiryRecord[]> {
    return Array.from(this.enquiries.values()).filter((e) => e.studentId === studentId);
  }

  async listEnquiriesForTutor(
    tutorId: string,
    status?: EnquiryStatus,
  ): Promise<TutorEnquiryRecord[]> {
    return Array.from(this.enquiries.values()).filter(
      (e) => e.tutorId === tutorId && (!status || e.enquiryStatus === status),
    );
  }

  async updateEnquiry(
    id: string,
    data: Partial<
      Pick<TutorEnquiryRecord, 'enquiryStatus' | 'lastMessageAt' | 'resolvedAt' | 'closedAt'>
    >,
  ): Promise<TutorEnquiryRecord> {
    const existing = this.enquiries.get(id)!;
    const updated: TutorEnquiryRecord = { ...existing, ...data, updatedAt: new Date() };
    this.enquiries.set(id, updated);
    return updated;
  }

  async findConversationByEnquiryId(enquiryId: string): Promise<TutorConversationRecord | null> {
    return (
      Array.from(this.conversations.values()).find((c) => c.enquiryId === enquiryId) ?? null
    );
  }

  async findConversationById(id: string): Promise<TutorConversationRecord | null> {
    return this.conversations.get(id) ?? null;
  }

  async updateConversation(
    id: string,
    data: Partial<
      Pick<TutorConversationRecord, 'conversationStatus' | 'lastMessageId' | 'lastActivityAt'>
    >,
  ): Promise<TutorConversationRecord> {
    const existing = this.conversations.get(id)!;
    const updated: TutorConversationRecord = { ...existing, ...data, updatedAt: new Date() };
    this.conversations.set(id, updated);
    return updated;
  }

  async listParticipants(conversationId: string): Promise<TutorConversationParticipantRecord[]> {
    return this.participants.get(conversationId) ?? [];
  }

  async updateParticipantLastRead(conversationId: string, userId: string): Promise<void> {
    const list = this.participants.get(conversationId) ?? [];
    for (const p of list) {
      if (p.userId === userId) p.lastReadAt = new Date();
    }
  }

  async listMessages(conversationId: string): Promise<TutorMessageRecord[]> {
    return this.messages.get(conversationId) ?? [];
  }

  async createMessage(
    data: Omit<
      TutorMessageRecord,
      'id' | 'sentAt' | 'editedAt' | 'deletedAt' | 'createdAt' | 'attachments'
    >,
    attachments?: Array<Omit<TutorMessageAttachmentRecord, 'id' | 'messageId' | 'uploadedAt'>>,
  ): Promise<TutorMessageRecord> {
    const now = new Date();
    const msgId = randomUUID();
    const record: TutorMessageRecord = {
      ...data,
      id: msgId,
      sentAt: now,
      editedAt: null,
      deletedAt: null,
      createdAt: now,
      attachments: (attachments ?? []).map((a) => ({
        ...a,
        id: randomUUID(),
        messageId: msgId,
        uploadedAt: now,
      })),
    };
    const list = this.messages.get(data.conversationId) ?? [];
    list.push(record);
    this.messages.set(data.conversationId, list);
    return record;
  }

  async createConsultation(
    data: Omit<
      TutorConsultationRequestRecord,
      'id' | 'tutorResponse' | 'respondedAt' | 'createdAt' | 'updatedAt'
    >,
  ): Promise<TutorConsultationRequestRecord> {
    const now = new Date();
    const record: TutorConsultationRequestRecord = {
      ...data,
      id: randomUUID(),
      tutorResponse: null,
      respondedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    this.consultations.set(record.id, record);
    return record;
  }

  async findConsultationById(id: string): Promise<TutorConsultationRequestRecord | null> {
    return this.consultations.get(id) ?? null;
  }

  async updateConsultation(
    id: string,
    data: Partial<
      Pick<TutorConsultationRequestRecord, 'consultationStatus' | 'tutorResponse' | 'respondedAt'>
    >,
  ): Promise<TutorConsultationRequestRecord> {
    const existing = this.consultations.get(id)!;
    const updated: TutorConsultationRequestRecord = { ...existing, ...data, updatedAt: new Date() };
    this.consultations.set(id, updated);
    return updated;
  }

  async listProposals(consultationRequestId: string): Promise<TutorConsultationProposalRecord[]> {
    return this.proposals.get(consultationRequestId) ?? [];
  }

  async createProposal(
    data: Omit<TutorConsultationProposalRecord, 'id' | 'createdAt'>,
  ): Promise<TutorConsultationProposalRecord> {
    const record: TutorConsultationProposalRecord = {
      ...data,
      id: randomUUID(),
      createdAt: new Date(),
    };
    const list = this.proposals.get(data.consultationRequestId) ?? [];
    list.push(record);
    this.proposals.set(data.consultationRequestId, list);
    return record;
  }

  async createReport(
    data: Omit<
      TutorConversationReportRecord,
      'id' | 'moderationStatus' | 'reviewedBy' | 'reviewedAt' | 'resolutionNotes' | 'createdAt'
    >,
  ): Promise<TutorConversationReportRecord> {
    const record: TutorConversationReportRecord = {
      ...data,
      id: randomUUID(),
      moderationStatus: 'OPEN',
      reviewedBy: null,
      reviewedAt: null,
      resolutionNotes: null,
      createdAt: new Date(),
    };
    this.reports.set(record.id, record);
    return record;
  }

  async listReports(
    status?: TutorConversationReportRecord['moderationStatus'],
  ): Promise<TutorConversationReportRecord[]> {
    return Array.from(this.reports.values()).filter(
      (r) => !status || r.moderationStatus === status,
    );
  }

  async findReportById(id: string): Promise<TutorConversationReportRecord | null> {
    return this.reports.get(id) ?? null;
  }

  async updateReport(
    id: string,
    data: Partial<
      Pick<TutorConversationReportRecord, 'moderationStatus' | 'reviewedBy' | 'reviewedAt' | 'resolutionNotes'>
    >,
  ): Promise<TutorConversationReportRecord> {
    const existing = this.reports.get(id)!;
    const updated: TutorConversationReportRecord = { ...existing, ...data };
    this.reports.set(id, updated);
    return updated;
  }
}
