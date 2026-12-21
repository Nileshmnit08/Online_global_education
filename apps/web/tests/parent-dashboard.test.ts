import { describe, expect, it } from 'vitest';
import { attendanceShares, can, canSeeMarks, greetingName, linkState, monthGrid, parentOfLine, pct, tutorsFor } from '@/lib/parentDashboard';

// EDU-PAR-002: the parent dashboard's rules, apart from the page.
const kid = (accessStatus: string, grantedPermissions: string[] = []) => ({ studentId: 's', studentName: 'A', accessStatus, enrolmentCount: 0, grantedPermissions });

describe('linkState', () => {
  it('is active as soon as one link is active', () => expect(linkState([kid('REVOKED'), kid('ACTIVE')])).toBe('active'));
  it('names no link, a pending link and an ended one apart', () => {
    expect(linkState([])).toBe('none');
    expect(linkState([kid('PENDING_VERIFICATION')])).toBe('pending');
    expect(linkState([kid('PENDING_CONSENT'), kid('REVOKED')])).toBe('pending');
    expect(linkState([kid('INVITED')])).toBe('pending');
    expect(linkState([kid('REVOKED'), kid('SUSPENDED')])).toBe('ended');
  });
});

describe('permissions', () => {
  it('never infers fees from academic access', () => expect(can(kid('ACTIVE', ['VIEW_PROGRESS', 'VIEW_RESULTS']), 'VIEW_FEES')).toBe(false));
  it('needs both results and assignments for marks, as the API does', () => {
    expect(canSeeMarks(kid('ACTIVE', ['VIEW_RESULTS']))).toBe(false);
    expect(canSeeMarks(kid('ACTIVE', ['VIEW_RESULTS', 'VIEW_ASSIGNMENTS']))).toBe(true);
  });
  it('treats a link without a permission list as sharing nothing', () => expect(can({ studentId: 's', studentName: 'A', accessStatus: 'ACTIVE', enrolmentCount: 0 }, 'VIEW_PROGRESS')).toBe(false));
});

describe('greeting', () => {
  it('uses the name the API holds, first name only', () => expect(greetingName({ displayName: 'Meera Iyer' }, 'x@example.test')).toBe('Meera'));
  it('falls back to first and last name, then the session name', () => {
    expect(greetingName({ firstName: 'Ravi', lastName: 'K' }, '')).toBe('Ravi');
    expect(greetingName(null, 'Sana Ali')).toBe('Sana');
  });
  it('never greets someone by their email address', () => expect(greetingName(null, 'parent@example.test')).toBeNull());
  it('joins children naturally', () => {
    expect(parentOfLine([])).toBe('');
    expect(parentOfLine(['Asha'])).toBe('Parent of Asha');
    expect(parentOfLine(['Asha', 'Rohan'])).toBe('Parent of Asha and Rohan');
    expect(parentOfLine(['Asha', 'Rohan', 'Mira'])).toBe('Parent of Asha, Rohan and Mira');
  });
});

describe('figures', () => {
  it('shows a missing figure as a dash, never 0%', () => {
    expect(pct(null)).toBe('—');
    expect(pct(undefined)).toBe('—');
    expect(pct(0)).toBe('0%');
    expect(pct(74.6)).toBe('75%');
  });
  it('draws no attendance bar when nothing is marked', () => {
    expect(attendanceShares(null)).toEqual([]);
    expect(attendanceShares({ totalSessions: 0, present: 0, late: 0, excused: 0, absent: 0 })).toEqual([]);
  });
  it('splits marked classes by status, leaving out statuses with none', () => {
    const s = attendanceShares({ totalSessions: 4, present: 2, late: 1, excused: 0, absent: 1 });
    expect(s.map((x) => [x.label, x.width])).toEqual([['Present', 50], ['Late', 25], ['Absent', 25]]);
  });
  it('lists each tutor once, only from this child’s classes', () => {
    const summary = {
      children: [{ studentId: 'a', next: { tutorName: 'T1' } }, { studentId: 'b', next: { tutorName: 'T9' } }],
      recentCompleted: [{ studentId: 'a', tutorName: 'T1' }, { studentId: 'a', tutorName: 'T2' }],
      recentCancelled: [{ studentId: 'b', tutorName: 'T8' }],
    };
    expect(tutorsFor('a', summary)).toEqual(['T1', 'T2']);
    expect(tutorsFor('a', undefined)).toEqual([]);
  });
});

// EDU-PAR-003: the attendance card's month grid.
describe('monthGrid', () => {
  it('starts weeks on Monday, pads with blanks, and marks only today', () => {
    const g = monthGrid(new Date(2026, 11, 21)); // December 2026 starts on a Tuesday
    expect(g.cells[0][0]).toBeNull();
    expect(g.cells[0][1]).toEqual({ n: 1, today: false });
    expect(g.cells.every((w) => w.length === 7)).toBe(true);
    const days = g.cells.flat().filter((d) => d !== null);
    expect(days).toHaveLength(31);
    expect(days.filter((d) => d!.today).map((d) => d!.n)).toEqual([21]);
  });
  it('handles a February that fits in four weeks', () => {
    const g = monthGrid(new Date(2027, 1, 1)); // February 2027 starts on a Monday, 28 days
    expect(g.cells).toHaveLength(4);
    expect(g.cells[0][0]).toEqual({ n: 1, today: true });
  });
});