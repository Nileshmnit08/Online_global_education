import { describe, expect, it } from 'vitest';
import { resumeAt } from '../src/lib/course';

describe('resuming a video', () => {
  it('returns to the saved position', () => {
    expect(resumeAt(42, 600)).toBe(42);
    expect(resumeAt(42, Number.POSITIVE_INFINITY)).toBe(42);
  });

  it('starts from the beginning when nothing useful was saved', () => {
    expect(resumeAt(undefined, 600)).toBe(0);
    expect(resumeAt(0, 600)).toBe(0);
    expect(resumeAt(598, 600)).toBe(0); // it had all but finished
  });
});
