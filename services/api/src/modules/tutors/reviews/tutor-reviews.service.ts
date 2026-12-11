import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { IParentsRepository, PARENTS_REPOSITORY } from '../../parents/interfaces/parents.interfaces';
import { ITutorsRepository, TUTORS_REPOSITORY } from '../interfaces/tutors.interfaces';
import { TutorReputationService } from './tutor-reputation.service';
import {
  AdminResolveReviewActionDto,
  AdminReviewFilterDto,
  CreateReviewDisputeDto,
  ReportReviewDto,
  SubmitTutorReviewDto,
  TutorReviewResponseDto,
  UpdateTutorReviewDto,
} from './tutor-reviews.dto';
import {
  ITutorReviewsRepository,
  ReviewSource,
  TUTOR_REVIEWS_REPOSITORY,
  TutorReviewRecord,
} from './tutor-reviews.interfaces';

@Injectable()
export class TutorReviewsService {
  constructor(
    @Inject(TUTOR_REVIEWS_REPOSITORY) private readonly reviewsRepo: ITutorReviewsRepository,
    @Inject(TUTORS_REPOSITORY) private readonly tutorsRepo: ITutorsRepository,
    @Inject(PARENTS_REPOSITORY) private readonly parentsRepo: IParentsRepository,
    private readonly reputationService: TutorReputationService,
  ) {}

  /**
   * Called by completed learning-session workflows to grant a verifiable single-use review entitlement.
   */
  async issueCompletedSessionEntitlement(input: {
    tutorId: string;
    studentId: string;
    completedSessionId: string;
    eligibleReviewerUserId: string;
    reviewSource: ReviewSource;
    expiresInDays?: number;
  }) {
    const tutor = await this.tutorsRepo.findProfileById(input.tutorId);
    if (!tutor) throw new NotFoundException('Tutor profile not found');
    if (tutor.userId === input.studentId || tutor.userId === input.eligibleReviewerUserId) {
      throw new ForbiddenException('Tutors cannot be granted review entitlements for themselves');
    }

    return this.reviewsRepo.createEntitlement({
      tutorId: input.tutorId,
      studentId: input.studentId,
      completedSessionId: input.completedSessionId,
      eligibleReviewerUserId: input.eligibleReviewerUserId,
      reviewSource: input.reviewSource,
      eligibilityStatus: 'ELIGIBLE',
      expiresAt: new Date(Date.now() + (input.expiresInDays ?? 30) * 86400000),
    });
  }

  // --- Student Reviews ---

  async listStudentEligibility(studentId: string) {
    return { entitlements: await this.reviewsRepo.listEntitlementsForStudent(studentId) };
  }

  async submitStudentReview(studentId: string, dto: SubmitTutorReviewDto) {
    return this.submitReviewInternal(studentId, studentId, dto);
  }

  async listStudentReviews(studentId: string) {
    return { reviews: await this.reviewsRepo.listReviewsByStudent(studentId) };
  }

  async updateStudentReview(studentId: string, reviewId: string, dto: UpdateTutorReviewDto) {
    const review = await this.reviewsRepo.findReviewById(reviewId);
    if (!review) throw new NotFoundException('Review not found');
    if (review.submittedByUserId !== studentId && review.studentId !== studentId) {
      throw new ForbiddenException('Cannot edit another user’s review');
    }
    if (['REJECTED', 'HIDDEN', 'REMOVED'].includes(review.reviewStatus)) {
      throw new BadRequestException('Moderated or removed reviews cannot be edited');
    }

    const updated = await this.reviewsRepo.updateReview(reviewId, {
      ...(dto.overallRating !== undefined ? { overallRating: dto.overallRating } : {}),
      ...(dto.reviewTitle !== undefined ? { reviewTitle: dto.reviewTitle } : {}),
      ...(dto.reviewText !== undefined ? { reviewText: dto.reviewText } : {}),
      ...(dto.anonymousPublicDisplay !== undefined
        ? { anonymousPublicDisplay: dto.anonymousPublicDisplay }
        : {}),
    });

    if (updated.reviewStatus === 'PUBLISHED') {
      await this.reputationService.recalculateReputation(updated.tutorId);
    }
    return updated;
  }

  async reportReview(actorUserId: string, reviewId: string, dto: ReportReviewDto) {
    const review = await this.reviewsRepo.findReviewById(reviewId);
    if (!review) throw new NotFoundException('Review not found');
    return this.reviewsRepo.createReport({
      reviewId,
      reportedByUserId: actorUserId,
      reportCategory: dto.reportCategory,
      reportDescription: dto.reportDescription,
    });
  }

  // --- Parent Reviews ---

  async listParentChildEligibility(parentUserId: string, studentId: string) {
    await this.requireActiveParent(parentUserId, studentId);
    return { entitlements: await this.reviewsRepo.listEntitlementsForStudent(studentId) };
  }

  async submitParentReview(parentUserId: string, studentId: string, dto: SubmitTutorReviewDto) {
    await this.requireActiveParent(parentUserId, studentId);
    return this.submitReviewInternal(studentId, parentUserId, dto);
  }

  // --- Tutor Reviews & Reputation ---

  async listTutorReviews(tutorUserId: string) {
    const tutor = await this.requireTutorByUser(tutorUserId);
    const reviews = await this.reviewsRepo.listReviewsByTutor(tutor.id, 'PUBLISHED');
    return {
      reviews: reviews.map((r) => this.sanitizeReviewForPublic(r)),
    };
  }

  async getTutorReputation(tutorUserId: string) {
    const tutor = await this.requireTutorByUser(tutorUserId);
    return this.reputationService.getReputationSummary(tutor.id);
  }

  async respondToReview(tutorUserId: string, reviewId: string, dto: TutorReviewResponseDto) {
    const tutor = await this.requireTutorByUser(tutorUserId);
    const review = await this.reviewsRepo.findReviewById(reviewId);
    if (!review) throw new NotFoundException('Review not found');
    if (review.tutorId !== tutor.id) {
      throw new ForbiddenException('Cannot respond to another tutor’s review');
    }
    if (review.reviewStatus !== 'PUBLISHED') {
      throw new BadRequestException('Can only respond to published reviews');
    }
    return this.reviewsRepo.upsertReviewResponse(reviewId, tutor.id, dto.responseText.trim());
  }

  async disputeReview(tutorUserId: string, reviewId: string, dto: CreateReviewDisputeDto) {
    const tutor = await this.requireTutorByUser(tutorUserId);
    const review = await this.reviewsRepo.findReviewById(reviewId);
    if (!review) throw new NotFoundException('Review not found');
    if (review.tutorId !== tutor.id) {
      throw new ForbiddenException('Cannot dispute another tutor’s review');
    }
    return this.reviewsRepo.createDispute({
      reviewId,
      tutorId: tutor.id,
      disputeReason: dto.disputeReason.trim(),
      supportingEvidenceReference: dto.supportingEvidenceReference ?? null,
    });
  }

  // --- Public Discovery Endpoints ---

  async getPublicTutorReviews(tutorId: string) {
    const reviews = await this.reviewsRepo.listReviewsByTutor(tutorId, 'PUBLISHED');
    return {
      reviews: reviews.map((r) => this.sanitizeReviewForPublic(r)),
    };
  }

  async getPublicRatingSummary(tutorId: string) {
    return this.reputationService.getReputationSummary(tutorId);
  }

  // --- Admin Moderation, Reports, Disputes & Quality ---

  async listAdminReviews(filter: AdminReviewFilterDto) {
    return { reviews: await this.reviewsRepo.listAllReviews(filter.status) };
  }

  async getAdminReviewDetail(reviewId: string) {
    const review = await this.reviewsRepo.findReviewById(reviewId);
    if (!review) throw new NotFoundException('Review not found');
    return review;
  }

  async publishReview(reviewId: string) {
    const review = await this.reviewsRepo.findReviewById(reviewId);
    if (!review) throw new NotFoundException('Review not found');
    const updated = await this.reviewsRepo.updateReview(reviewId, {
      reviewStatus: 'PUBLISHED',
      publishedAt: review.publishedAt ?? new Date(),
    });
    await this.reputationService.recalculateReputation(updated.tutorId);
    return updated;
  }

  async rejectReview(reviewId: string) {
    const review = await this.reviewsRepo.findReviewById(reviewId);
    if (!review) throw new NotFoundException('Review not found');
    const updated = await this.reviewsRepo.updateReview(reviewId, { reviewStatus: 'REJECTED' });
    await this.reputationService.recalculateReputation(updated.tutorId);
    return updated;
  }

  async hideReview(reviewId: string) {
    const review = await this.reviewsRepo.findReviewById(reviewId);
    if (!review) throw new NotFoundException('Review not found');
    const updated = await this.reviewsRepo.updateReview(reviewId, { reviewStatus: 'HIDDEN' });
    await this.reputationService.recalculateReputation(updated.tutorId);
    return updated;
  }

  async listAdminReports() {
    return { reports: await this.reviewsRepo.listReports() };
  }

  async resolveReport(moderatorUserId: string, reportId: string, dto: AdminResolveReviewActionDto) {
    const report = await this.reviewsRepo.findReportById(reportId);
    if (!report) throw new NotFoundException('Review report not found');
    return this.reviewsRepo.updateReport(reportId, {
      reportStatus: 'RESOLVED',
      reviewedBy: moderatorUserId,
      reviewedAt: new Date(),
      resolutionNotes: dto.resolutionNotes ?? 'Resolved by moderator',
    });
  }

  async listAdminDisputes() {
    return { disputes: await this.reviewsRepo.listDisputes() };
  }

  async resolveDispute(
    moderatorUserId: string,
    disputeId: string,
    dto: AdminResolveReviewActionDto,
  ) {
    const dispute = await this.reviewsRepo.findDisputeById(disputeId);
    if (!dispute) throw new NotFoundException('Review dispute not found');
    const outcome = dto.disputeOutcome ?? 'REJECTED';
    const updated = await this.reviewsRepo.updateDispute(disputeId, {
      disputeStatus: outcome,
      reviewedBy: moderatorUserId,
      reviewedAt: new Date(),
      resolutionNotes: dto.resolutionNotes ?? `Dispute ${outcome.toLowerCase()}`,
    });

    if (outcome === 'UPHELD') {
      await this.reviewsRepo.updateReview(dispute.reviewId, { reviewStatus: 'HIDDEN' });
      await this.reputationService.recalculateReputation(dispute.tutorId);
    }
    return updated;
  }

  async getAdminTutorQualitySummary(tutorId: string) {
    const tutor = await this.tutorsRepo.findProfileById(tutorId);
    if (!tutor) throw new NotFoundException('Tutor not found');
    const [reputation, allReviews, reports, disputes] = await Promise.all([
      this.reputationService.getReputationSummary(tutorId),
      this.reviewsRepo.listReviewsByTutor(tutorId),
      this.reviewsRepo.listReports(),
      this.reviewsRepo.listDisputes(),
    ]);
    const tutorReviewIds = new Set(allReviews.map((r) => r.id));
    return {
      tutorId,
      verificationStatus: tutor.verificationStatus,
      reputation,
      reportedReviewCount: reports.filter((rep) => tutorReviewIds.has(rep.reviewId)).length,
      disputeCount: disputes.filter((d) => d.tutorId === tutorId).length,
    };
  }

  // --- Helpers ---

  private async submitReviewInternal(
    studentId: string,
    submittedByUserId: string,
    dto: SubmitTutorReviewDto,
  ) {
    const entitlement = await this.reviewsRepo.findEntitlementById(dto.entitlementId);
    if (!entitlement) {
      throw new NotFoundException('Review entitlement not found');
    }
    if (entitlement.studentId !== studentId) {
      throw new ForbiddenException('Entitlement does not belong to this student');
    }
    if (entitlement.eligibilityStatus !== 'ELIGIBLE') {
      throw new BadRequestException('Review entitlement has already been consumed or revoked');
    }
    if (entitlement.expiresAt.getTime() < Date.now()) {
      throw new BadRequestException('Review submission window has expired');
    }

    const tutor = await this.tutorsRepo.findProfileById(entitlement.tutorId);
    if (!tutor) throw new NotFoundException('Tutor not found');
    if (tutor.userId === submittedByUserId) {
      throw new ForbiddenException('Tutors cannot review themselves');
    }

    await this.reviewsRepo.consumeEntitlement(entitlement.id);

    return this.reviewsRepo.createReview(
      {
        tutorId: entitlement.tutorId,
        entitlementId: entitlement.id,
        studentId,
        submittedByUserId,
        overallRating: dto.overallRating,
        reviewTitle: dto.reviewTitle ?? null,
        reviewText: dto.reviewText ?? null,
        reviewLanguage: dto.reviewLanguage ?? 'en',
        anonymousPublicDisplay: dto.anonymousPublicDisplay ?? false,
        reviewStatus: 'PENDING_MODERATION',
        submittedAt: new Date(),
        publishedAt: null,
      },
      dto.dimensions ?? [],
    );
  }

  private sanitizeReviewForPublic(review: TutorReviewRecord) {
    return {
      id: review.id,
      tutorId: review.tutorId,
      overallRating: review.overallRating,
      reviewTitle: review.reviewTitle,
      reviewText: review.reviewText,
      reviewLanguage: review.reviewLanguage,
      anonymousPublicDisplay: review.anonymousPublicDisplay,
      publishedAt: review.publishedAt,
      dimensions: review.dimensions,
      response: review.response,
      // Never expose private studentId or submittedByUserId publicly
    };
  }

  private async requireTutorByUser(userId: string) {
    const tutor = await this.tutorsRepo.findProfileByUserId(userId);
    if (!tutor) throw new NotFoundException('Tutor profile not found');
    return tutor;
  }

  private async requireActiveParent(parentUserId: string, studentId: string) {
    const rel = await this.parentsRepo.findActiveOrPendingRelationship(studentId, parentUserId);
    if (!rel || rel.accessStatus !== 'ACTIVE') {
      throw new ForbiddenException('Active verified guardian relationship required');
    }
  }
}
