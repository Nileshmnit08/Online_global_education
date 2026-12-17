import { describe, expect, it } from 'vitest';
import { NAV } from '../src/lib/nav';
import { detailPath, isUnavailable, listPath, summaryPath, toggleChild, totalsFor, type ParentClassChild } from '../src/lib/parentClasses';

const child = (studentId: string, n: number | null): ParentClassChild => ({
  studentId, studentName: studentId, shared: n !== null, next: null,
  counts: n === null ? null : { today: n, upcoming: n + 1, completed: n + 2, cancelled: n + 3, total: n + 6 },
});

describe('parent classes', () => {
  const children = [child('a', 1), child('b', 2), child('c', null)];

  it('adds up every shared child, or only the chosen ones', () => {
    expect(totalsFor(children, [])).toEqual({ today: 3, upcoming: 5, completed: 7, cancelled: 9, total: 15 });
    expect(totalsFor(children, ['b'])).toEqual({ today: 2, upcoming: 3, completed: 4, cancelled: 5, total: 8 });
    expect(totalsFor(children, ['a', 'b'])).toEqual(totalsFor(children, []));
  });

  it('chooses several children and lets them go again', () => {
    expect(toggleChild(toggleChild([], 'a'), 'b')).toEqual(['a', 'b']);
    expect(toggleChild(['a', 'b'], 'a')).toEqual(['b']);
  });

  it('builds the requests: all history has no tab, all children no IDs', () => {
    expect(listPath({ tab: 'all', childIds: [], timezone: 'Asia/Kolkata', page: 1 })).toBe('/parents/me/children/classes?timezone=Asia%2FKolkata&page=1&limit=10');
    expect(listPath({ tab: 'today', childIds: ['a', 'b'], timezone: 'UTC', page: 2 })).toBe('/parents/me/children/classes?timezone=UTC&page=2&limit=10&tab=today&studentId=a%2Cb');
    expect(summaryPath('Asia/Kolkata')).toBe('/parents/me/children/classes/summary?timezone=Asia%2FKolkata');
    expect(detailPath({ studentId: 's', id: 'c' })).toBe('/parents/me/children/s/classes/c');
  });

  it('tells "unavailable" apart from other failures', () => {
    expect(isUnavailable({ status: 503 })).toBe(true);
    expect(isUnavailable({ status: 500 })).toBe(false);
    expect(isUnavailable(null)).toBe(false);
  });

  it('no longer marks live classes as coming soon for any portal', () => {
    const preview = (portal: keyof typeof NAV) => NAV[portal].find((e) => e.slug === 'live-classes')!.preview ?? false;
    expect([preview('parent'), preview('student'), preview('tutor'), preview('admin')]).toEqual([false, false, false, false]);
  });
});
