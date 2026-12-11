import { Inject, Injectable } from '@nestjs/common';
import {
  ITutorReviewsRepository,
  TUTOR_REVIEWS_REPOSITORY,
  TutorReputationSnapshotRecord,
} from './tutor-reviews.interfaces';

@Injectable()
export class TutorReputationService {
  constructor(
    @Inject(TUTOR_REVIEWS_REPOSITORY) private readonly repo: ITutorReviewsRepository,
  ) {}

  async recalculateReputation(tutorId: string): Promise<TutorReputationSnapshotRecord> {
    const published = await this.repo.listReviewsByTutor(tutorId, 'PUBLISHED');
    const total = published.length;
    const distribution: Record<string, number> = { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0 };
    const dimTotals = new Map<string, { sum: number; count: number }>();

    let ratingSum = 0;
    for (const review of published) {
      ratingSum += review.overallRating;
      const key = String(review.overallRating);
      distribution[key] = (distribution[key] ?? 0) + 1;

      for (const dim of review.dimensions) {
        const prev = dimTotals.get(dim.dimensionCode) ?? { sum: 0, count: 0 };
        dimTotals.set(dim.dimensionCode, {
          sum: prev.sum + dim.ratingValue,
          count: prev.count + 1,
        });
      }
    }

    const averageRating = total > 0 ? Math.round((ratingSum / total) * 100) / 100 : null;
    const dimensionSummary: Record<string, { average: number; count: number }> = {};
    for (const [code, agg] of dimTotals.entries()) {
      dimensionSummary[code] = {
        average: Math.round((agg.sum / agg.count) * 100) / 100,
        count: agg.count,
      };
    }

    return this.repo.upsertReputationSnapshot(tutorId, {
      averageRating,
      totalPublishedReviews: total,
      ratingDistribution: distribution,
      dimensionSummary,
      calculatedAt: new Date(),
    });
  }

  async getReputationSummary(tutorId: string): Promise<TutorReputationSnapshotRecord> {
    const existing = await this.repo.getReputationSnapshot(tutorId);
    if (existing) return existing;
    return this.recalculateReputation(tutorId);
  }
}
