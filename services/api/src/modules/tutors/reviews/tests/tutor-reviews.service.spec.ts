import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { InMemoryParentsRepository } from '../../../parents/tests/in-memory-parents.repository';
import { InMemoryTutorsRepository } from '../../tests/in-memory-tutors.repository';
import { TutorReputationService } from '../tutor-reputation.service';
import { TutorReviewsService } from '../tutor-reviews.service';
import { InMemoryTutorReviewsRepository } from './in-memory-tutor-reviews.repository';

describe('EDU-030: TutorReviewsService & TutorReputationService Unit Tests', () => {
  let reviewsService: TutorReviewsService;
  let reputationService: TutorReputationService;
  const tutorUser = '11111111-1111-1111-1111-111111111111';
  const studentA = '22222222-2222-2222-2222-222222222222';
  const studentB = '33333333-3333-3333-3333-333333333333';
  const parentUser = '44444444-4444-4444-4444-444444444444';
  const adminUser = '55555555-5555-5555-5555-555555555555';
  let tutorId: string;

  beforeEach(async () => {
    const reviewsRepo = new InMemoryTutorReviewsRepository();
    const tutorsRepo = new InMemoryTutorsRepository();
    const parentsRepo = new InMemoryParentsRepository();
    reputationService = new TutorReputationService(reviewsRepo);
    reviewsService = new TutorReviewsService(reviewsRepo, tutorsRepo, parentsRepo, reputationService);

    const profile = await tutorsRepo.upsertProfile(tutorUser, {
      verificationStatus: 'APPROVED',
      professionalDisplayName: 'Dr. Meera',
    });
    tutorId = profile.id;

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

  it('enforces single-use entitlements, blocks self-review, calculates average rating, and excludes hidden reviews', async () => {
    // Tutor cannot be granted self-review entitlement
    await expect(
      reviewsService.issueCompletedSessionEntitlement({
        tutorId,
        studentId: tutorUser,
        completedSessionId: '66666666-6666-6666-8666-666666666666',
        eligibleReviewerUserId: tutorUser,
        reviewSource: 'ONE_TO_ONE_LESSON',
      }),
    ).rejects.toThrow(ForbiddenException);

    // Zero-review tutor summary
    const zeroSum = await reviewsService.getPublicRatingSummary(tutorId);
    expect(zeroSum.totalPublishedReviews).toBe(0);
    expect(zeroSum.averageRating).toBeNull();

    const ent1 = await reviewsService.issueCompletedSessionEntitlement({
      tutorId,
      studentId: studentA,
      completedSessionId: '77777777-7777-7777-8777-777777777777',
      eligibleReviewerUserId: studentA,
      reviewSource: 'ONE_TO_ONE_LESSON',
    });
    const ent2 = await reviewsService.issueCompletedSessionEntitlement({
      tutorId,
      studentId: studentA,
      completedSessionId: '88888888-8888-8888-8888-888888888888',
      eligibleReviewerUserId: parentUser,
      reviewSource: 'GROUP_LESSON',
    });

    // Student B cannot consume Student A's entitlement
    await expect(
      reviewsService.submitStudentReview(studentB, {
        entitlementId: ent1.id,
        overallRating: 5,
      }),
    ).rejects.toThrow(ForbiddenException);

    const rev1 = await reviewsService.submitStudentReview(studentA, {
      entitlementId: ent1.id,
      overallRating: 5,
      reviewText: 'Very clear explanation',
      anonymousPublicDisplay: true,
      dimensions: [{ dimensionCode: 'TEACHING_QUALITY', ratingValue: 5 }],
    });

    // Duplicate consumption rejected
    await expect(
      reviewsService.submitStudentReview(studentA, {
        entitlementId: ent1.id,
        overallRating: 4,
      }),
    ).rejects.toThrow(BadRequestException);

    // Parent submits authorised review
    const rev2 = await reviewsService.submitParentReview(parentUser, studentA, {
      entitlementId: ent2.id,
      overallRating: 4,
      reviewText: 'Punctual and helpful',
    });

    // Before publication, rating summary still 0
    expect((await reviewsService.getPublicRatingSummary(tutorId)).totalPublishedReviews).toBe(0);

    // Publish both -> avg = 4.5
    await reviewsService.publishReview(rev1.id);
    await reviewsService.publishReview(rev2.id);
    const sum = await reviewsService.getPublicRatingSummary(tutorId);
    expect(sum.totalPublishedReviews).toBe(2);
    expect(sum.averageRating).toBe(4.5);

    // Public reviews strip private studentId
    const pubReviews = await reviewsService.getPublicTutorReviews(tutorId);
    expect(pubReviews.reviews).toHaveLength(2);
    expect((pubReviews.reviews[0] as { studentId?: string }).studentId).toBeUndefined();

    // Dispute upheld -> hides rev2 and recalculates avg = 5
    const dispute = await reviewsService.disputeReview(tutorUser, rev2.id, {
      disputeReason: 'Session was rescheduled',
    });
    await reviewsService.resolveDispute(adminUser, dispute.id, {
      disputeOutcome: 'UPHELD',
      resolutionNotes: 'Hidden after dispute verification',
    });

    const afterDispute = await reviewsService.getPublicRatingSummary(tutorId);
    expect(afterDispute.totalPublishedReviews).toBe(1);
    expect(afterDispute.averageRating).toBe(5);
  });
});
