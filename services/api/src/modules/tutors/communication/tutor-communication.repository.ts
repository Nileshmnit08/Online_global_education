import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import {
  ConsultationStatus,
  EnquiryCategory,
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
} from './tutor-communication.interfaces';

@Injectable()
export class TutorCommunicationRepository implements ITutorCommunicationRepository {
  constructor(private readonly prisma: PrismaService) {}

  async createEnquiryWithConversation(
    enquiry: Omit<
      TutorEnquiryRecord,
      'id' | 'lastMessageAt' | 'resolvedAt' | 'closedAt' | 'createdAt' | 'updatedAt'
    >,
    participants: Array<{ userId: string; participantRole: 'STUDENT' | 'PARENT' | 'TUTOR' }>,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const enq = await tx.tutorEnquiry.create({ data: enquiry });
      const conv = await tx.tutorConversation.create({
        data: { enquiryId: enq.id, conversationStatus: 'ACTIVE' },
      });
      for (const p of participants) {
        await tx.tutorConversationParticipant.create({
          data: {
            conversationId: conv.id,
            userId: p.userId,
            participantRole: p.participantRole,
            participantStatus: 'ACTIVE',
          },
        });
      }
      const msg = await tx.tutorMessage.create({
        data: {
          conversationId: conv.id,
          senderUserId: enquiry.initiatedByUserId,
          messageType: 'TEXT',
          messageText: enquiry.initialMessage,
          messageStatus: 'SENT',
        },
        include: { attachments: true },
      });
      const updatedConv = await tx.tutorConversation.update({
        where: { id: conv.id },
        data: { lastMessageId: msg.id, lastActivityAt: msg.sentAt },
      });
      return {
        enquiry: this.mapEnquiry(enq),
        conversation: this.mapConversation(updatedConv),
        initialMessage: this.mapMessage(msg),
      };
    });
  }

  async findEnquiryById(id: string): Promise<TutorEnquiryRecord | null> {
    const row = await this.prisma.tutorEnquiry.findUnique({ where: { id } });
    return row ? this.mapEnquiry(row) : null;
  }

  async listEnquiriesForStudent(studentId: string): Promise<TutorEnquiryRecord[]> {
    const rows = await this.prisma.tutorEnquiry.findMany({
      where: { studentId },
      orderBy: { lastMessageAt: 'desc' },
    });
    return rows.map((r) => this.mapEnquiry(r));
  }

  async listEnquiriesForTutor(
    tutorId: string,
    status?: EnquiryStatus,
  ): Promise<TutorEnquiryRecord[]> {
    const rows = await this.prisma.tutorEnquiry.findMany({
      where: { tutorId, ...(status ? { enquiryStatus: status } : {}) },
      orderBy: { lastMessageAt: 'desc' },
    });
    return rows.map((r) => this.mapEnquiry(r));
  }

  async updateEnquiry(
    id: string,
    data: Partial<
      Pick<TutorEnquiryRecord, 'enquiryStatus' | 'lastMessageAt' | 'resolvedAt' | 'closedAt'>
    >,
  ): Promise<TutorEnquiryRecord> {
    const row = await this.prisma.tutorEnquiry.update({ where: { id }, data });
    return this.mapEnquiry(row);
  }

  async findConversationByEnquiryId(enquiryId: string): Promise<TutorConversationRecord | null> {
    const row = await this.prisma.tutorConversation.findUnique({ where: { enquiryId } });
    return row ? this.mapConversation(row) : null;
  }

  async findConversationById(id: string): Promise<TutorConversationRecord | null> {
    const row = await this.prisma.tutorConversation.findUnique({ where: { id } });
    return row ? this.mapConversation(row) : null;
  }

  async updateConversation(
    id: string,
    data: Partial<
      Pick<TutorConversationRecord, 'conversationStatus' | 'lastMessageId' | 'lastActivityAt'>
    >,
  ): Promise<TutorConversationRecord> {
    const row = await this.prisma.tutorConversation.update({ where: { id }, data });
    return this.mapConversation(row);
  }

  async listParticipants(conversationId: string): Promise<TutorConversationParticipantRecord[]> {
    const rows = await this.prisma.tutorConversationParticipant.findMany({
      where: { conversationId },
    });
    return rows.map((r) => ({
      ...r,
      participantRole: r.participantRole as TutorConversationParticipantRecord['participantRole'],
      participantStatus:
        r.participantStatus as TutorConversationParticipantRecord['participantStatus'],
    }));
  }

  async updateParticipantLastRead(conversationId: string, userId: string): Promise<void> {
    await this.prisma.tutorConversationParticipant.updateMany({
      where: { conversationId, userId },
      data: { lastReadAt: new Date() },
    });
  }

  async listMessages(conversationId: string): Promise<TutorMessageRecord[]> {
    const rows = await this.prisma.tutorMessage.findMany({
      where: { conversationId, deletedAt: null },
      include: { attachments: true },
      orderBy: { sentAt: 'asc' },
    });
    return rows.map((r) => this.mapMessage(r));
  }

  async createMessage(
    data: Omit<
      TutorMessageRecord,
      'id' | 'sentAt' | 'editedAt' | 'deletedAt' | 'createdAt' | 'attachments'
    >,
    attachments?: Array<Omit<TutorMessageAttachmentRecord, 'id' | 'messageId' | 'uploadedAt'>>,
  ): Promise<TutorMessageRecord> {
    const row = await this.prisma.tutorMessage.create({
      data: {
        ...data,
        ...(attachments?.length
          ? {
              attachments: {
                create: attachments.map((a) => ({
                  storageReference: a.storageReference,
                  fileName: a.fileName,
                  mimeType: a.mimeType,
                  fileSize: a.fileSize,
                  scanStatus: a.scanStatus,
                })),
              },
            }
          : {}),
      },
      include: { attachments: true },
    });
    return this.mapMessage(row);
  }

  async createConsultation(
    data: Omit<
      TutorConsultationRequestRecord,
      'id' | 'tutorResponse' | 'respondedAt' | 'createdAt' | 'updatedAt'
    >,
  ): Promise<TutorConsultationRequestRecord> {
    const row = await this.prisma.tutorConsultationRequest.create({ data });
    return {
      ...row,
      consultationStatus: row.consultationStatus as ConsultationStatus,
    };
  }

  async findConsultationById(id: string): Promise<TutorConsultationRequestRecord | null> {
    const row = await this.prisma.tutorConsultationRequest.findUnique({ where: { id } });
    return row ? { ...row, consultationStatus: row.consultationStatus as ConsultationStatus } : null;
  }

  async updateConsultation(
    id: string,
    data: Partial<
      Pick<TutorConsultationRequestRecord, 'consultationStatus' | 'tutorResponse' | 'respondedAt'>
    >,
  ): Promise<TutorConsultationRequestRecord> {
    const row = await this.prisma.tutorConsultationRequest.update({ where: { id }, data });
    return { ...row, consultationStatus: row.consultationStatus as ConsultationStatus };
  }

  async listProposals(consultationRequestId: string): Promise<TutorConsultationProposalRecord[]> {
    const rows = await this.prisma.tutorConsultationProposal.findMany({
      where: { consultationRequestId },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((r) => ({
      ...r,
      proposalStatus: r.proposalStatus as TutorConsultationProposalRecord['proposalStatus'],
    }));
  }

  async createProposal(
    data: Omit<TutorConsultationProposalRecord, 'id' | 'createdAt'>,
  ): Promise<TutorConsultationProposalRecord> {
    const row = await this.prisma.tutorConsultationProposal.create({ data });
    return {
      ...row,
      proposalStatus: row.proposalStatus as TutorConsultationProposalRecord['proposalStatus'],
    };
  }

  async createReport(
    data: Omit<
      TutorConversationReportRecord,
      'id' | 'moderationStatus' | 'reviewedBy' | 'reviewedAt' | 'resolutionNotes' | 'createdAt'
    >,
  ): Promise<TutorConversationReportRecord> {
    const row = await this.prisma.tutorConversationReport.create({ data });
    return {
      ...row,
      moderationStatus: row.moderationStatus as TutorConversationReportRecord['moderationStatus'],
    };
  }

  async listReports(
    status?: TutorConversationReportRecord['moderationStatus'],
  ): Promise<TutorConversationReportRecord[]> {
    const rows = await this.prisma.tutorConversationReport.findMany({
      where: status ? { moderationStatus: status } : undefined,
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((r) => ({
      ...r,
      moderationStatus: r.moderationStatus as TutorConversationReportRecord['moderationStatus'],
    }));
  }

  async findReportById(id: string): Promise<TutorConversationReportRecord | null> {
    const row = await this.prisma.tutorConversationReport.findUnique({ where: { id } });
    return row
      ? {
          ...row,
          moderationStatus: row.moderationStatus as TutorConversationReportRecord['moderationStatus'],
        }
      : null;
  }

  async updateReport(
    id: string,
    data: Partial<
      Pick<TutorConversationReportRecord, 'moderationStatus' | 'reviewedBy' | 'reviewedAt' | 'resolutionNotes'>
    >,
  ): Promise<TutorConversationReportRecord> {
    const row = await this.prisma.tutorConversationReport.update({ where: { id }, data });
    return {
      ...row,
      moderationStatus: row.moderationStatus as TutorConversationReportRecord['moderationStatus'],
    };
  }

  private mapEnquiry(row: {
    id: string;
    tutorId: string;
    studentId: string;
    initiatedByUserId: string;
    relatedServiceId: string | null;
    academicContextId: string | null;
    subjectId: string | null;
    courseId: string | null;
    enquiryCategory: string;
    initialMessage: string;
    preferredLanguage: string;
    enquiryStatus: string;
    lastMessageAt: Date;
    resolvedAt: Date | null;
    closedAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
  }): TutorEnquiryRecord {
    return {
      ...row,
      enquiryCategory: row.enquiryCategory as EnquiryCategory,
      enquiryStatus: row.enquiryStatus as EnquiryStatus,
    };
  }

  private mapConversation(row: {
    id: string;
    enquiryId: string;
    conversationStatus: string;
    lastMessageId: string | null;
    lastActivityAt: Date;
    createdAt: Date;
    updatedAt: Date;
  }): TutorConversationRecord {
    return {
      ...row,
      conversationStatus: row.conversationStatus as TutorConversationRecord['conversationStatus'],
    };
  }

  private mapMessage(row: {
    id: string;
    conversationId: string;
    senderUserId: string;
    messageType: string;
    messageText: string;
    messageStatus: string;
    replyToMessageId: string | null;
    sentAt: Date;
    editedAt: Date | null;
    deletedAt: Date | null;
    createdAt: Date;
    attachments: Array<{
      id: string;
      messageId: string;
      storageReference: string;
      fileName: string;
      mimeType: string;
      fileSize: number;
      scanStatus: string;
      uploadedAt: Date;
    }>;
  }): TutorMessageRecord {
    return {
      ...row,
      messageStatus: row.messageStatus as TutorMessageRecord['messageStatus'],
      attachments: row.attachments.map((a) => ({
        ...a,
        scanStatus: a.scanStatus as TutorMessageAttachmentRecord['scanStatus'],
      })),
    };
  }
}
