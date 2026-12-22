import { Module } from '@nestjs/common';
import { LearningContentController } from './learning-content.controller';
import { PrismaLearningContentRepository } from './learning-content.repository';
import { LEARNING_CONTENT_REPOSITORY, LearningContentService } from './learning-content.service';
import { PrivateObjectStorageAdapter } from './storage/private-object-storage.adapter';
import { SupabaseObjectStorage } from './storage/supabase-object-storage';

@Module({
  controllers: [LearningContentController],
  providers: [
    PrivateObjectStorageAdapter,
    SupabaseObjectStorage,
    {
      provide: LEARNING_CONTENT_REPOSITORY,
      useClass: PrismaLearningContentRepository,
    },
    LearningContentService,
  ],
  exports: [LearningContentService, LEARNING_CONTENT_REPOSITORY, PrivateObjectStorageAdapter, SupabaseObjectStorage],
})
export class LearningContentModule {}
