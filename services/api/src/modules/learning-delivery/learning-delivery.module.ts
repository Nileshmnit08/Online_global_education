import { Module } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { LearningContentModule } from '../learning-content/learning-content.module';
import { DefaultVideoProviderAdapter } from './adapters/default-video-provider.adapter';
import { LearningDeliveryController } from './learning-delivery.controller';
import { PrismaLearningDeliveryRepository } from './learning-delivery.repository';
import {
  LEARNING_DELIVERY_REPOSITORY,
  LearningDeliveryService,
} from './learning-delivery.service';

@Module({
  imports: [LearningContentModule],
  controllers: [LearningDeliveryController],
  providers: [
    PrismaService,
    DefaultVideoProviderAdapter,
    {
      provide: LEARNING_DELIVERY_REPOSITORY,
      useClass: PrismaLearningDeliveryRepository,
    },
    LearningDeliveryService,
  ],
  exports: [LearningDeliveryService, LEARNING_DELIVERY_REPOSITORY],
})
export class LearningDeliveryModule {}
