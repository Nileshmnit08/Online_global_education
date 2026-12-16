import { describe, expect, it } from 'vitest';
import { PROGRESS_PAGE_SIZE, progressPath, progressRow, TUTOR_PROGRESS } from '@/lib/tutor';

// EDU-PERF-007: /tutor/progress is one page of the API's list. These pin the request and the wording of a row.
describe('progress page helpers', () => {
  it('asks for one page of 25 by default, with a fixed parameter order (one cache entry per page)', () => {
    expect(PROGRESS_PAGE_SIZE).toBe(25);
    expect(progressPath(1)).toBe(`${TUTOR_PROGRESS}?page=1&pageSize=25`);
    expect(progressPath(3, 10)).toBe(`${TUTOR_PROGRESS}?page=3&pageSize=10`);
    expect(progressPath(2)).toBe(progressPath(2));
  });

  it('words a row as the page always has: first 8 characters of the id, the category, the score and the completion', () => {
    expect(progressRow({ studentId: '0a1b2c3d-1111-4222-8333-444455556666', overallCategory: 'GOOD', overallPerformanceScore: 69.86, courseCompletionPercentage: 75 }))
      .toEqual(['0a1b2c3d', 'GOOD', 69.86, '75%']);
  });

  it('shows a student with nothing recorded as "Not enough data" and dashes, never as zero', () => {
    expect(progressRow({ studentId: 'abcdef12-0000-4000-8000-000000000000', overallCategory: null, overallPerformanceScore: null, courseCompletionPercentage: null }))
      .toEqual(['abcdef12', 'Not enough data', '—', '—']);
  });

  it('keeps a real zero: 0% completion and a 0 score are values, not gaps', () => {
    expect(progressRow({ studentId: 'abcdef12-0000-4000-8000-000000000000', overallCategory: 'AT_RISK', overallPerformanceScore: 0, courseCompletionPercentage: 0 }))
      .toEqual(['abcdef12', 'AT_RISK', 0, '0%']);
  });
});
