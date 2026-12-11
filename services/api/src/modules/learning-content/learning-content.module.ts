import { Module } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { LearningContentController } from './learning-content.controller';
import { PrismaLearningContentRepository } from './learning-content.repository';
import { LEARNING_CONTENT_REPOSITORY, LearningContentService } from './learning-content.service';
import { PrivateObjectStorageAdapter } from './storage/private-object-storage.adapter';

@Module({
  controllers: [LearningContentController],
  providers: [
    PrismaService,
    PrivateObjectStorageAdapter,
    {
      provide: LEARNING_CONTENT_REPOSITORY,
      useClass: PrismaLearningContentRepository,
    },
    LearningContentService,
  ],
  exports: [LearningContentService, LEARNING_CONTENT_REPOSITORY, PrivateObjectStorageAdapter],
})
export class LearningContentModule {}
