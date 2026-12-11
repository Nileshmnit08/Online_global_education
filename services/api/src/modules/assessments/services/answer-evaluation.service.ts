import { Injectable } from '@nestjs/common';
import { QuestionType } from '../interfaces/assessments.interfaces';

const OBJECTIVE_TYPES = new Set<QuestionType>([
  'MCQ_SINGLE',
  'MCQ_MULTIPLE',
  'TRUE_FALSE',
  'NUMERICAL',
  'FILL_BLANK',
  'MATCH_FOLLOWING',
  'ORDERING',
]);

@Injectable()
export class AnswerEvaluationService {
  isObjective(questionType: QuestionType): boolean {
    return OBJECTIVE_TYPES.has(questionType);
  }

  evaluateObjectiveAnswer(input: {
    questionType: QuestionType;
    questionData: Record<string, unknown>;
    answerData: Record<string, unknown>;
    marks: number;
    negativeMarks: number;
  }): {
    isCorrect: boolean | null;
    awardedMarks: number | null;
    evaluationStatus: 'AUTO_EVALUATED' | 'PENDING';
  } {
    if (!this.isObjective(input.questionType)) {
      return { isCorrect: null, awardedMarks: null, evaluationStatus: 'PENDING' };
    }

    const answered = this.hasAnswerPayload(input.answerData);
    if (!answered) {
      return { isCorrect: false, awardedMarks: 0, evaluationStatus: 'AUTO_EVALUATED' };
    }

    let isCorrect = false;
    switch (input.questionType) {
      case 'MCQ_SINGLE': {
        isCorrect =
          Number(input.answerData.selectedOptionSequence) ===
          Number(input.questionData.correctOptionSequence);
        break;
      }
      case 'MCQ_MULTIPLE': {
        const expected = Array.isArray(input.questionData.correctOptionSequences)
          ? [...input.questionData.correctOptionSequences].map(Number).sort((a, b) => a - b)
          : [];
        const actual = Array.isArray(input.answerData.selectedOptionSequences)
          ? [...input.answerData.selectedOptionSequences].map(Number).sort((a, b) => a - b)
          : [];
        isCorrect =
          expected.length > 0 &&
          expected.length === actual.length &&
          expected.every((val, idx) => val === actual[idx]);
        break;
      }
      case 'TRUE_FALSE': {
        isCorrect = input.answerData.selectedAnswer === input.questionData.correctAnswer;
        break;
      }
      case 'NUMERICAL': {
        const expected = Number(input.questionData.correctValue);
        const tolerance = Number(input.questionData.tolerance ?? 0);
        const actual = Number(input.answerData.numericValue);
        isCorrect = !Number.isNaN(actual) && Math.abs(actual - expected) <= tolerance;
        break;
      }
      case 'FILL_BLANK': {
        const accepted = Array.isArray(input.questionData.acceptedAnswers)
          ? input.questionData.acceptedAnswers.map((a) => String(a).trim().toLowerCase())
          : [];
        const actual = String(input.answerData.textAnswer ?? '').trim().toLowerCase();
        isCorrect = accepted.includes(actual);
        break;
      }
      case 'MATCH_FOLLOWING': {
        const expectedPairs = Array.isArray(input.questionData.pairs)
          ? (input.questionData.pairs as Array<{ left: string; right: string }>)
          : [];
        const actualPairs = Array.isArray(input.answerData.pairs)
          ? (input.answerData.pairs as Array<{ left: string; right: string }>)
          : [];
        isCorrect =
          expectedPairs.length > 0 &&
          expectedPairs.length === actualPairs.length &&
          expectedPairs.every((ep) =>
            actualPairs.some((ap) => ap.left === ep.left && ap.right === ep.right),
          );
        break;
      }
      case 'ORDERING': {
        const expectedOrder = Array.isArray(input.questionData.correctOrder)
          ? input.questionData.correctOrder.map(String)
          : [];
        const actualOrder = Array.isArray(input.answerData.orderedItems)
          ? input.answerData.orderedItems.map(String)
          : [];
        isCorrect =
          expectedOrder.length > 0 &&
          expectedOrder.length === actualOrder.length &&
          expectedOrder.every((v, idx) => v === actualOrder[idx]);
        break;
      }
    }

    const awardedMarks = isCorrect ? input.marks : -Math.abs(input.negativeMarks);
    return {
      isCorrect,
      awardedMarks,
      evaluationStatus: 'AUTO_EVALUATED',
    };
  }

  private hasAnswerPayload(answerData: Record<string, unknown>): boolean {
    return Object.entries(answerData).some(
      ([k, v]) => k !== 'markedForReview' && v !== undefined && v !== null && v !== '',
    );
  }
}
