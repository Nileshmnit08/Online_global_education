import { describe, expect, it } from 'vitest';
import { myAttendancePath, rateNote, rateText } from '@/components/analytics/my-attendance';

const tally = (present: number, late: number, excused: number, absent: number, attendanceRate: number | null) =>
  ({ present, late, excused, absent, totalSessions: present + late + excused + absent, attendanceRate });

describe('EDU-TUTOR-E2E-004 student attendance', () => {
  it('reads the caller’s own attendance, one bounded page at a time, with no student id', () => {
    expect(myAttendancePath()).toBe('/students/me/attendance?page=1&limit=20');
    expect(myAttendancePath(3)).toBe('/students/me/attendance?page=3&limit=20');
    expect(myAttendancePath(1)).not.toMatch(/student(Id)?=|userId/i);
  });

  it('shows the rate the API calculated, and how many marked classes it rests on', () => {
    expect(rateText(tally(2, 1, 0, 1, 75))).toBe('75%');
    expect(rateNote(tally(2, 1, 0, 1, 75))).toBe('3 of 4 marked classes attended');
  });

  it('shows no rate, not 0%, when no class has been marked', () => {
    expect(rateText(tally(0, 0, 0, 0, null))).toBe('—');
    expect(rateNote(tally(0, 0, 0, 0, null))).toBe('No classes marked yet');
    expect(rateText(undefined)).toBe('—');
  });

  it('shows 0% only when every marked class was missed', () => {
    expect(rateText(tally(0, 0, 0, 2, 0))).toBe('0%');
    expect(rateNote(tally(0, 0, 0, 2, 0))).toBe('0 of 2 marked classes attended');
  });
});
