export const TUTOR_REVIEWS_REPOSITORY = Symbol('TUTOR_REVIEWS_REPOSITORY');

export const REVIEW_SOURCES = [
  'ONE_TO_ONE_LESSON',
  'GROUP_LESSON',
  'CONSULTATION',
  'COURSE_ENGAGEMENT',
] as const;

export type ReviewSource = (typeof REVIEW_SOURCES)[number];

export const REVIEW_STATUSES = [
  'DRAFT',
  'SUBMITTED',
  'PENDING_MODERATION',
  'PUBLISHED',
  'REJECTED',
  'HIDDEN',
  'REMOVED',
] as const;

export type ReviewStatus = (typeof REVIEW_STATUSES)[number];

export interface TutorReviewEntitlementRecord {
  id: string;
  tutorId: string;
  studentId: string;
  completedSessionId: string;
  eligibleReviewerUserId: string;
  reviewSource: ReviewSource;
  eligibilityStatus: 'ELIGIBLE' | 'CONSUMED' | 'EXPIRED' | 'REVOKED';
  expiresAt: Date;
  consumedAt: Date | null;
  createdAt: Date;
}

export interface TutorReviewDimensionRecord {
  id: string;
  reviewId: string;
  dimensionCode: string;
  ratingValue: number;
  createdAt: Date;
}

export interface TutorReviewResponseRecord {
  id: string;
  reviewId: string;
  tutorId: string;
  responseText: string;
  responseStatus: 'PUBLISHED' | 'HIDDEN' | 'REMOVED';
  submittedAt: Date;
  publishedAt: Date | null;
  updatedAt: Date;
}

export interface TutorReviewRecord {
  id: string;
  tutorId: string;
  entitlementId: string;
  studentId: string;
  submittedByUserId: string;
  overallRating: number;
  reviewTitle: string | null;
  reviewText: string | null;
  reviewLanguage: string;
  anonymousPublicDisplay: boolean;
  reviewStatus: ReviewStatus;
  submittedAt: Date | null;
  publishedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  dimensions: TutorReviewDimensionRecord[];
  response: TutorReviewResponseRecord | null;
}

export interface TutorReviewReportRecord {
  id: string;
  reviewId: string;
  reportedByUserId: string;
  reportCategory: string;
  reportDescription: string;
  reportStatus: 'OPEN' | 'UNDER_REVIEW' | 'RESOLVED' | 'DISMISSED';
  reviewedBy: string | null;
  reviewedAt: Date | null;
  resolutionNotes: string | null;
  createdAt: Date;
}

export interface TutorReviewDisputeRecord {
  id: string;
  reviewId: string;
  tutorId: string;
  disputeReason: string;
  supportingEvidenceReference: string | null;
  disputeStatus: 'OPEN' | 'UNDER_REVIEW' | 'UPHELD' | 'REJECTED';
  reviewedBy: string | null;
  reviewedAt: Date | null;
  resolutionNotes: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface TutorReputationSnapshotRecord {
  id: string;
  tutorId: string;
  averageRating: number | null;
  totalPublishedReviews: number;
  ratingDistribution: Record<string, number>;
  dimensionSummary: Record<string, { average: number; count: number }>;
  calculatedAt: Date;
}

export interface ITutorReviewsRepository {
  createEntitlement(
    data: Omit<TutorReviewEntitlementRecord, 'id' | 'consumedAt' | 'createdAt'>,
  ): Promise<TutorReviewEntitlementRecord>;
  findEntitlementById(id: string): Promise<TutorReviewEntitlementRecord | null>;
  listEntitlementsForStudent(studentId: string): Promise<TutorReviewEntitlementRecord[]>;
  consumeEntitlement(id: string): Promise<TutorReviewEntitlementRecord>;

  createReview(
    data: Omit<
      TutorReviewRecord,
      'id' | 'createdAt' | 'updatedAt' | 'dimensions' | 'response'
    >,
    dimensions: Array<{ dimensionCode: string; ratingValue: number }>,
  ): Promise<TutorReviewRecord>;
  findReviewById(id: string): Promise<TutorReviewRecord | null>;
  listReviewsByStudent(studentId: string): Promise<TutorReviewRecord[]>;
  listReviewsByTutor(tutorId: string, status?: ReviewStatus): Promise<TutorReviewRecord[]>;
  listAllReviews(status?: ReviewStatus): Promise<TutorReviewRecord[]>;
  updateReview(
    id: string,
    data: Partial<
      Pick<
        TutorReviewRecord,
        'overallRating' | 'reviewTitle' | 'reviewText' | 'anonymousPublicDisplay' | 'reviewStatus' | 'publishedAt'
      >
    >,
  ): Promise<TutorReviewRecord>;

  upsertReviewResponse(
    reviewId: string,
    tutorId: string,
    responseText: string,
  ): Promise<TutorReviewResponseRecord>;

  createReport(
    data: Omit<
      TutorReviewReportRecord,
      'id' | 'reportStatus' | 'reviewedBy' | 'reviewedAt' | 'resolutionNotes' | 'createdAt'
    >,
  ): Promise<TutorReviewReportRecord>;
  listReports(): Promise<TutorReviewReportRecord[]>;
  findReportById(id: string): Promise<TutorReviewReportRecord | null>;
  updateReport(
    id: string,
    data: Partial<
      Pick<TutorReviewReportRecord, 'reportStatus' | 'reviewedBy' | 'reviewedAt' | 'resolutionNotes'>
    >,
  ): Promise<TutorReviewReportRecord>;

  createDispute(
    data: Omit<
      TutorReviewDisputeRecord,
      'id' | 'disputeStatus' | 'reviewedBy' | 'reviewedAt' | 'resolutionNotes' | 'createdAt' | 'updatedAt'
    >,
  ): Promise<TutorReviewDisputeRecord>;
  listDisputes(): Promise<TutorReviewDisputeRecord[]>;
  findDisputeById(id: string): Promise<TutorReviewDisputeRecord | null>;
  updateDispute(
    id: string,
    data: Partial<
      Pick<TutorReviewDisputeRecord, 'disputeStatus' | 'reviewedBy' | 'reviewedAt' | 'resolutionNotes'>
    >,
  ): Promise<TutorReviewDisputeRecord>;

  getReputationSnapshot(tutorId: string): Promise<TutorReputationSnapshotRecord | null>;
  upsertReputationSnapshot(
    tutorId: string,
    data: Omit<TutorReputationSnapshotRecord, 'id' | 'tutorId'>,
  ): Promise<TutorReputationSnapshotRecord>;
}
