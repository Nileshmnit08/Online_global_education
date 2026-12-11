import { Module } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { LearningDeliveryModule } from '../learning-delivery/learning-delivery.module';
import { LearningAnalyticsController } from './learning-analytics.controller';
import { PrismaLearningAnalyticsRepository } from './learning-analytics.repository';
import {
  LEARNING_ANALYTICS_REPOSITORY,
  LearningAnalyticsService,
} from './learning-analytics.service';
import { RecommendationService } from './services/recommendation.service';

@Module({
  imports: [LearningDeliveryModule],
  controllers: [LearningAnalyticsController],
  providers: [
    PrismaService,
    RecommendationService,
    {
      provide: LEARNING_ANALYTICS_REPOSITORY,
      useClass: PrismaLearningAnalyticsRepository,
    },
    LearningAnalyticsService,
  ],
  exports: [LearningAnalyticsService, LEARNING_ANALYTICS_REPOSITORY],
})
export class LearningAnalyticsModule {}
