import { randomUUID } from 'crypto';
import {
  ITutorReviewsRepository,
  ReviewStatus,
  TutorReputationSnapshotRecord,
  TutorReviewDisputeRecord,
  TutorReviewEntitlementRecord,
  TutorReviewRecord,
  TutorReviewReportRecord,
  TutorReviewResponseRecord,
} from '../tutor-reviews.interfaces';

export class InMemoryTutorReviewsRepository implements ITutorReviewsRepository {
  private readonly entitlements = new Map<string, TutorReviewEntitlementRecord>();
  private readonly reviews = new Map<string, TutorReviewRecord>();
  private readonly reports = new Map<string, TutorReviewReportRecord>();
  private readonly disputes = new Map<string, TutorReviewDisputeRecord>();
  private readonly snapshots = new Map<string, TutorReputationSnapshotRecord>();

  async createEntitlement(
    data: Omit<TutorReviewEntitlementRecord, 'id' | 'consumedAt' | 'createdAt'>,
  ): Promise<TutorReviewEntitlementRecord> {
    const record: TutorReviewEntitlementRecord = {
      ...data,
      id: randomUUID(),
      consumedAt: null,
      createdAt: new Date(),
    };
    this.entitlements.set(record.id, record);
    return record;
  }

  async findEntitlementById(id: string): Promise<TutorReviewEntitlementRecord | null> {
    return this.entitlements.get(id) ?? null;
  }

  async listEntitlementsForStudent(studentId: string): Promise<TutorReviewEntitlementRecord[]> {
    return Array.from(this.entitlements.values()).filter(
      (e) => e.studentId === studentId && e.eligibilityStatus === 'ELIGIBLE',
    );
  }

  async consumeEntitlement(id: string): Promise<TutorReviewEntitlementRecord> {
    const existing = this.entitlements.get(id)!;
    const updated: TutorReviewEntitlementRecord = {
      ...existing,
      eligibilityStatus: 'CONSUMED',
      consumedAt: new Date(),
    };
    this.entitlements.set(id, updated);
    return updated;
  }

  async createReview(
    data: Omit<TutorReviewRecord, 'id' | 'createdAt' | 'updatedAt' | 'dimensions' | 'response'>,
    dimensions: Array<{ dimensionCode: string; ratingValue: number }>,
  ): Promise<TutorReviewRecord> {
    const now = new Date();
    const reviewId = randomUUID();
    const record: TutorReviewRecord = {
      ...data,
      id: reviewId,
      createdAt: now,
      updatedAt: now,
      dimensions: dimensions.map((d) => ({
        id: randomUUID(),
        reviewId,
        dimensionCode: d.dimensionCode,
        ratingValue: d.ratingValue,
        createdAt: now,
      })),
      response: null,
    };
    this.reviews.set(reviewId, record);
    return record;
  }

  async findReviewById(id: string): Promise<TutorReviewRecord | null> {
    return this.reviews.get(id) ?? null;
  }

  async listReviewsByStudent(studentId: string): Promise<TutorReviewRecord[]> {
    return Array.from(this.reviews.values()).filter((r) => r.studentId === studentId);
  }

  async listReviewsByTutor(tutorId: string, status?: ReviewStatus): Promise<TutorReviewRecord[]> {
    return Array.from(this.reviews.values()).filter(
      (r) => r.tutorId === tutorId && (!status || r.reviewStatus === status),
    );
  }

  async listAllReviews(status?: ReviewStatus): Promise<TutorReviewRecord[]> {
    return Array.from(this.reviews.values()).filter(
      (r) => !status || r.reviewStatus === status,
    );
  }

  async updateReview(
    id: string,
    data: Partial<
      Pick<
        TutorReviewRecord,
        'overallRating' | 'reviewTitle' | 'reviewText' | 'anonymousPublicDisplay' | 'reviewStatus' | 'publishedAt'
      >
    >,
  ): Promise<TutorReviewRecord> {
    const existing = this.reviews.get(id)!;
    const updated: TutorReviewRecord = { ...existing, ...data, updatedAt: new Date() };
    this.reviews.set(id, updated);
    return updated;
  }

  async upsertReviewResponse(
    reviewId: string,
    tutorId: string,
    responseText: string,
  ): Promise<TutorReviewResponseRecord> {
    const review = this.reviews.get(reviewId)!;
    const now = new Date();
    const response: TutorReviewResponseRecord = {
      id: review.response?.id ?? randomUUID(),
      reviewId,
      tutorId,
      responseText,
      responseStatus: 'PUBLISHED',
      submittedAt: review.response?.submittedAt ?? now,
      publishedAt: review.response?.publishedAt ?? now,
      updatedAt: now,
    };
    review.response = response;
    return response;
  }

  async createReport(
    data: Omit<
      TutorReviewReportRecord,
      'id' | 'reportStatus' | 'reviewedBy' | 'reviewedAt' | 'resolutionNotes' | 'createdAt'
    >,
  ): Promise<TutorReviewReportRecord> {
    const record: TutorReviewReportRecord = {
      ...data,
      id: randomUUID(),
      reportStatus: 'OPEN',
      reviewedBy: null,
      reviewedAt: null,
      resolutionNotes: null,
      createdAt: new Date(),
    };
    this.reports.set(record.id, record);
    return record;
  }

  async listReports(): Promise<TutorReviewReportRecord[]> {
    return Array.from(this.reports.values());
  }

  async findReportById(id: string): Promise<TutorReviewReportRecord | null> {
    return this.reports.get(id) ?? null;
  }

  async updateReport(
    id: string,
    data: Partial<
      Pick<TutorReviewReportRecord, 'reportStatus' | 'reviewedBy' | 'reviewedAt' | 'resolutionNotes'>
    >,
  ): Promise<TutorReviewReportRecord> {
    const existing = this.reports.get(id)!;
    const updated: TutorReviewReportRecord = { ...existing, ...data };
    this.reports.set(id, updated);
    return updated;
  }

  async createDispute(
    data: Omit<
      TutorReviewDisputeRecord,
      'id' | 'disputeStatus' | 'reviewedBy' | 'reviewedAt' | 'resolutionNotes' | 'createdAt' | 'updatedAt'
    >,
  ): Promise<TutorReviewDisputeRecord> {
    const now = new Date();
    const record: TutorReviewDisputeRecord = {
      ...data,
      id: randomUUID(),
      disputeStatus: 'OPEN',
      reviewedBy: null,
      reviewedAt: null,
      resolutionNotes: null,
      createdAt: now,
      updatedAt: now,
    };
    this.disputes.set(record.id, record);
    return record;
  }

  async listDisputes(): Promise<TutorReviewDisputeRecord[]> {
    return Array.from(this.disputes.values());
  }

  async findDisputeById(id: string): Promise<TutorReviewDisputeRecord | null> {
    return this.disputes.get(id) ?? null;
  }

  async updateDispute(
    id: string,
    data: Partial<
      Pick<TutorReviewDisputeRecord, 'disputeStatus' | 'reviewedBy' | 'reviewedAt' | 'resolutionNotes'>
    >,
  ): Promise<TutorReviewDisputeRecord> {
    const existing = this.disputes.get(id)!;
    const updated: TutorReviewDisputeRecord = { ...existing, ...data, updatedAt: new Date() };
    this.disputes.set(id, updated);
    return updated;
  }

  async getReputationSnapshot(tutorId: string): Promise<TutorReputationSnapshotRecord | null> {
    return this.snapshots.get(tutorId) ?? null;
  }

  async upsertReputationSnapshot(
    tutorId: string,
    data: Omit<TutorReputationSnapshotRecord, 'id' | 'tutorId'>,
  ): Promise<TutorReputationSnapshotRecord> {
    const existing = this.snapshots.get(tutorId);
    const record: TutorReputationSnapshotRecord = {
      id: existing?.id ?? randomUUID(),
      tutorId,
      ...data,
    };
    this.snapshots.set(tutorId, record);
    return record;
  }
}
