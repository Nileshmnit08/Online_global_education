import { Module } from '@nestjs/common';
import { LearningContentModule } from '../learning-content/learning-content.module';
import { AssessmentsController } from './assessments.controller';
import { PrismaAssessmentsRepository } from './assessments.repository';
import { ASSESSMENTS_REPOSITORY, AssessmentsService } from './assessments.service';
import { AnswerEvaluationService } from './services/answer-evaluation.service';
import { QuestionValidationService } from './services/question-validation.service';

@Module({
  imports: [LearningContentModule],
  controllers: [AssessmentsController],
  providers: [
    QuestionValidationService,
    AnswerEvaluationService,
    {
      provide: ASSESSMENTS_REPOSITORY,
      useClass: PrismaAssessmentsRepository,
    },
    AssessmentsService,
  ],
  exports: [AssessmentsService, ASSESSMENTS_REPOSITORY],
})
export class AssessmentsModule {}
