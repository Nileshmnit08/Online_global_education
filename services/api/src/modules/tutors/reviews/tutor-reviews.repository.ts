import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../database/prisma.service';
import {
  ITutorReviewsRepository,
  ReviewSource,
  ReviewStatus,
  TutorReputationSnapshotRecord,
  TutorReviewDisputeRecord,
  TutorReviewEntitlementRecord,
  TutorReviewRecord,
  TutorReviewReportRecord,
  TutorReviewResponseRecord,
} from './tutor-reviews.interfaces';

@Injectable()
export class TutorReviewsRepository implements ITutorReviewsRepository {
  constructor(private readonly prisma: PrismaService) {}

  async createEntitlement(
    data: Omit<TutorReviewEntitlementRecord, 'id' | 'consumedAt' | 'createdAt'>,
  ): Promise<TutorReviewEntitlementRecord> {
    const row = await this.prisma.tutorReviewEntitlement.create({ data });
    return this.mapEntitlement(row);
  }

  async findEntitlementById(id: string): Promise<TutorReviewEntitlementRecord | null> {
    const row = await this.prisma.tutorReviewEntitlement.findUnique({ where: { id } });
    return row ? this.mapEntitlement(row) : null;
  }

  async listEntitlementsForStudent(studentId: string): Promise<TutorReviewEntitlementRecord[]> {
    const rows = await this.prisma.tutorReviewEntitlement.findMany({
      where: { studentId, eligibilityStatus: 'ELIGIBLE' },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((r) => this.mapEntitlement(r));
  }

  async consumeEntitlement(id: string): Promise<TutorReviewEntitlementRecord> {
    const row = await this.prisma.tutorReviewEntitlement.update({
      where: { id },
      data: { eligibilityStatus: 'CONSUMED', consumedAt: new Date() },
    });
    return this.mapEntitlement(row);
  }

  async createReview(
    data: Omit<TutorReviewRecord, 'id' | 'createdAt' | 'updatedAt' | 'dimensions' | 'response'>,
    dimensions: Array<{ dimensionCode: string; ratingValue: number }>,
  ): Promise<TutorReviewRecord> {
    const row = await this.prisma.tutorReview.create({
      data: {
        tutorId: data.tutorId,
        reviewerUserId: data.submittedByUserId,
        rating: data.overallRating,
        comment: data.reviewText,
        entitlementId: data.entitlementId,
        studentId: data.studentId,
        submittedByUserId: data.submittedByUserId,
        overallRating: data.overallRating,
        reviewTitle: data.reviewTitle,
        reviewText: data.reviewText,
        reviewLanguage: data.reviewLanguage,
        anonymousPublicDisplay: data.anonymousPublicDisplay,
        reviewStatus: data.reviewStatus,
        submittedAt: data.submittedAt,
        publishedAt: data.publishedAt,
        ...(dimensions.length
          ? {
              dimensions: {
                create: dimensions.map((d) => ({
                  dimensionCode: d.dimensionCode,
                  ratingValue: d.ratingValue,
                })),
              },
            }
          : {}),
      },
      include: { dimensions: true, response: true },
    });
    return this.mapReview(row);
  }

  async findReviewById(id: string): Promise<TutorReviewRecord | null> {
    const row = await this.prisma.tutorReview.findUnique({
      where: { id },
      include: { dimensions: true, response: true },
    });
    return row ? this.mapReview(row) : null;
  }

  async listReviewsByStudent(studentId: string): Promise<TutorReviewRecord[]> {
    const rows = await this.prisma.tutorReview.findMany({
      where: { studentId },
      include: { dimensions: true, response: true },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((r) => this.mapReview(r));
  }

  async listReviewsByTutor(tutorId: string, status?: ReviewStatus): Promise<TutorReviewRecord[]> {
    const rows = await this.prisma.tutorReview.findMany({
      where: { tutorId, ...(status ? { reviewStatus: status } : {}) },
      include: { dimensions: true, response: true },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((r) => this.mapReview(r));
  }

  async listAllReviews(status?: ReviewStatus): Promise<TutorReviewRecord[]> {
    const rows = await this.prisma.tutorReview.findMany({
      where: status ? { reviewStatus: status } : undefined,
      include: { dimensions: true, response: true },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((r) => this.mapReview(r));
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
    const row = await this.prisma.tutorReview.update({
      where: { id },
      data: {
        ...data,
        ...(data.overallRating !== undefined ? { rating: data.overallRating } : {}),
        ...(data.reviewText !== undefined ? { comment: data.reviewText } : {}),
      },
      include: { dimensions: true, response: true },
    });
    return this.mapReview(row);
  }

  async upsertReviewResponse(
    reviewId: string,
    tutorId: string,
    responseText: string,
  ): Promise<TutorReviewResponseRecord> {
    const row = await this.prisma.tutorReviewResponse.upsert({
      where: { reviewId },
      create: {
        reviewId,
        tutorId,
        responseText,
        responseStatus: 'PUBLISHED',
        publishedAt: new Date(),
      },
      update: { responseText },
    });
    return {
      ...row,
      responseStatus: row.responseStatus as TutorReviewResponseRecord['responseStatus'],
    };
  }

  async createReport(
    data: Omit<
      TutorReviewReportRecord,
      'id' | 'reportStatus' | 'reviewedBy' | 'reviewedAt' | 'resolutionNotes' | 'createdAt'
    >,
  ): Promise<TutorReviewReportRecord> {
    const row = await this.prisma.tutorReviewReport.create({ data });
    return { ...row, reportStatus: row.reportStatus as TutorReviewReportRecord['reportStatus'] };
  }

  async listReports(): Promise<TutorReviewReportRecord[]> {
    const rows = await this.prisma.tutorReviewReport.findMany({ orderBy: { createdAt: 'desc' } });
    return rows.map((r) => ({
      ...r,
      reportStatus: r.reportStatus as TutorReviewReportRecord['reportStatus'],
    }));
  }

  async findReportById(id: string): Promise<TutorReviewReportRecord | null> {
    const row = await this.prisma.tutorReviewReport.findUnique({ where: { id } });
    return row
      ? { ...row, reportStatus: row.reportStatus as TutorReviewReportRecord['reportStatus'] }
      : null;
  }

  async updateReport(
    id: string,
    data: Partial<
      Pick<TutorReviewReportRecord, 'reportStatus' | 'reviewedBy' | 'reviewedAt' | 'resolutionNotes'>
    >,
  ): Promise<TutorReviewReportRecord> {
    const row = await this.prisma.tutorReviewReport.update({ where: { id }, data });
    return { ...row, reportStatus: row.reportStatus as TutorReviewReportRecord['reportStatus'] };
  }

  async createDispute(
    data: Omit<
      TutorReviewDisputeRecord,
      'id' | 'disputeStatus' | 'reviewedBy' | 'reviewedAt' | 'resolutionNotes' | 'createdAt' | 'updatedAt'
    >,
  ): Promise<TutorReviewDisputeRecord> {
    const row = await this.prisma.tutorReviewDispute.create({ data });
    return { ...row, disputeStatus: row.disputeStatus as TutorReviewDisputeRecord['disputeStatus'] };
  }

  async listDisputes(): Promise<TutorReviewDisputeRecord[]> {
    const rows = await this.prisma.tutorReviewDispute.findMany({ orderBy: { createdAt: 'desc' } });
    return rows.map((r) => ({
      ...r,
      disputeStatus: r.disputeStatus as TutorReviewDisputeRecord['disputeStatus'],
    }));
  }

  async findDisputeById(id: string): Promise<TutorReviewDisputeRecord | null> {
    const row = await this.prisma.tutorReviewDispute.findUnique({ where: { id } });
    return row
      ? { ...row, disputeStatus: row.disputeStatus as TutorReviewDisputeRecord['disputeStatus'] }
      : null;
  }

  async updateDispute(
    id: string,
    data: Partial<
      Pick<TutorReviewDisputeRecord, 'disputeStatus' | 'reviewedBy' | 'reviewedAt' | 'resolutionNotes'>
    >,
  ): Promise<TutorReviewDisputeRecord> {
    const row = await this.prisma.tutorReviewDispute.update({ where: { id }, data });
    return { ...row, disputeStatus: row.disputeStatus as TutorReviewDisputeRecord['disputeStatus'] };
  }

  async getReputationSnapshot(tutorId: string): Promise<TutorReputationSnapshotRecord | null> {
    const row = await this.prisma.tutorReputationSnapshot.findUnique({ where: { tutorId } });
    if (!row) return null;
    return {
      id: row.id,
      tutorId: row.tutorId,
      averageRating: row.averageRating !== null ? Number(row.averageRating) : null,
      totalPublishedReviews: row.totalPublishedReviews,
      ratingDistribution: row.ratingDistribution as Record<string, number>,
      dimensionSummary: row.dimensionSummary as Record<string, { average: number; count: number }>,
      calculatedAt: row.calculatedAt,
    };
  }

  async upsertReputationSnapshot(
    tutorId: string,
    data: Omit<TutorReputationSnapshotRecord, 'id' | 'tutorId'>,
  ): Promise<TutorReputationSnapshotRecord> {
    const row = await this.prisma.tutorReputationSnapshot.upsert({
      where: { tutorId },
      create: {
        tutorId,
        averageRating: data.averageRating,
        totalPublishedReviews: data.totalPublishedReviews,
        ratingDistribution: data.ratingDistribution as Prisma.InputJsonValue,
        dimensionSummary: data.dimensionSummary as Prisma.InputJsonValue,
        calculatedAt: data.calculatedAt,
      },
      update: {
        averageRating: data.averageRating,
        totalPublishedReviews: data.totalPublishedReviews,
        ratingDistribution: data.ratingDistribution as Prisma.InputJsonValue,
        dimensionSummary: data.dimensionSummary as Prisma.InputJsonValue,
        calculatedAt: data.calculatedAt,
      },
    });
    return {
      id: row.id,
      tutorId: row.tutorId,
      averageRating: row.averageRating !== null ? Number(row.averageRating) : null,
      totalPublishedReviews: row.totalPublishedReviews,
      ratingDistribution: row.ratingDistribution as Record<string, number>,
      dimensionSummary: row.dimensionSummary as Record<string, { average: number; count: number }>,
      calculatedAt: row.calculatedAt,
    };
  }

  private mapEntitlement(row: {
    id: string;
    tutorId: string;
    studentId: string;
    completedSessionId: string;
    eligibleReviewerUserId: string;
    reviewSource: string;
    eligibilityStatus: string;
    expiresAt: Date;
    consumedAt: Date | null;
    createdAt: Date;
  }): TutorReviewEntitlementRecord {
    return {
      ...row,
      reviewSource: row.reviewSource as ReviewSource,
      eligibilityStatus: row.eligibilityStatus as TutorReviewEntitlementRecord['eligibilityStatus'],
    };
  }

  private mapReview(row: {
    id: string;
    tutorId: string;
    entitlementId: string | null;
    studentId: string | null;
    submittedByUserId: string | null;
    overallRating: number | null;
    rating: number | null;
    reviewTitle: string | null;
    reviewText: string | null;
    reviewLanguage: string;
    anonymousPublicDisplay: boolean;
    reviewStatus: string;
    submittedAt: Date | null;
    publishedAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
    dimensions: Array<{ id: string; reviewId: string; dimensionCode: string; ratingValue: number; createdAt: Date }>;
    response: {
      id: string;
      reviewId: string;
      tutorId: string;
      responseText: string;
      responseStatus: string;
      submittedAt: Date;
      publishedAt: Date | null;
      updatedAt: Date;
    } | null;
  }): TutorReviewRecord {
    return {
      id: row.id,
      tutorId: row.tutorId,
      entitlementId: row.entitlementId ?? '',
      studentId: row.studentId ?? '',
      submittedByUserId: row.submittedByUserId ?? '',
      overallRating: row.overallRating ?? row.rating ?? 0,
      reviewTitle: row.reviewTitle,
      reviewText: row.reviewText,
      reviewLanguage: row.reviewLanguage,
      anonymousPublicDisplay: row.anonymousPublicDisplay,
      reviewStatus: row.reviewStatus as ReviewStatus,
      submittedAt: row.submittedAt,
      publishedAt: row.publishedAt,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      dimensions: row.dimensions,
      response: row.response
        ? {
            ...row.response,
            responseStatus: row.response.responseStatus as TutorReviewResponseRecord['responseStatus'],
          }
        : null,
    };
  }
}
