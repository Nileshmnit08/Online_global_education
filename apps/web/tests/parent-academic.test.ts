import { describe, expect, it } from 'vitest';
import { improvementOf, isTestText, monthlyAttendancePath, resultsBySubject, shiftMonth, weeksOf, type ExamResult } from '@/lib/parentAcademic';

// EDU-PAR-004: helpers behind the parent dashboard's month of attendance and results.

const result = (subjectName: string, heldAt: string, percentage: number): ExamResult => ({
  id: `${subjectName}-${heldAt}`, examinationId: 'e', examinationTitle: 't', subjectId: 's', subjectName, courseTitle: null,
  maximumMarks: 100, marksObtained: percentage, percentage, grade: 'B', passStatus: 'PASS', heldAt, publishedAt: heldAt, isTest: true,
});

describe('parent academic helpers', () => {
  it('moves across year ends', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
  });

  it('lays a month out in Monday-first weeks', () => {
    // November 2026 starts on a Sunday: six blanks, then the 1st.
    const days = Array.from({ length: 30 }, (_, i) => ({ weekday: (i + 0) % 7, n: i + 1 }));
    const weeks = weeksOf(days);
    expect(weeks[0].slice(0, 6)).toEqual([null, null, null, null, null, null]);
    expect(weeks[0][6]).toMatchObject({ n: 1 });
    expect(weeks.every((w) => w.length === 7)).toBe(true);
    expect(weeksOf([])).toEqual([]);
  });

  it('gives each subject its latest result and the change from the one before', () => {
    const trends = resultsBySubject([result('Physics', '2026-11-24', 66), result('Physics', '2026-10-20', 61), result('Biology', '2026-10-22', 75)]);
    expect(trends.map((t) => t.subject)).toEqual(['Biology', 'Physics']);
    expect(trends[1]).toMatchObject({ change: 5, latest: { percentage: 66 } });
    expect(trends[0].change).toBeNull();
  });

  it('takes areas for improvement from the feedback, inventing none', () => {
    expect(improvementOf('[TEST] Good reading comprehension. Continue working on grammar and written expression.')).toBe('Continue working on grammar and written expression.');
    expect(improvementOf('Well done.')).toBeNull();
  });

  it('recognises test records', () => {
    expect(isTestText('[TEST] Attendance Update')).toBe(true);
    expect(isTestText('Attendance Update [TEST]')).toBe(false);
    expect(isTestText(null)).toBe(false);
  });

  it('builds the monthly attendance path with an encoded time zone', () => {
    expect(monthlyAttendancePath('abc', '2026-11', 'Asia/Kolkata')).toBe('/parents/me/children/abc/attendance/monthly?month=2026-11&timezone=Asia%2FKolkata');
  });
});
