import { describe, expect, it } from 'vitest';
import { averageProgress, listOf, serviceActions, serviceState, toMinor } from '../src/lib/teaching';

describe('teaching services', () => {
  it('treats a response of the wrong shape as a failure, not as an empty list', () => {
    expect(listOf({ services: [] }, 'services')).toEqual([]);
    for (const bad of [null, {}, { items: [] }, { services: null }, []]) expect(() => listOf(bad, 'services')).toThrow('unexpected');
  });

  it('names each state from publication and service status', () => {
    const state = (publicationStatus: string, serviceStatus: string) => serviceState({ publicationStatus, serviceStatus });
    expect(state('APPROVED', 'ACTIVE')).toBe('Live');
    expect(state('APPROVED', 'INACTIVE')).toBe('Deactivated');
    expect(state('PENDING_APPROVAL', 'DRAFT')).toBe('Waiting for approval');
    expect(state('SUSPENDED', 'INACTIVE')).toBe('Suspended');
    expect(state('REJECTED', 'DRAFT')).toBe('Rejected');
  });

  it('never offers activation or editing where the service is suspended or live', () => {
    const suspended = serviceActions({ publicationStatus: 'SUSPENDED', serviceStatus: 'INACTIVE' });
    expect(Object.values(suspended).every((v) => !v)).toBe(true);
    const live = serviceActions({ publicationStatus: 'APPROVED', serviceStatus: 'ACTIVE' });
    expect(live).toEqual(expect.objectContaining({ edit: false, archive: false, submit: false, activate: false, deactivate: true }));
  });

  it('converts a price to minor units without rounding surprises', () => {
    expect(toMinor('500')).toBe(50000);
    expect(toMinor('499.50')).toBe(49950);
    expect(toMinor('0.29')).toBe(29);
    for (const bad of ['', '0', '-5', '12.345', 'abc', '1e3']) expect(toMinor(bad)).toBeNull();
  });

  it('averages progress only over students who have lessons to complete', () => {
    const rows = [{ courseId: 'a', completedLessons: 1, totalLessons: 4 }, { courseId: 'a', completedLessons: 3, totalLessons: 4 }, { courseId: 'b', completedLessons: 0, totalLessons: 0 }];
    expect(averageProgress(rows)).toBe(50);
    expect(averageProgress(rows, 'b')).toBeNull();
    expect(averageProgress([])).toBeNull();
  });
});
