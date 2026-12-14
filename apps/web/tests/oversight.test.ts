import { describe, expect, it } from 'vitest';
import { percent, query, stateLabel } from '@/lib/oversight';

describe('admin academic helpers', () => {
  it('leaves empty filters out of the request', () => {
    expect(query('/a', { search: '', status: 'ACTIVE', page: 2 })).toBe('/a?status=ACTIVE&page=2');
    expect(query('/a', { search: '' })).toBe('/a');
  });

  it('shows a dash, not zero, when there is nothing to measure', () => {
    expect(percent(null)).toBe('—');
    expect(percent(0)).toBe('0%');
  });

  it('keeps evaluated apart from released', () => {
    expect(stateLabel('EVALUATED_NOT_RELEASED')).toBe('Evaluated, not released');
    expect(stateLabel('RELEASED')).toBe('Released');
  });
});
