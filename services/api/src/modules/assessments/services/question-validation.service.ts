import { createHash } from 'node:crypto';
import { BadRequestException, Injectable } from '@nestjs/common';
import { QuestionType } from '../interfaces/assessments.interfaces';

@Injectable()
export class QuestionValidationService {
  validateQuestionSchema(
    questionType: QuestionType,
    questionData: Record<string, unknown>,
    options?: Array<{ optionText: string; sequenceNumber: number }>,
  ): void {
    switch (questionType) {
      case 'MCQ_SINGLE': {
        if (!options || options.length < 2) {
          throw new BadRequestException('MCQ_SINGLE requires at least 2 options.');
        }
        if (typeof questionData.correctOptionSequence !== 'number') {
          throw new BadRequestException('MCQ_SINGLE requires numeric questionData.correctOptionSequence.');
        }
        break;
      }
      case 'MCQ_MULTIPLE': {
        if (!options || options.length < 2) {
          throw new BadRequestException('MCQ_MULTIPLE requires at least 2 options.');
        }
        if (
          !Array.isArray(questionData.correctOptionSequences) ||
          questionData.correctOptionSequences.length === 0
        ) {
          throw new BadRequestException(
            'MCQ_MULTIPLE requires non-empty array questionData.correctOptionSequences.',
          );
        }
        break;
      }
      case 'TRUE_FALSE': {
        if (typeof questionData.correctAnswer !== 'boolean') {
          throw new BadRequestException('TRUE_FALSE requires boolean questionData.correctAnswer.');
        }
        break;
      }
      case 'NUMERICAL': {
        if (typeof questionData.correctValue !== 'number') {
          throw new BadRequestException('NUMERICAL requires numeric questionData.correctValue.');
        }
        break;
      }
      case 'FILL_BLANK': {
        if (!Array.isArray(questionData.acceptedAnswers) || questionData.acceptedAnswers.length === 0) {
          throw new BadRequestException('FILL_BLANK requires non-empty questionData.acceptedAnswers.');
        }
        break;
      }
      case 'MATCH_FOLLOWING': {
        if (!Array.isArray(questionData.pairs) || questionData.pairs.length < 2) {
          throw new BadRequestException('MATCH_FOLLOWING requires at least 2 pairs.');
        }
        break;
      }
      case 'ORDERING': {
        if (!Array.isArray(questionData.correctOrder) || questionData.correctOrder.length < 2) {
          throw new BadRequestException('ORDERING requires at least 2 items in correctOrder.');
        }
        break;
      }
      default:
        break;
    }
  }

  stripAnswerKeysForStudent(
    questionType: QuestionType,
    questionData: Record<string, unknown>,
    seed = '',
  ): Record<string, unknown> {
    // Authored order can be the answer. This order depends only on the seed and the item's own text,
    // so it carries no information about the key and stays the same when the student reloads.
    const mixed = (items: string[]) =>
      items
        .map((item) => [createHash('sha256').update(`${seed}\n${item}`).digest('hex'), item])
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([, item]) => item);
    const {
      correctOptionSequence: _c1,
      correctOptionSequences: _c2,
      correctAnswer: _c3,
      correctValue: _c4,
      tolerance: _c5,
      acceptedAnswers: _c6,
      correctOrder: _c7,
      pairs,
      rubric: _c8,
      ...safe
    } = questionData;

    if (questionType === 'MATCH_FOLLOWING' && Array.isArray(pairs)) {
      return {
        ...safe,
        leftItems: pairs.map((p: { left?: string }) => p.left ?? ''),
        rightItems: mixed(pairs.map((p: { right?: string }) => p.right ?? '')),
      };
    }

    if (questionType === 'ORDERING' && Array.isArray(safe.items)) {
      return { ...safe, items: mixed(safe.items.map(String)) };
    }

    return safe;
  }
}
