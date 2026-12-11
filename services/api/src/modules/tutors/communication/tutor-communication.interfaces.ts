export const TUTOR_COMMUNICATION_REPOSITORY = Symbol('TUTOR_COMMUNICATION_REPOSITORY');

export const ENQUIRY_CATEGORIES = [
  'GENERAL_ENQUIRY',
  'COURSE_INFORMATION',
  'SUBJECT_SUPPORT',
  'TEACHING_METHOD',
  'SESSION_DURATION',
  'GROUP_LEARNING',
  'PRICING_INFORMATION',
  'CONSULTATION_REQUEST',
  'OTHER',
] as const;

export type EnquiryCategory = (typeof ENQUIRY_CATEGORIES)[number];

export const ENQUIRY_STATUSES = [
  'OPEN',
  'AWAITING_TUTOR',
  'AWAITING_STUDENT',
  'CONSULTATION_PENDING',
  'RESOLVED',
  'CLOSED',
  'REPORTED',
] as const;

export type EnquiryStatus = (typeof ENQUIRY_STATUSES)[number];

export const CONSULTATION_STATUSES = [
  'REQUESTED',
  'ACCEPTED',
  'DECLINED',
  'RESCHEDULE_REQUESTED',
  'CANCELLED',
  'EXPIRED',
] as const;

export type ConsultationStatus = (typeof CONSULTATION_STATUSES)[number];

export interface TutorEnquiryRecord {
  id: string;
  tutorId: string;
  studentId: string;
  initiatedByUserId: string;
  relatedServiceId: string | null;
  academicContextId: string | null;
  subjectId: string | null;
  courseId: string | null;
  enquiryCategory: EnquiryCategory;
  initialMessage: string;
  preferredLanguage: string;
  enquiryStatus: EnquiryStatus;
  lastMessageAt: Date;
  resolvedAt: Date | null;
  closedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface TutorConversationRecord {
  id: string;
  enquiryId: string;
  conversationStatus: 'ACTIVE' | 'CLOSED' | 'RESTRICTED';
  lastMessageId: string | null;
  lastActivityAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface TutorConversationParticipantRecord {
  id: string;
  conversationId: string;
  userId: string;
  participantRole: 'STUDENT' | 'PARENT' | 'TUTOR' | 'MODERATOR';
  participantStatus: 'ACTIVE' | 'LEFT' | 'RESTRICTED';
  joinedAt: Date;
  lastReadAt: Date | null;
  leftAt: Date | null;
}

export interface TutorMessageAttachmentRecord {
  id: string;
  messageId: string;
  storageReference: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  scanStatus: 'PENDING' | 'CLEAN' | 'INFECTED' | 'FAILED';
  uploadedAt: Date;
}

export interface TutorMessageRecord {
  id: string;
  conversationId: string;
  senderUserId: string;
  messageType: string;
  messageText: string;
  messageStatus: 'SENT' | 'DELIVERED' | 'READ' | 'FAILED';
  replyToMessageId: string | null;
  sentAt: Date;
  editedAt: Date | null;
  deletedAt: Date | null;
  createdAt: Date;
  attachments: TutorMessageAttachmentRecord[];
}

export interface TutorConsultationRequestRecord {
  id: string;
  enquiryId: string;
  tutorId: string;
  studentId: string;
  requestedByUserId: string;
  preferredStartAt: Date;
  preferredEndAt: Date;
  timezone: string;
  consultationFormat: string;
  consultationStatus: ConsultationStatus;
  tutorResponse: string | null;
  respondedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface TutorConsultationProposalRecord {
  id: string;
  consultationRequestId: string;
  proposedStartAt: Date;
  proposedEndAt: Date;
  timezone: string;
  proposedByUserId: string;
  proposalStatus: 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'SUPERSEDED';
  createdAt: Date;
}

export interface TutorConversationReportRecord {
  id: string;
  conversationId: string;
  reportedMessageId: string | null;
  reportedByUserId: string;
  reportCategory: string;
  reportDescription: string;
  moderationStatus: 'OPEN' | 'UNDER_REVIEW' | 'RESOLVED' | 'DISMISSED';
  reviewedBy: string | null;
  reviewedAt: Date | null;
  resolutionNotes: string | null;
  createdAt: Date;
}

export interface ITutorCommunicationRepository {
  createEnquiryWithConversation(
    enquiry: Omit<
      TutorEnquiryRecord,
      'id' | 'lastMessageAt' | 'resolvedAt' | 'closedAt' | 'createdAt' | 'updatedAt'
    >,
    participants: Array<{ userId: string; participantRole: 'STUDENT' | 'PARENT' | 'TUTOR' }>,
  ): Promise<{
    enquiry: TutorEnquiryRecord;
    conversation: TutorConversationRecord;
    initialMessage: TutorMessageRecord;
  }>;

  findEnquiryById(id: string): Promise<TutorEnquiryRecord | null>;
  listEnquiriesForStudent(studentId: string): Promise<TutorEnquiryRecord[]>;
  listEnquiriesForTutor(tutorId: string, status?: EnquiryStatus): Promise<TutorEnquiryRecord[]>;
  updateEnquiry(
    id: string,
    data: Partial<
      Pick<TutorEnquiryRecord, 'enquiryStatus' | 'lastMessageAt' | 'resolvedAt' | 'closedAt'>
    >,
  ): Promise<TutorEnquiryRecord>;

  findConversationByEnquiryId(enquiryId: string): Promise<TutorConversationRecord | null>;
  findConversationById(id: string): Promise<TutorConversationRecord | null>;
  updateConversation(
    id: string,
    data: Partial<Pick<TutorConversationRecord, 'conversationStatus' | 'lastMessageId' | 'lastActivityAt'>>,
  ): Promise<TutorConversationRecord>;
  listParticipants(conversationId: string): Promise<TutorConversationParticipantRecord[]>;
  updateParticipantLastRead(conversationId: string, userId: string): Promise<void>;

  listMessages(conversationId: string): Promise<TutorMessageRecord[]>;
  createMessage(
    data: Omit<
      TutorMessageRecord,
      'id' | 'sentAt' | 'editedAt' | 'deletedAt' | 'createdAt' | 'attachments'
    >,
    attachments?: Array<Omit<TutorMessageAttachmentRecord, 'id' | 'messageId' | 'uploadedAt'>>,
  ): Promise<TutorMessageRecord>;

  createConsultation(
    data: Omit<
      TutorConsultationRequestRecord,
      'id' | 'tutorResponse' | 'respondedAt' | 'createdAt' | 'updatedAt'
    >,
  ): Promise<TutorConsultationRequestRecord>;
  findConsultationById(id: string): Promise<TutorConsultationRequestRecord | null>;
  updateConsultation(
    id: string,
    data: Partial<
      Pick<TutorConsultationRequestRecord, 'consultationStatus' | 'tutorResponse' | 'respondedAt'>
    >,
  ): Promise<TutorConsultationRequestRecord>;
  listProposals(consultationRequestId: string): Promise<TutorConsultationProposalRecord[]>;
  createProposal(
    data: Omit<TutorConsultationProposalRecord, 'id' | 'createdAt'>,
  ): Promise<TutorConsultationProposalRecord>;

  createReport(
    data: Omit<
      TutorConversationReportRecord,
      'id' | 'moderationStatus' | 'reviewedBy' | 'reviewedAt' | 'resolutionNotes' | 'createdAt'
    >,
  ): Promise<TutorConversationReportRecord>;
  listReports(status?: TutorConversationReportRecord['moderationStatus']): Promise<TutorConversationReportRecord[]>;
  findReportById(id: string): Promise<TutorConversationReportRecord | null>;
  updateReport(
    id: string,
    data: Partial<
      Pick<TutorConversationReportRecord, 'moderationStatus' | 'reviewedBy' | 'reviewedAt' | 'resolutionNotes'>
    >,
  ): Promise<TutorConversationReportRecord>;
}
