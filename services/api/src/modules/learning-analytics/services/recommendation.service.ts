import { Injectable } from '@nestjs/common';
import { StudentAnalyticsSourceData } from '../interfaces/learning-analytics.interfaces';

@Injectable()
export class RecommendationService {
  generateRulesBasedRecommendations(source: StudentAnalyticsSourceData) {
    const items: Array<{
      recommendationType: string;
      sourceModule: string;
      sourceRecordId?: string | null;
      title: string;
      description: string;
      reason: string;
      priority: 'HIGH' | 'MEDIUM' | 'LOW';
      expiresAt: Date;
    }> = [];

    const expiresAt = new Date(Date.now() + 7 * 24 * 3600 * 1000);

    // Rule 1: Incomplete Lessons
    if (source.totalRequiredLessons > source.completedRequiredLessons) {
      const remaining = source.totalRequiredLessons - source.completedRequiredLessons;
      items.push({
        recommendationType: 'INCOMPLETE_LESSONS',
        sourceModule: 'learning-delivery',
        title: 'Continue Your Enrolled Course',
        description: `You have ${remaining} required lesson(s) remaining across your enrolled courses.`,
        reason: `Triggered because ${source.completedRequiredLessons} of ${source.totalRequiredLessons} required lessons are completed.`,
        priority: 'MEDIUM',
        expiresAt,
      });
    }

    // Rule 2 & 3: Low Topic Performance
    const weakTopics = source.topicAssessments.filter((t) => t.scorePercentage < 60);
    for (const topic of weakTopics.slice(0, 3)) {
      items.push({
        recommendationType: 'LOW_TOPIC_PERFORMANCE',
        sourceModule: 'assessments',
        sourceRecordId: topic.topicId,
        title: 'Revise Topic & Practice Quiz',
        description: `Topic score is ${topic.scorePercentage}%. Review lesson notes and attempt practice questions.`,
        reason: `Triggered because topic assessment average (${topic.scorePercentage}%) is below the 60% mastery threshold.`,
        priority: 'HIGH',
        expiresAt,
      });
    }

    // Rule 4: Pending Assignments
    const pendingAssignments = source.assignments.filter(
      (a) => a.status === 'PUBLISHED' && !a.isSubmitted,
    );
    for (const pending of pendingAssignments.slice(0, 3)) {
      items.push({
        recommendationType: 'PENDING_ASSIGNMENT',
        sourceModule: 'assignments',
        sourceRecordId: pending.assignmentId,
        title: 'Complete Pending Assignment',
        description: `Submit your assignment before ${pending.dueAt.toISOString().slice(0, 10)}.`,
        reason: `Triggered because assignment ${pending.assignmentId.slice(0, 8)} is published and not yet submitted.`,
        priority: 'HIGH',
        expiresAt,
      });
    }

    // Rule 5: Learning Inactivity (>= 5 days since last validated activity)
    if (
      source.lastActivityAt &&
      Date.now() - source.lastActivityAt.getTime() > 5 * 24 * 3600 * 1000
    ) {
      items.push({
        recommendationType: 'LEARNING_INACTIVITY',
        sourceModule: 'learning-delivery',
        title: 'Resume Your Study Streak',
        description: 'Spend 15 minutes reviewing a lesson or solving a short quiz today.',
        reason: `Triggered because no validated learning activity was recorded since ${source.lastActivityAt.toISOString().slice(0, 10)}.`,
        priority: 'LOW',
        expiresAt,
      });
    }

    return items;
  }
}
