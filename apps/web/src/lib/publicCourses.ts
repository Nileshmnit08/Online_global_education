// The public catalogue: responses are checked before they are rendered, so a wrong answer shows an
// error with a retry instead of a blank or endlessly loading page.
import { ApiError } from './api';
import type { Catalogue, CatalogueCourse, CourseContent } from './discovery';

const invalid = () => new ApiError('The server sent an unexpected response. Please try again.', 200, 'INVALID_RESPONSE');

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

export function isCourse(value: unknown): value is CatalogueCourse {
  return isRecord(value) && typeof value.id === 'string' && typeof value.courseName === 'string' && typeof value.difficultyLevel === 'string';
}

export function asCatalogue(value: unknown): Catalogue {
  if (!isRecord(value) || !Array.isArray(value.items) || typeof value.total !== 'number' || !value.items.every(isCourse)) throw invalid();
  return value as unknown as Catalogue;
}

export function asCourse(value: unknown): CatalogueCourse {
  if (!isCourse(value)) throw invalid();
  return value;
}

export function asContent(value: unknown): CourseContent {
  if (!isRecord(value) || !Array.isArray(value.modules) || !value.modules.every((m) => isRecord(m) && Array.isArray(m.lessons))) throw invalid();
  return value as unknown as CourseContent;
}
